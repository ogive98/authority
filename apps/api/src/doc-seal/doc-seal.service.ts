import { HttpStatus, Injectable } from '@nestjs/common';
import { SetLevel } from '@prisma/client';
import { createHash, createHmac } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ensureSetDefsOnce } from '../settings/set-def-ensure';
import {
  DOC_SEAL_DEFAULTS,
  DOC_SEAL_ERROR_CODES,
  DOC_SEAL_PAYLOAD_PREFIX,
  DOC_SEAL_PAYLOAD_RE,
  DOC_SEAL_SETTING_KEYS,
  DOC_SEAL_STATUSES,
  DOC_SEAL_VISIBILITIES,
} from './doc-seal.constants';
import { resolveDocSealKey } from './doc-seal-key';
import { DocSealException } from './doc-seal.exception';

export type SealInput = {
  companyId: string;
  docNumber: string;
  docType: string;
  moduleRef?: string | null;
  visibility?: string | null;
  issuedByUserId?: string | null;
};

export type SealRecord = {
  id: string;
  companyId: string;
  docNumber: string;
  docType: string;
  moduleRef: string | null;
  visibility: string;
  status: string;
  pdfSha256: string | null;
  signature: string;
  sealHash: string;
  issuedAt: Date;
};

export type VerifyReport = {
  found: boolean;
  status:
    'VALID' | 'VOIDED' | 'UNKNOWN' | 'SIGNATURE_INVALID' | 'AUTH_REQUIRED';
  signatureValid: boolean;
  requiresAuth: boolean;
  docType: string | null;
  docNumber: string | null;
  issuedAt: string | null;
  company: { code: string; legalName: string } | null;
};

export type VerifyFileReport = VerifyReport & {
  fileSha256: string;
  fileMatch: boolean | null;
};

export type SealPreferences = {
  defaultVisibility: string;
  verifyBaseUrl: string;
};

export type UpdateSealPreferencesInput = {
  defaultVisibility?: string;
  verifyBaseUrl?: string;
};

export type ParsedSealPayload = {
  companyIdPrefix: string;
  docNumber: string;
  sig: string;
};

const SIGNATURE_SECRET_FIELDS = 3;

@Injectable()
export class DocSealService {
  constructor(private readonly prisma: PrismaService) {}

  /** HMAC-SHA256 (clé d'installation) sur l'identité du document. */
  signatureFor(companyId: string, docNumber: string, docType: string): string {
    const message = [companyId, docNumber, docType]
      .slice(0, SIGNATURE_SECRET_FIELDS)
      .join('|');
    return createHmac('sha256', resolveDocSealKey())
      .update(message)
      .digest('hex');
  }

  /** Payload signé encodé dans le QR (compact, URL-safe). */
  buildPayload(companyId: string, docNumber: string, docType: string): string {
    const sig = this.signatureFor(companyId, docNumber, docType).slice(0, 16);
    return `${DOC_SEAL_PAYLOAD_PREFIX}~${companyId.replace(/-/g, '').slice(0, 8)}~${docNumber}~${sig}`;
  }

  parsePayload(text: string): ParsedSealPayload | null {
    const match = DOC_SEAL_PAYLOAD_RE.exec(text.trim());
    if (!match) return null;
    return {
      companyIdPrefix: match[1].toLowerCase(),
      docNumber: match[2],
      sig: match[3].toLowerCase(),
    };
  }

  /** QR = URL de vérification si base publique configurée, sinon payload. */
  async buildQrText(
    companyId: string,
    docNumber: string,
    docType: string,
  ): Promise<string> {
    const payload = this.buildPayload(companyId, docNumber, docType);
    const baseUrl = await this.getSetting(
      companyId,
      DOC_SEAL_SETTING_KEYS.verifyBaseUrl,
      DOC_SEAL_DEFAULTS.verifyBaseUrl,
    );
    if (baseUrl) {
      return `${baseUrl.replace(/\/+$/, '')}/verify?d=${encodeURIComponent(payload)}`;
    }
    return payload;
  }

  async getSetting(
    companyId: string,
    key: string,
    fallback: string,
  ): Promise<string> {
    const row = await this.prisma.setValue.findFirst({
      where: { defKey: key, scopeKey: `company:${companyId}` },
      select: { valueJson: true },
    });
    const value = row?.valueJson;
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    return fallback;
  }

  async defaultVisibility(companyId: string): Promise<string> {
    const value = await this.getSetting(
      companyId,
      DOC_SEAL_SETTING_KEYS.defaultVisibility,
      DOC_SEAL_DEFAULTS.visibility,
    );
    return value === DOC_SEAL_VISIBILITIES.AUTHENTICATED
      ? DOC_SEAL_VISIBILITIES.AUTHENTICATED
      : DOC_SEAL_VISIBILITIES.PUBLIC;
  }

  async preferences(companyId: string): Promise<SealPreferences> {
    return {
      defaultVisibility: await this.defaultVisibility(companyId),
      verifyBaseUrl: await this.getSetting(
        companyId,
        DOC_SEAL_SETTING_KEYS.verifyBaseUrl,
        DOC_SEAL_DEFAULTS.verifyBaseUrl,
      ),
    };
  }

  async updatePreferences(
    companyId: string,
    input: UpdateSealPreferencesInput,
  ): Promise<SealPreferences> {
    const visibility = input.defaultVisibility;
    if (
      visibility !== undefined &&
      visibility !== DOC_SEAL_VISIBILITIES.PUBLIC &&
      visibility !== DOC_SEAL_VISIBILITIES.AUTHENTICATED
    ) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Visibilité invalide (PUBLIC ou AUTHENTICATED).',
        HttpStatus.BAD_REQUEST,
      );
    }

    let verifyBaseUrl: string | undefined;
    if (input.verifyBaseUrl !== undefined) {
      verifyBaseUrl = input.verifyBaseUrl.trim();
      if (verifyBaseUrl !== '' && !/^https?:\/\/[^\s]+$/i.test(verifyBaseUrl)) {
        throw new DocSealException(
          DOC_SEAL_ERROR_CODES.INVALID_INPUT,
          'URL de vérification invalide (http(s)://…).',
          HttpStatus.BAD_REQUEST,
        );
      }
    }

    await ensureSetDefsOnce(this.prisma, 'doc-seal', [
      {
        key: DOC_SEAL_SETTING_KEYS.defaultVisibility,
        valueType: 'string',
        defaultJson: DOC_SEAL_DEFAULTS.visibility,
        description:
          'Visibilité par défaut des sceaux documentaires (PUBLIC/AUTHENTICATED)',
      },
      {
        key: DOC_SEAL_SETTING_KEYS.verifyBaseUrl,
        valueType: 'string',
        defaultJson: DOC_SEAL_DEFAULTS.verifyBaseUrl,
        description: 'URL publique de la page /verify encodée dans les QR',
      },
    ]);

    const scopeKey = `company:${companyId}`;
    const updates: Array<{ key: string; value: string }> = [];
    if (visibility !== undefined) {
      updates.push({
        key: DOC_SEAL_SETTING_KEYS.defaultVisibility,
        value: visibility,
      });
    }
    if (verifyBaseUrl !== undefined) {
      updates.push({
        key: DOC_SEAL_SETTING_KEYS.verifyBaseUrl,
        value: verifyBaseUrl,
      });
    }

    for (const entry of updates) {
      await this.prisma.setValue.upsert({
        where: { defKey_scopeKey: { defKey: entry.key, scopeKey } },
        update: { valueJson: entry.value, companyId, deletedAt: null },
        create: {
          defKey: entry.key,
          level: SetLevel.COMPANY,
          scopeKey,
          companyId,
          valueJson: entry.value,
        },
      });
    }

    return this.preferences(companyId);
  }

  /** Vrai si un sceau existe déjà (réimpression → filigrane COPIE). */
  async exists(companyId: string, docNumber: string): Promise<boolean> {
    const row = await this.prisma.docSeal.findUnique({
      where: { companyId_docNumber: { companyId, docNumber } },
      select: { id: true },
    });
    return row !== null;
  }

  /**
   * Crée ou rafraîchit le sceau d'un document. Le chaînage (sealHash) est
   * figé à la création : les réimpressions mettent à jour signature/empreinte
   * sans réécrire l'historique de la chaîne.
   */
  async seal(
    input: SealInput & { pdfSha256?: string | null },
  ): Promise<SealRecord> {
    const signature = this.signatureFor(
      input.companyId,
      input.docNumber,
      input.docType,
    );

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.docSeal.findUnique({
        where: {
          companyId_docNumber: {
            companyId: input.companyId,
            docNumber: input.docNumber,
          },
        },
      });

      if (existing) {
        return tx.docSeal.update({
          where: { id: existing.id },
          data: {
            pdfSha256: input.pdfSha256 ?? existing.pdfSha256,
            signature,
            visibility: input.visibility ?? existing.visibility,
            moduleRef: input.moduleRef ?? existing.moduleRef,
            issuedAt: new Date(),
            issuedByUserId: input.issuedByUserId ?? existing.issuedByUserId,
          },
        });
      }

      const prev = await tx.docSeal.findFirst({
        where: { companyId: input.companyId },
        orderBy: { issuedAt: 'desc' },
        select: { sealHash: true },
      });
      const prevSealHash = prev?.sealHash ?? '';
      const sealHash = createHash('sha256')
        .update(
          `${prevSealHash}|${input.companyId}|${input.docNumber}|${input.docType}|${signature}`,
        )
        .digest('hex');

      return tx.docSeal.create({
        data: {
          companyId: input.companyId,
          docNumber: input.docNumber,
          docType: input.docType,
          moduleRef: input.moduleRef ?? null,
          visibility: input.visibility ?? DOC_SEAL_DEFAULTS.visibility,
          status: DOC_SEAL_STATUSES.VALID,
          pdfSha256: input.pdfSha256 ?? null,
          signature,
          prevSealHash,
          sealHash,
          issuedByUserId: input.issuedByUserId ?? null,
        },
      });
    });
  }

  async verifyPayload(text: string): Promise<VerifyReport> {
    const parsed = this.parsePayload(text);
    if (!parsed) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Code de scellement invalide.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.verifySeal(
      parsed.companyIdPrefix,
      parsed.docNumber,
      parsed.sig,
    );
  }

  async verifyUid(
    docNumber: string,
    companyIdPrefix?: string,
  ): Promise<VerifyReport> {
    return this.verifySeal(
      (companyIdPrefix ?? '').replace(/-/g, '').slice(0, 8).toLowerCase(),
      docNumber,
      null,
    );
  }

  /**
   * Vérification par dépôt de fichier : compare l'empreinte SHA-256 du PDF
   * déposé au sceau enregistré (par n° de document, sinon par empreinte).
   */
  async verifyFile(
    bytes: Buffer,
    docNumber?: string | null,
  ): Promise<VerifyFileReport> {
    const fileSha256 = createHash('sha256').update(bytes).digest('hex');
    const uid = docNumber?.trim() || null;

    const seal = uid
      ? ((
          await this.prisma.docSeal.findMany({
            where: { docNumber: uid },
            orderBy: { issuedAt: 'desc' },
          })
        )[0] ?? null)
      : await this.prisma.docSeal.findFirst({
          where: { pdfSha256: fileSha256 },
          orderBy: { issuedAt: 'desc' },
        });

    if (!seal) {
      return {
        found: false,
        status: 'UNKNOWN',
        signatureValid: false,
        requiresAuth: false,
        docType: null,
        docNumber: uid,
        issuedAt: null,
        company: null,
        fileSha256,
        fileMatch: null,
      };
    }

    if (seal.visibility === DOC_SEAL_VISIBILITIES.AUTHENTICATED) {
      return {
        found: true,
        status: 'AUTH_REQUIRED',
        signatureValid: false,
        requiresAuth: true,
        docType: null,
        docNumber: null,
        issuedAt: null,
        company: null,
        fileSha256,
        fileMatch: null,
      };
    }

    const company = await this.prisma.orgCompany.findUnique({
      where: { id: seal.companyId },
      select: { code: true, legalName: true },
    });
    const fileMatch = seal.pdfSha256 ? seal.pdfSha256 === fileSha256 : null;

    return {
      found: true,
      status:
        seal.status === DOC_SEAL_STATUSES.VOIDED
          ? 'VOIDED'
          : fileMatch === false
            ? 'SIGNATURE_INVALID'
            : 'VALID',
      signatureValid: fileMatch !== false,
      requiresAuth: false,
      docType: seal.docType,
      docNumber: seal.docNumber,
      issuedAt: seal.issuedAt.toISOString(),
      company: company
        ? { code: company.code, legalName: company.legalName }
        : null,
      fileSha256,
      fileMatch,
    };
  }

  private async verifySeal(
    companyIdPrefix: string,
    docNumber: string,
    sig: string | null,
  ): Promise<VerifyReport> {
    const candidates = await this.prisma.docSeal.findMany({
      where: { docNumber },
      orderBy: { issuedAt: 'desc' },
    });
    const seal =
      (companyIdPrefix
        ? candidates.find((c) =>
            c.companyId.replace(/-/g, '').startsWith(companyIdPrefix),
          )
        : undefined) ?? candidates[0];

    if (!seal) {
      return {
        found: false,
        status: 'UNKNOWN',
        signatureValid: false,
        requiresAuth: false,
        docType: null,
        docNumber,
        issuedAt: null,
        company: null,
      };
    }

    if (seal.visibility === DOC_SEAL_VISIBILITIES.AUTHENTICATED) {
      return {
        found: true,
        status: 'AUTH_REQUIRED',
        signatureValid: false,
        requiresAuth: true,
        docType: null,
        docNumber: null,
        issuedAt: null,
        company: null,
      };
    }

    const company = await this.prisma.orgCompany.findUnique({
      where: { id: seal.companyId },
      select: { code: true, legalName: true },
    });

    const signatureValid =
      sig === null
        ? true
        : this.signatureFor(seal.companyId, seal.docNumber, seal.docType).slice(
            0,
            16,
          ) === sig;

    return {
      found: true,
      status: signatureValid
        ? seal.status === DOC_SEAL_STATUSES.VOIDED
          ? 'VOIDED'
          : 'VALID'
        : 'SIGNATURE_INVALID',
      signatureValid,
      requiresAuth: false,
      docType: seal.docType,
      docNumber: seal.docNumber,
      issuedAt: seal.issuedAt.toISOString(),
      company: company
        ? { code: company.code, legalName: company.legalName }
        : null,
    };
  }

  async void(
    companyId: string,
    docNumber: string,
    reason?: string,
    userId?: string,
  ): Promise<SealRecord> {
    const seal = await this.prisma.docSeal.findUnique({
      where: { companyId_docNumber: { companyId, docNumber } },
    });
    if (!seal) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.NOT_FOUND,
        'Aucun sceau pour ce document.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (seal.status === DOC_SEAL_STATUSES.VOIDED) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.ALREADY_VOIDED,
        'Ce sceau est déjà annulé.',
        HttpStatus.CONFLICT,
      );
    }
    return this.prisma.docSeal.update({
      where: { id: seal.id },
      data: {
        status: DOC_SEAL_STATUSES.VOIDED,
        voidedAt: new Date(),
        voidedReason: reason ?? null,
        issuedByUserId: userId ?? seal.issuedByUserId,
      },
    });
  }

  async search(companyId: string, query: string) {
    const q = query.trim();
    if (!q) return { items: [] };
    const rows = await this.prisma.docSeal.findMany({
      where: { companyId, docNumber: { contains: q, mode: 'insensitive' } },
      orderBy: { issuedAt: 'desc' },
      take: 20,
    });
    return {
      items: rows.map((row) => ({
        docNumber: row.docNumber,
        docType: row.docType,
        status: row.status,
        visibility: row.visibility,
        moduleRef: row.moduleRef,
        issuedAt: row.issuedAt.toISOString(),
      })),
    };
  }
}
