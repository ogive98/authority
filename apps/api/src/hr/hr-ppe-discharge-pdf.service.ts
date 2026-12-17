import { tunisDateIso } from "../common/tunis-date";
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { DocLinkType, DocVisibility } from '@prisma/client';
import { DocumentsService } from '../documents/documents.service';
import { OutboxService } from '../audit/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import { SealedPdfService } from '../doc-seal/sealed-pdf.service';
import { DOC_SEAL_TYPES } from '../doc-seal/doc-seal.constants';
import { HR_ERROR_CODES, HR_EVENT_TYPES } from './hr.constants';
import { HrException } from './hr.exception';
import { renderHrPrintDocument } from './hr-print-layout';
import type { HrPrintMergeFields } from './hr-print-merge';

export type PpeDischargeResult = {
  buffer: Buffer;
  documentId: string;
  filename: string;
};

/**
 * Décharge de remise EPI — HTML → Chromium, archivée dans le dossier employé.
 * Only factual fields already recorded on the issue.
 */
@Injectable()
export class HrPpeDischargePdfService {
  private readonly logger = new Logger(HrPpeDischargePdfService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly outbox: OutboxService,
    private readonly sealedPdf: SealedPdfService,
  ) {}

  async generateAndPersist(
    companyId: string,
    actorUserId: string,
    issueId: string,
  ): Promise<PpeDischargeResult> {
    const issue = await this.prisma.hrPpeIssue.findFirst({
      where: { id: issueId, companyId, deletedAt: null },
      include: {
        employee: {
          select: {
            id: true,
            matricule: true,
            displayName: true,
            cinNo: true,
            cnssNo: true,
            jobTitle: { select: { name: true } },
            department: true,
          },
        },
        item: { select: { code: true, name: true, size: true, unit: true } },
      },
    });
    if (!issue) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ISSUE_NOT_FOUND,
        'PPE issue not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const issuedOn = tunisDateIso(issue.issuedAt);
    const acknowledgedOn = issue.acknowledgedAt
      ? tunisDateIso(issue.acknowledgedAt)
      : null;
    const quantity = issue.quantity.toFixed(3).replace(/\.?0+$/, '');
    const title = `Décharge EPI ${issue.item.code} — ${issue.employee.matricule}`;

    const fields: HrPrintMergeFields = {
      companyName: 'Fattorie Covelli',
      vatNumber: '',
      employeeName: issue.employee.displayName,
      matricule: issue.employee.matricule,
      cnssNo: issue.employee.cnssNo ?? '',
      cinNo: issue.employee.cinNo ?? '',
      address: '',
      bankName: '',
      bankAgency: '',
      bankAccount: '',
      jobTitle: issue.employee.jobTitle?.name ?? '',
      department: issue.employee.department ?? '',
      contractNumber: '',
      contractType: '',
      startDate: '',
      endDate: '',
      wageRef: '',
      wageBase: '',
      notes: issue.notes ?? '',
      hiredAt: '',
    };

    const rows = [
      { label: 'Salarié', value: issue.employee.displayName },
      { label: 'Matricule', value: issue.employee.matricule, mono: true },
      { label: 'Article', value: `${issue.item.code} — ${issue.item.name}` },
      ...(issue.item.size
        ? [{ label: 'Taille', value: issue.item.size, mono: true }]
        : []),
      {
        label: 'Quantité',
        value: `${quantity} ${issue.item.unit}`,
        mono: true,
      },
      { label: 'Date de remise', value: issuedOn, mono: true },
      { label: 'État à la remise', value: conditionLabel(issue.condition) },
      ...(issue.unitCost
        ? [
            {
              label: 'Valeur unitaire',
              value: `${issue.unitCost.toFixed(3)} TND`,
              mono: true,
            },
          ]
        : []),
      ...(acknowledgedOn
        ? [
            { label: 'Reçu le', value: acknowledgedOn, mono: true },
            {
              label: 'Signataire',
              value: issue.acknowledgedByName ?? issue.employee.displayName,
            },
          ]
        : []),
    ];

    const html = renderHrPrintDocument({
      kind: 'ppe',
      title,
      subtitle: `Remise d’équipement à ${issue.employee.displayName}`,
      fields,
      rows,
      bodyHtml:
        '<p>Le salarié reconnaît avoir reçu les équipements listés ci-dessus et s’engage à les utiliser conformément aux consignes de sécurité et à les restituer en cas de départ ou de remplacement.</p>',
      emptyBodyNote: 'Décharge de remise d’équipement.',
    });

    const buffer = await this.htmlToPdf(
      html,
      companyId,
      issueId,
      actorUserId,
      `EPI-${issueId}`,
      {
        __docPayload: {
          fields: {
            docTitle: 'Décharge EPI',
            docNumber: `EPI-${issueId}`,
            docDate: issuedOn,
            companyName: fields.companyName,
            employeeName: fields.employeeName,
            matricule: fields.matricule,
            subtitle: `Remise d’équipement à ${issue.employee.displayName}`,
            itemLabel: `${issue.item.code} — ${issue.item.name}`,
            quantity: `${quantity} ${issue.item.unit}`,
            issuedOn,
            condition: conditionLabel(issue.condition),
            notes: issue.notes ?? '',
          },
          lines: [],
        },
      },
    );
    const filename = `decharge-epi-${issue.item.code}-${issuedOn}.pdf`;
    const doc = await this.documents.createFromUpload(
      companyId,
      actorUserId,
      { buffer, mimetype: 'application/pdf', originalname: filename },
      {
        title,
        visibility: DocVisibility.INTERNAL,
        linkType: DocLinkType.HR_EMPLOYEE,
        linkId: issue.employeeId,
      },
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.hrPpeIssue.update({
        where: { id: issue.id },
        data: { dischargeDocumentId: doc.id, version: { increment: 1 } },
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_ppe_issue',
        aggregateId: issue.id,
        eventType: HR_EVENT_TYPES.PPE_DISCHARGE_PDF_GENERATED,
        payloadJson: {
          issueId: issue.id,
          employeeId: issue.employeeId,
          documentId: doc.id,
        },
      });
    });

    return { buffer, documentId: doc.id, filename };
  }

  private async htmlToPdf(
    html: string,
    companyId: string,
    issueId: string,
    actorUserId: string,
    docNumber: string,
    templateModel?: unknown,
  ): Promise<Buffer> {
    try {
      return await this.sealedPdf.renderSealed({
        html,
        companyId,
        docNumber,
        docType: DOC_SEAL_TYPES.PPE_DISCHARGE,
        moduleRef: issueId,
        issuedByUserId: actorUserId,
        templateModel,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`ppe discharge pdf render failed: ${msg}`);
      throw new HrException(
        HR_ERROR_CODES.PPE_DISCHARGE_UNAVAILABLE,
        'PPE discharge PDF unavailable.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}

function conditionLabel(condition: string): string {
  switch (condition) {
    case 'NEW':
      return 'Neuf';
    case 'GOOD':
      return 'Bon état';
    case 'WORN':
      return 'Usagé';
    default:
      return condition;
  }
}
