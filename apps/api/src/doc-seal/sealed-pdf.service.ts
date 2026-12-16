import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import bwipjs from 'bwip-js';
import { PdfRendererService } from '../common/pdf-renderer.service';
import { DocTemplateService } from '../doc-templates/doc-template.service';
import {
  DOC_SEAL_TYPES,
  DOC_SEAL_TYPE_LABELS_FR,
  DOC_SEAL_VISIBILITIES,
} from './doc-seal.constants';
import { currentDocSealOverride } from './doc-seal-request.context';
import { DocSealService, SealInput } from './doc-seal.service';

export type RenderSealedInput = SealInput & {
  html: string;
  margin?: { top: string; bottom: string; left: string; right: string };
  page?: { widthMm: number; heightMm: number };
  /** Modèle métier source : permet au modèle graphique société de reprendre le rendu. */
  templateModel?: unknown;
};

const QR_SIZE_PT = 68;
const QR_MARGIN_PT = 14;
const TEXT_RIGHT_PAD_PT = 6;

export type SealBox = {
  rectX: number;
  rectW: number;
  qrX: number;
  textX: number;
};

/**
 * Bloc de scellement ancré au coin bas-droit : le rectangle complet (QR +
 * texte UID) est calé sur la marge droite, sinon le texte déborde de la page.
 */
export function computeSealBox(
  pageWidth: number,
  uidTextWidth: number,
  hasQr: boolean,
): SealBox {
  const rectW = Math.max(
    (hasQr ? QR_SIZE_PT : 0) + uidTextWidth + TEXT_RIGHT_PAD_PT * 2,
    120,
  );
  const rectX = pageWidth - QR_MARGIN_PT - rectW;
  return {
    rectX,
    rectW,
    qrX: rectX + TEXT_RIGHT_PAD_PT,
    textX: rectX + TEXT_RIGHT_PAD_PT + (hasQr ? QR_SIZE_PT - 4 : 0),
  };
}

/**
 * Visibilité d'un sceau pour une génération : choix de la requête
 * (`?seal=…`) > valeur explicite de l'appelant > défaut société.
 */
export function resolveSealVisibility(
  override: string | null,
  explicit: string | null | undefined,
  companyDefault: string,
): string {
  const chosen = override ?? explicit ?? companyDefault;
  return chosen === DOC_SEAL_VISIBILITIES.AUTHENTICATED
    ? DOC_SEAL_VISIBILITIES.AUTHENTICATED
    : DOC_SEAL_VISIBILITIES.PUBLIC;
}

@Injectable()
export class SealedPdfService {
  private readonly logger = new Logger(SealedPdfService.name);

  constructor(
    private readonly pdfRenderer: PdfRendererService,
    private readonly docSeal: DocSealService,
    private readonly docTemplates: DocTemplateService,
  ) {}

  /**
   * Rend le PDF via le moteur central puis appose le QR + n° métier sur
   * chaque page (rectangle blanc de fond, coin bas-droite), puis enregistre
   * le sceau avec l'empreinte SHA-256 des octets finaux.
   */
  async renderSealed(input: RenderSealedInput): Promise<Buffer> {
    const normalizedVisibility = resolveSealVisibility(
      currentDocSealOverride(),
      input.visibility,
      await this.docSeal.defaultVisibility(input.companyId),
    );

    const sourceHtml =
      input.templateModel === undefined
        ? input.html
        : await this.docTemplates.resolveHtml(
            input.companyId,
            input.docType,
            input.html,
            input.templateModel,
          );

    // Template @page rules override Chromium margins, so reserve the seal area in CSS.
    const html = `${sourceHtml}<style>@page { margin-bottom: 32mm !important; }</style>`;
    const raw = await this.pdfRenderer.render(html, input.margin, input.page);

    const artifactId = randomUUID();
    const qrText = await this.docSeal.buildQrText(
      input.companyId,
      input.docNumber,
      input.docType,
      artifactId,
    );

    const pdf = await PDFDocument.load(raw);
    const qrPng = await this.renderQrPng(qrText);
    const qrImage = qrPng ? await pdf.embedPng(qrPng) : null;
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const uidText = `AUTHORITY · ${input.docNumber}`;

    for (const page of pdf.getPages()) {
      const { width } = page.getSize();
      const uidTextWidth = font.widthOfTextAtSize(uidText, 7);
      const box = computeSealBox(width, uidTextWidth, qrImage !== null);
      const rectY = QR_MARGIN_PT;
      const rectH = QR_SIZE_PT;
      page.drawRectangle({
        x: box.rectX,
        y: rectY,
        width: box.rectW,
        height: rectH,
        color: rgb(1, 1, 1),
        opacity: 0.92,
      });
      if (qrImage) {
        page.drawImage(qrImage, {
          x: box.qrX,
          y: rectY + 2,
          width: QR_SIZE_PT - 8,
          height: QR_SIZE_PT - 8,
        });
      }
      page.drawText(uidText, {
        x: box.textX,
        y: rectY + rectH / 2 - 3.5,
        size: 7,
        font,
        color: rgb(0.1, 0.1, 0.12),
      });
    }

    let finalBytes!: Buffer;
    await this.docSeal.seal(
      {
        companyId: input.companyId,
        docNumber: input.docNumber,
        docType: input.docType,
        moduleRef: input.moduleRef ?? null,
        visibility: normalizedVisibility,
        issuedByUserId: input.issuedByUserId ?? null,
        artifactId,
      },
      async (isReprint) => {
        if (isReprint) {
          for (const page of pdf.getPages()) {
            const { width, height } = page.getSize();
            const markSize = Math.round(Math.min(width, height) * 0.16);
            const markWidth = font.widthOfTextAtSize('COPIE', markSize);
            page.drawText('COPIE', {
              x: (width - markWidth) / 2,
              y: height / 2 - markSize / 3,
              size: markSize,
              font,
              color: rgb(0.45, 0.45, 0.45),
              opacity: 0.22,
              rotate: degrees(32),
            });
          }
        }
        finalBytes = Buffer.from(await pdf.save());
        return createHash('sha256').update(finalBytes).digest('hex');
      },
    );

    this.logger.debug(
      `sealed ${input.docType} ${input.docNumber} (${pdf.getPageCount()} page(s))`,
    );
    return finalBytes;
  }

  private async renderQrPng(text: string): Promise<Buffer | null> {
    try {
      return await bwipjs.toBuffer({
        bcid: 'qrcode',
        text,
        scale: 3,
      });
    } catch (error) {
      this.logger.warn(
        `QR rendering failed (${error instanceof Error ? error.message : String(error)}) — seal without QR`,
      );
      return null;
    }
  }

  docTypeLabel(docType: string): string {
    return (
      DOC_SEAL_TYPE_LABELS_FR[docType] ??
      DOC_SEAL_TYPE_LABELS_FR[DOC_SEAL_TYPES.DOCUMENT]
    );
  }
}
