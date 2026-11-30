import { HttpStatus, Injectable } from '@nestjs/common';
import { HrContractStatus, HrEmployeeStatus, Prisma } from '@prisma/client';
import { OutboxService } from '../audit/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import { currentPeriodYm, normalizePeriodYm } from './cnss-calc';
import { HrAdvanceService } from './hr-advance.service';
import { HR_ERROR_CODES, HR_EVENT_TYPES } from './hr.constants';
import { HrException } from './hr.exception';

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export type BulletinPreviewDto = {
  contractId: string;
  employeeId: string;
  employeeName: string;
  matricule: string;
  contractNumber: string;
  periodYm: string;
  wageBase: number | null;
  cnssEmployeeAmount: number | null;
  cnssEmployerAmount: number | null;
  irppMonthly: number | null;
  netPay: number | null;
  cnssSnapshotId: string | null;
  irppSnapshotId: string | null;
  ready: boolean;
  pending: string[];
  currency: 'TND';
};

export type BulletinDto = {
  id: string;
  companyId: string;
  periodYm: string;
  employeeId: string;
  contractId: string;
  number: string;
  wageBase: string;
  cnssEmployeeAmount: string;
  cnssEmployerAmount: string;
  irppMonthly: string;
  netPay: string;
  /** Retenue avance salarié appliquée sur ce bulletin. */
  advanceDeduction: string;
  /** Net effectivement payé (netPay − advanceDeduction). */
  netPaid: string;
  cnssSnapshotId: string | null;
  irppSnapshotId: string | null;
  pdfDocumentId: string | null;
  currency: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  employeeName: string | null;
  matricule: string | null;
  contractNumber: string | null;
  /** Frozen IRPP abatement lines (D202) when snapshot linked. */
  annualTaxableBeforeAbat: string | null;
  abatChefAnnual: string | null;
  abatEnfantAnnual: string | null;
  abatTotalAnnual: string | null;
  taxChefDeFamille: boolean | null;
  taxEnfantCount: number | null;
};

export type PayrollCampaignStatus = 'READY' | 'EXISTS' | 'PENDING';

export type PayrollCampaignItemDto = {
  contractId: string;
  employeeId: string;
  employeeName: string;
  matricule: string;
  contractNumber: string;
  status: PayrollCampaignStatus;
  wageBase: number | null;
  netPay: number | null;
  pending: string[];
  bulletinId: string | null;
};

export type PayrollCampaignPreviewDto = {
  periodYm: string;
  items: PayrollCampaignItemDto[];
  summary: {
    ready: number;
    exists: number;
    pending: number;
    netTotalReady: number;
  };
};

export type PayrollCampaignRunDto = {
  periodYm: string;
  created: BulletinDto[];
  skipped: Array<{
    contractId: string;
    employeeName: string;
    reason: 'EXISTS' | 'PENDING';
    bulletinId: string | null;
  }>;
  failed: Array<{
    contractId: string;
    employeeName: string;
    code: string;
    message: string;
  }>;
};

@Injectable()
export class BulletinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly advances: HrAdvanceService,
  ) {}

  async preview(
    companyId: string,
    contractId: string,
    periodYmRaw?: string,
  ): Promise<BulletinPreviewDto> {
    const periodYm =
      (periodYmRaw ? normalizePeriodYm(periodYmRaw) : null) ??
      currentPeriodYm();
    if (periodYmRaw && !normalizePeriodYm(periodYmRaw)) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_INVALID_PERIOD,
        'periodYm must be YYYY-MM.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.compose(companyId, contractId, periodYm);
  }

  async create(
    companyId: string,
    input: { contractId: string; periodYm?: string },
  ): Promise<BulletinDto> {
    const periodYm =
      (input.periodYm ? normalizePeriodYm(input.periodYm) : null) ??
      currentPeriodYm();
    if (input.periodYm && !normalizePeriodYm(input.periodYm)) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_INVALID_PERIOD,
        'periodYm must be YYYY-MM.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const composed = await this.compose(companyId, input.contractId, periodYm);
    if (
      !composed.ready ||
      composed.wageBase == null ||
      composed.cnssEmployeeAmount == null ||
      composed.cnssEmployerAmount == null ||
      composed.irppMonthly == null ||
      composed.netPay == null
    ) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_SNAPSHOTS_PENDING,
        'Bulletin requires CNSS + IRPP snapshots for this contract and period.',
        HttpStatus.CONFLICT,
        { pending: composed.pending },
      );
    }

    const existing = await this.prisma.hrBulletin.findFirst({
      where: {
        companyId,
        periodYm,
        contractId: input.contractId,
        deletedAt: null,
      },
    });
    if (existing) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_EXISTS,
        'A bulletin already exists for this contract and period.',
        HttpStatus.CONFLICT,
        { bulletinId: existing.id },
      );
    }

    const seq = await this.prisma.hrBulletin.count({
      where: { companyId, periodYm },
    });
    const number = `BUL-${periodYm}-${String(seq + 1).padStart(4, '0')}`;

    const row = await this.prisma.$transaction(async (tx) => {
      const netPay = composed.netPay!;
      const created = await tx.hrBulletin.create({
        data: {
          companyId,
          periodYm,
          employeeId: composed.employeeId,
          contractId: composed.contractId,
          number,
          wageBase: new Prisma.Decimal(composed.wageBase!),
          cnssEmployeeAmount: new Prisma.Decimal(composed.cnssEmployeeAmount!),
          cnssEmployerAmount: new Prisma.Decimal(composed.cnssEmployerAmount!),
          irppMonthly: new Prisma.Decimal(composed.irppMonthly!),
          netPay: new Prisma.Decimal(netPay),
          netPaid: new Prisma.Decimal(netPay),
          cnssSnapshotId: composed.cnssSnapshotId,
          irppSnapshotId: composed.irppSnapshotId,
        },
        include: {
          employee: { select: { displayName: true, matricule: true } },
          contract: { select: { number: true } },
        },
      });

      const deduction = await this.advances.applyToBulletin(tx, {
        companyId,
        employeeId: composed.employeeId,
        periodYm,
        bulletinId: created.id,
        bulletinNumber: created.number,
        netAvailable: netPay,
      });

      let bulletin = created;
      if (deduction.amount > 0) {
        bulletin = await tx.hrBulletin.update({
          where: { id: created.id },
          data: {
            advanceDeduction: new Prisma.Decimal(deduction.amount),
            netPaid: new Prisma.Decimal(round3(netPay - deduction.amount)),
            version: { increment: 1 },
          },
          include: {
            employee: { select: { displayName: true, matricule: true } },
            contract: { select: { number: true } },
          },
        });
      }

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_bulletin',
        aggregateId: created.id,
        eventType: HR_EVENT_TYPES.BULLETIN_CREATED,
        payloadJson: {
          bulletinId: created.id,
          number,
          periodYm,
          contractId: composed.contractId,
          employeeId: composed.employeeId,
          netPay,
          advanceDeduction: deduction.amount,
          netPaid: round3(netPay - deduction.amount),
          advanceGlEntryNumber: deduction.glEntryNumber,
        },
      });
      return bulletin;
    });

    return serializeBulletin(row);
  }

  /** P2 — aperçu d'une campagne : contrats actifs de la période et état de chacun. */
  async campaignPreview(
    companyId: string,
    periodYmRaw?: string,
    employeeIds?: string[],
  ): Promise<PayrollCampaignPreviewDto> {
    const periodYm = this.normalizeCampaignPeriod(periodYmRaw);
    const contracts = await this.campaignContracts(
      companyId,
      periodYm,
      employeeIds,
    );
    const bulletinIds = await this.existingBulletinsByContract(
      companyId,
      periodYm,
      contracts.map((contract) => contract.id),
    );

    const items: PayrollCampaignItemDto[] = [];
    for (const contract of contracts) {
      const composed = await this.compose(companyId, contract.id, periodYm);
      const bulletinId = bulletinIds.get(contract.id) ?? null;
      const status: PayrollCampaignStatus = bulletinId
        ? 'EXISTS'
        : composed.ready
          ? 'READY'
          : 'PENDING';
      items.push({
        contractId: contract.id,
        employeeId: composed.employeeId,
        employeeName: composed.employeeName,
        matricule: composed.matricule,
        contractNumber: composed.contractNumber,
        status,
        wageBase: composed.wageBase,
        netPay: composed.netPay,
        pending: composed.pending,
        bulletinId,
      });
    }

    const ready = items.filter((item) => item.status === 'READY');
    return {
      periodYm,
      items,
      summary: {
        ready: ready.length,
        exists: items.filter((item) => item.status === 'EXISTS').length,
        pending: items.filter((item) => item.status === 'PENDING').length,
        netTotalReady: round3(
          ready.reduce((sum, item) => sum + (item.netPay ?? 0), 0),
        ),
      },
    };
  }

  /**
   * P2 — génération en lot. Rejouable : les bulletins déjà présents sont
   * ignorés (pas d'écrasement), chaque création garde sa transaction.
   */
  async campaignRun(
    companyId: string,
    periodYmRaw?: string,
    employeeIds?: string[],
  ): Promise<PayrollCampaignRunDto> {
    const preview = await this.campaignPreview(
      companyId,
      periodYmRaw,
      employeeIds,
    );
    const created: BulletinDto[] = [];
    const skipped: PayrollCampaignRunDto['skipped'] = [];
    const failed: PayrollCampaignRunDto['failed'] = [];

    for (const item of preview.items) {
      if (item.status === 'EXISTS') {
        skipped.push({
          contractId: item.contractId,
          employeeName: item.employeeName,
          reason: 'EXISTS',
          bulletinId: item.bulletinId,
        });
        continue;
      }
      if (item.status === 'PENDING') {
        skipped.push({
          contractId: item.contractId,
          employeeName: item.employeeName,
          reason: 'PENDING',
          bulletinId: null,
        });
        continue;
      }
      try {
        created.push(
          await this.create(companyId, {
            contractId: item.contractId,
            periodYm: preview.periodYm,
          }),
        );
      } catch (err) {
        if (
          err instanceof HrException &&
          err.code === HR_ERROR_CODES.BULLETIN_EXISTS
        ) {
          skipped.push({
            contractId: item.contractId,
            employeeName: item.employeeName,
            reason: 'EXISTS',
            bulletinId: item.bulletinId,
          });
          continue;
        }
        const response =
          err instanceof HrException
            ? (err.getResponse() as { message?: string })
            : null;
        failed.push({
          contractId: item.contractId,
          employeeName: item.employeeName,
          code:
            err instanceof HrException ? err.code : 'PAYROLL.CAMPAIGN_FAILED',
          message: response?.message ?? 'Bulletin generation failed.',
        });
      }
    }

    return { periodYm: preview.periodYm, created, skipped, failed };
  }

  private normalizeCampaignPeriod(periodYmRaw?: string): string {
    const periodYm = periodYmRaw ? normalizePeriodYm(periodYmRaw) : null;
    if (!periodYm) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_INVALID_PERIOD,
        'periodYm must be YYYY-MM.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return periodYm;
  }

  private campaignContracts(
    companyId: string,
    periodYm: string,
    employeeIds?: string[],
  ) {
    const [year, month] = periodYm.split('-').map(Number);
    const periodStart = new Date(Date.UTC(year, month - 1, 1));
    const periodEnd = new Date(Date.UTC(year, month, 1));
    const ids = (employeeIds ?? []).filter(Boolean);
    return this.prisma.hrContract.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: HrContractStatus.ACTIVE,
        startDate: { lt: periodEnd },
        OR: [{ endDate: null }, { endDate: { gte: periodStart } }],
        ...(ids.length > 0 ? { employeeId: { in: ids } } : {}),
        employee: { deletedAt: null, status: HrEmployeeStatus.ACTIVE },
      },
      include: {
        employee: { select: { displayName: true, matricule: true } },
      },
      orderBy: [{ employee: { displayName: 'asc' } }, { number: 'asc' }],
    });
  }

  private async existingBulletinsByContract(
    companyId: string,
    periodYm: string,
    contractIds: string[],
  ): Promise<Map<string, string>> {
    if (contractIds.length === 0) return new Map();
    const rows = await this.prisma.hrBulletin.findMany({
      where: {
        companyId,
        periodYm,
        deletedAt: null,
        contractId: { in: contractIds },
      },
      select: { id: true, contractId: true },
    });
    return new Map(rows.map((row) => [row.contractId, row.id]));
  }

  async list(
    companyId: string,
    opts?: { periodYm?: string; employeeId?: string; limit?: number },
  ): Promise<{ items: BulletinDto[] }> {
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    const periodYm = opts?.periodYm
      ? normalizePeriodYm(opts.periodYm)
      : undefined;
    if (opts?.periodYm && !periodYm) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_INVALID_PERIOD,
        'periodYm must be YYYY-MM.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const rows = await this.prisma.hrBulletin.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(periodYm ? { periodYm } : {}),
        ...(opts?.employeeId ? { employeeId: opts.employeeId } : {}),
      },
      include: {
        employee: { select: { displayName: true, matricule: true } },
        contract: { select: { number: true } },
      },
      orderBy: [{ periodYm: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
    return { items: rows.map((r) => serializeBulletin(r)) };
  }

  async getById(companyId: string, id: string): Promise<BulletinDto> {
    const row = await this.prisma.hrBulletin.findFirst({
      where: { id, companyId, deletedAt: null },
      include: {
        employee: { select: { displayName: true, matricule: true } },
        contract: { select: { number: true } },
      },
    });
    if (!row) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_NOT_FOUND,
        'Bulletin not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const irpp = row.irppSnapshotId
      ? await this.prisma.hrIrppSnapshot.findFirst({
          where: { id: row.irppSnapshotId, companyId, deletedAt: null },
        })
      : null;
    return serializeBulletin(row, irpp);
  }

  /**
   * Employee Portal (D221) — own bulletins only.
   * Wrong employeeId → same NOT_FOUND (no IDOR leak).
   */
  async getForEmployee(
    companyId: string,
    employeeId: string,
    id: string,
  ): Promise<BulletinDto> {
    const row = await this.prisma.hrBulletin.findFirst({
      where: { id, companyId, employeeId, deletedAt: null },
      include: {
        employee: { select: { displayName: true, matricule: true } },
        contract: { select: { number: true } },
      },
    });
    if (!row) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_NOT_FOUND,
        'Bulletin not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const irpp = row.irppSnapshotId
      ? await this.prisma.hrIrppSnapshot.findFirst({
          where: { id: row.irppSnapshotId, companyId, deletedAt: null },
        })
      : null;
    return serializeBulletin(row, irpp);
  }

  private async compose(
    companyId: string,
    contractId: string,
    periodYm: string,
  ): Promise<BulletinPreviewDto> {
    const contract = await this.prisma.hrContract.findFirst({
      where: { id: contractId, companyId, deletedAt: null },
      include: { employee: true },
    });
    if (!contract) {
      throw new HrException(
        HR_ERROR_CODES.CONTRACT_NOT_FOUND,
        'Contract not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const [cnss, irpp] = await Promise.all([
      this.prisma.hrCnssSnapshot.findFirst({
        where: {
          companyId,
          periodYm,
          contractId,
          deletedAt: null,
        },
      }),
      this.prisma.hrIrppSnapshot.findFirst({
        where: {
          companyId,
          periodYm,
          contractId,
          deletedAt: null,
        },
      }),
    ]);

    const pending: string[] = [];
    if (!cnss) pending.push('cnss.snapshot');
    if (!irpp) pending.push('irpp.snapshot');

    const wageBase = cnss
      ? Number(cnss.wageBase.toFixed(3))
      : contract.wageBase
        ? Number(contract.wageBase.toFixed(3))
        : null;
    const cnssEmployeeAmount = cnss?.employeeAmount
      ? Number(cnss.employeeAmount.toFixed(3))
      : null;
    const cnssEmployerAmount = cnss?.employerAmount
      ? Number(cnss.employerAmount.toFixed(3))
      : null;
    const irppMonthly = irpp ? Number(irpp.monthlyIrpp.toFixed(3)) : null;

    let netPay: number | null = null;
    if (wageBase != null && cnssEmployeeAmount != null && irppMonthly != null) {
      netPay = round3(wageBase - cnssEmployeeAmount - irppMonthly);
    }

    return {
      contractId: contract.id,
      employeeId: contract.employeeId,
      employeeName: contract.employee.displayName,
      matricule: contract.employee.matricule,
      contractNumber: contract.number,
      periodYm,
      wageBase,
      cnssEmployeeAmount,
      cnssEmployerAmount,
      irppMonthly,
      netPay,
      cnssSnapshotId: cnss?.id ?? null,
      irppSnapshotId: irpp?.id ?? null,
      ready: pending.length === 0 && netPay != null,
      pending,
      currency: 'TND',
    };
  }
}

function serializeBulletin(
  row: {
    id: string;
    companyId: string;
    periodYm: string;
    employeeId: string;
    contractId: string;
    number: string;
    wageBase: Prisma.Decimal;
    cnssEmployeeAmount: Prisma.Decimal;
    cnssEmployerAmount: Prisma.Decimal;
    irppMonthly: Prisma.Decimal;
    netPay: Prisma.Decimal;
    advanceDeduction: Prisma.Decimal;
    netPaid: Prisma.Decimal | null;
    cnssSnapshotId: string | null;
    irppSnapshotId: string | null;
    pdfDocumentId: string | null;
    currency: string;
    version: number;
    createdAt: Date;
    updatedAt: Date;
    employee?: { displayName: string; matricule: string } | null;
    contract?: { number: string } | null;
  },
  irpp?: {
    annualTaxableBeforeAbat: Prisma.Decimal;
    abatChefAnnual: Prisma.Decimal;
    abatEnfantAnnual: Prisma.Decimal;
    abatTotalAnnual: Prisma.Decimal;
    taxChefDeFamille: boolean | null;
    taxEnfantCount: number | null;
  } | null,
): BulletinDto {
  return {
    id: row.id,
    companyId: row.companyId,
    periodYm: row.periodYm,
    employeeId: row.employeeId,
    contractId: row.contractId,
    number: row.number,
    wageBase: row.wageBase.toFixed(3),
    cnssEmployeeAmount: row.cnssEmployeeAmount.toFixed(3),
    cnssEmployerAmount: row.cnssEmployerAmount.toFixed(3),
    irppMonthly: row.irppMonthly.toFixed(3),
    netPay: row.netPay.toFixed(3),
    advanceDeduction: row.advanceDeduction.toFixed(3),
    netPaid: (row.netPaid ?? row.netPay).toFixed(3),
    cnssSnapshotId: row.cnssSnapshotId,
    irppSnapshotId: row.irppSnapshotId,
    pdfDocumentId: row.pdfDocumentId,
    currency: row.currency,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    employeeName: row.employee?.displayName ?? null,
    matricule: row.employee?.matricule ?? null,
    contractNumber: row.contract?.number ?? null,
    annualTaxableBeforeAbat: irpp
      ? irpp.annualTaxableBeforeAbat.toFixed(3)
      : null,
    abatChefAnnual: irpp ? irpp.abatChefAnnual.toFixed(3) : null,
    abatEnfantAnnual: irpp ? irpp.abatEnfantAnnual.toFixed(3) : null,
    abatTotalAnnual: irpp ? irpp.abatTotalAnnual.toFixed(3) : null,
    taxChefDeFamille: irpp?.taxChefDeFamille ?? null,
    taxEnfantCount: irpp?.taxEnfantCount ?? null,
  };
}
