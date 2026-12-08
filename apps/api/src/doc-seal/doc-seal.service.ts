import { HttpStatus, Injectable } from '@nestjs/common';
import { SetLevel, type DocSeal, type DocSealArtifact } from '@prisma/client';
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { ensureSetDefsOnce } from '../settings/set-def-ensure';
import {
  DOC_SEAL_ARTIFACT_PAYLOAD_RE,
  DOC_SEAL_MAX_PAYLOAD_LENGTH,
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
    | 'VALID'
    | 'VOIDED'
    | 'UNKNOWN'
    | 'SIGNATURE_INVALID'
    | 'AUTH_REQUIRED'
    | 'UNVERIFIABLE';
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
  artifactId?: string;
};

@Injectable()
export class DocSealService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
  ) {}

  /** AUTH1 conserve sa signature historique ; AUTH2 lie aussi la génération. */
  signatureFor(
    companyId: string,
    docNumber: string,
    docType: string,
    artifactId?: string,
  ): string {
    const fields = [companyId, docNumber, docType];
    if (artifactId) fields.push(artifactId);
    return createHmac('sha256', resolveDocSealKey())
      .update(fields.join('|'))
      .digest('hex');
  }

  buildPayload(
    companyId: string,
    docNumber: string,
    docType: string,
    artifactId?: string,
  ): string {
    const sig = this.signatureFor(
      companyId,
      docNumber,
      docType,
      artifactId,
    ).slice(0, 16);
    const prefix = companyId.replace(/-/g, '').slice(0, 8);
    return artifactId
      ? `AUTH2~${prefix}~${docNumber}~${artifactId}~${sig}`
      : `${DOC_SEAL_PAYLOAD_PREFIX}~${prefix}~${docNumber}~${sig}`;
  }

  parsePayload(text: string): ParsedSealPayload | null {
    if (typeof text !== 'string' || text.length > DOC_SEAL_MAX_PAYLOAD_LENGTH)
      return null;
    let payload = text.trim();
    if (/^https?:\/\//i.test(payload)) {
      try {
        const url = new URL(payload);
        const values = url.searchParams.getAll('d');
        if (values.length !== 1 || url.hash || url.username || url.password)
          return null;
        payload = values[0];
      } catch {
        return null;
      }
    }
    const artifact = DOC_SEAL_ARTIFACT_PAYLOAD_RE.exec(payload);
    if (artifact && artifact[0] === payload) {
      return {
        companyIdPrefix: artifact[1].toLowerCase(),
        docNumber: artifact[2],
        artifactId: artifact[3].toLowerCase(),
        sig: artifact[4].toLowerCase(),
      };
    }
    const match = DOC_SEAL_PAYLOAD_RE.exec(payload);
    if (!match || match[0] !== payload) return null;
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
    artifactId?: string,
  ): Promise<string> {
    const payload = this.buildPayload(
      companyId,
      docNumber,
      docType,
      artifactId,
    );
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
      if (verifyBaseUrl !== '') {
        let url: URL | null;
        try {
          url = new URL(verifyBaseUrl);
        } catch {
          url = null;
        }
        if (
          !url ||
          !/^https?:\/\/[^\s?#]+$/i.test(verifyBaseUrl) ||
          url.username ||
          url.password
        ) {
          throw new DocSealException(
            DOC_SEAL_ERROR_CODES.INVALID_INPUT,
            'URL de vérification invalide (http(s)://…, sans identifiants, paramètres ni fragment).',
            HttpStatus.BAD_REQUEST,
          );
        }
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

  /** Le sceau et sa chaîne sont immuables ; chaque PDF a son propre artifact. */
  async seal(
    input: SealInput & { pdfSha256?: string | null; artifactId?: string },
  ): Promise<SealRecord> {
    if (input.artifactId && !input.pdfSha256) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Empreinte requise pour cette génération.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const signature = this.signatureFor(
      input.companyId,
      input.docNumber,
      input.docType,
    );
    return this.prisma.$transaction(async (tx) => {
      // Transaction-scoped, parameterized lock: serialize all writers of this chain.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`doc-seal:${input.companyId}`}, 0))`;
      let seal = await tx.docSeal.findUnique({
        where: {
          companyId_docNumber: {
            companyId: input.companyId,
            docNumber: input.docNumber,
          },
        },
      });
      if (seal && seal.docType !== input.docType) {
        throw new DocSealException(
          DOC_SEAL_ERROR_CODES.INVALID_INPUT,
          'Identité documentaire incompatible avec le sceau existant.',
          HttpStatus.CONFLICT,
        );
      }
      const issuedAt = new Date();
      if (!seal) {
        const prev = await tx.docSeal.findFirst({
          where: { companyId: input.companyId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { sealHash: true, createdAt: true },
        });
        const prevSealHash = prev?.sealHash ?? '';
        const sealHash = createHash('sha256')
          .update(
            `${prevSealHash}|${input.companyId}|${input.docNumber}|${input.docType}|${signature}`,
          )
          .digest('hex');
        // Keep the chain cursor monotonic even when transactions share a millisecond.
        const createdAt = new Date(
          Math.max(issuedAt.getTime(), (prev?.createdAt.getTime() ?? 0) + 1),
        );
        seal = await tx.docSeal.create({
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
            issuedAt,
            createdAt,
            issuedByUserId: input.issuedByUserId ?? null,
          },
        });
      }
      if (input.pdfSha256) {
        await tx.docSealArtifact.create({
          data: {
            id: input.artifactId ?? randomUUID(),
            sealId: seal.id,
            pdfSha256: input.pdfSha256,
            visibility: input.visibility ?? seal.visibility,
            issuedAt,
            issuedByUserId: input.issuedByUserId ?? null,
          },
        });
      }
      return seal;
    });
  }

  async verifyPayload(text: string, userId?: string): Promise<VerifyReport> {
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
      parsed.artifactId,
      userId,
    );
  }

  async verifyUid(
    docNumber: string,
    companyIdPrefix?: string,
    userId?: string,
  ): Promise<VerifyReport> {
    const uid = this.validUid(docNumber);
    const prefix = (companyIdPrefix ?? '').replace(/-/g, '').toLowerCase();
    if (prefix && !/^[0-9a-f]{8}$/.test(prefix)) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Préfixe de société invalide.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.verifySeal(prefix, uid, null, undefined, userId);
  }

  /** Le hash sélectionne la génération et désambiguïse les sociétés. */
  async verifyFile(
    bytes: Buffer,
    docNumber?: string | null,
    userId?: string,
    payload?: string,
  ): Promise<VerifyFileReport> {
    const fileSha256 = createHash('sha256').update(bytes).digest('hex');
    const uid =
      docNumber === undefined || docNumber === null
        ? null
        : this.validUid(docNumber);
    const parsed =
      payload === undefined ? undefined : this.parsePayload(payload);
    if (parsed === null || (parsed && uid && uid !== parsed.docNumber)) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Code de scellement invalide ou incompatible avec le numéro fourni.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const lookupNumber = parsed?.docNumber ?? uid;
    const candidates = await this.prisma.docSeal.findMany({
      where: lookupNumber
        ? { docNumber: lookupNumber }
        : {
            OR: [
              { pdfSha256: fileSha256 },
              { artifacts: { some: { pdfSha256: fileSha256 } } },
            ],
          },
      include: { artifacts: true },
    });
    if (parsed) {
      const scoped = candidates.filter(
        (seal) =>
          this.matchesPrefix(seal, parsed.companyIdPrefix) &&
          (!parsed.artifactId ||
            seal.artifacts.some(
              (artifact) => artifact.id === parsed.artifactId,
            )),
      );
      const signed = scoped.filter((seal) =>
        this.signatureMatches(seal, parsed.sig, parsed.artifactId),
      );
      const seal = this.unambiguous(signed.length ? signed : scoped);
      if (!seal)
        return {
          ...this.unknown(parsed.docNumber),
          fileSha256,
          fileMatch: null,
        };
      const generation = parsed.artifactId
        ? seal.artifacts.find((artifact) => artifact.id === parsed.artifactId)!
        : seal;
      const fileMatch = generation.pdfSha256
        ? generation.pdfSha256 === fileSha256
        : null;
      const report = await this.report(
        seal,
        generation,
        fileMatch === true &&
          this.signatureMatches(seal, parsed.sig, parsed.artifactId),
        fileMatch === null ? 'UNVERIFIABLE' : 'SIGNATURE_INVALID',
        userId,
      );
      return {
        ...report,
        fileSha256,
        fileMatch: report.requiresAuth ? null : fileMatch,
      };
    }
    const matching = candidates.filter(
      (seal) =>
        seal.pdfSha256 === fileSha256 ||
        seal.artifacts.some((a) => a.pdfSha256 === fileSha256),
    );
    const seal = this.unambiguous(matching.length ? matching : candidates);
    if (!seal) return { ...this.unknown(uid), fileSha256, fileMatch: null };
    const artifact = this.unambiguous(
      seal.artifacts.filter((a) => a.pdfSha256 === fileSha256),
    );
    const generation = artifact ?? seal;
    const hasHash = Boolean(seal.pdfSha256) || seal.artifacts.length > 0;
    const fileMatch = hasHash ? matching.includes(seal) : null;
    const report = await this.report(
      seal,
      generation,
      fileMatch === true,
      fileMatch === null ? 'UNVERIFIABLE' : 'SIGNATURE_INVALID',
      userId,
    );
    return {
      ...report,
      fileSha256,
      fileMatch: report.requiresAuth ? null : fileMatch,
    };
  }

  private async verifySeal(
    companyIdPrefix: string,
    docNumber: string,
    sig: string | null,
    artifactId?: string,
    userId?: string,
  ): Promise<VerifyReport> {
    if (artifactId) {
      const artifact = await this.prisma.docSealArtifact.findUnique({
        where: { id: artifactId },
        include: { seal: true },
      });
      if (
        !artifact ||
        artifact.seal.docNumber !== docNumber ||
        !this.matchesPrefix(artifact.seal, companyIdPrefix)
      )
        return this.unknown(docNumber);
      return this.report(
        artifact.seal,
        artifact,
        Boolean(artifact.pdfSha256) &&
          this.signatureMatches(artifact.seal, sig, artifactId),
        artifact.pdfSha256 ? 'SIGNATURE_INVALID' : 'UNVERIFIABLE',
        userId,
      );
    }
    const candidates = (
      await this.prisma.docSeal.findMany({ where: { docNumber } })
    ).filter(
      (seal) => !companyIdPrefix || this.matchesPrefix(seal, companyIdPrefix),
    );
    // Prefix collisions are resolved only by a matching signature, never by row order.
    const signed =
      sig === null
        ? []
        : candidates.filter((seal) => this.signatureMatches(seal, sig));
    const seal = this.unambiguous(signed.length ? signed : candidates);
    if (!seal) return this.unknown(docNumber);
    return this.report(
      seal,
      seal,
      Boolean(seal.pdfSha256) && this.signatureMatches(seal, sig),
      seal.pdfSha256 ? 'SIGNATURE_INVALID' : 'UNVERIFIABLE',
      userId,
    );
  }

  private matchesPrefix(seal: DocSeal, prefix: string): boolean {
    return seal.companyId.replace(/-/g, '').toLowerCase().startsWith(prefix);
  }

  private signatureMatches(
    seal: DocSeal,
    sig: string | null,
    artifactId?: string,
  ): boolean {
    if (sig === null) return true;
    const expected = this.signatureFor(
      seal.companyId,
      seal.docNumber,
      seal.docType,
      artifactId,
    ).slice(0, 16);
    return (
      sig.length === expected.length &&
      timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    );
  }

  private unambiguous<T>(rows: T[]): T | undefined {
    if (rows.length > 1) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.AMBIGUOUS,
        'Identifiant ambigu. Utilisez le QR ou le PDF du document.',
        HttpStatus.CONFLICT,
      );
    }
    return rows[0];
  }

  private validUid(value: string): string {
    if (typeof value !== 'string' || value.length > 120 || !value.trim()) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Identifiant de document invalide.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return value.trim();
  }

  private unknown(docNumber: string | null): VerifyReport {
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

  private async report(
    seal: DocSeal,
    generation: Pick<DocSealArtifact, 'visibility' | 'issuedAt'>,
    signatureValid: boolean,
    invalidStatus: 'UNVERIFIABLE' | 'SIGNATURE_INVALID',
    userId?: string,
  ): Promise<VerifyReport> {
    // Permission scope comes exclusively from the stored seal, not request tenancy.
    if (
      generation.visibility !== DOC_SEAL_VISIBILITIES.PUBLIC &&
      (!userId ||
        !(await this.permissions.evaluate(
          userId,
          PERMISSION_KEYS.documentsRead,
          { companyId: seal.companyId },
        )))
    ) {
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
    return {
      found: true,
      status:
        seal.status === DOC_SEAL_STATUSES.VOIDED
          ? 'VOIDED'
          : signatureValid
            ? 'VALID'
            : invalidStatus,
      signatureValid,
      requiresAuth: false,
      docType: seal.docType,
      docNumber: seal.docNumber,
      issuedAt: generation.issuedAt.toISOString(),
      company,
    };
  }

  async void(
    companyId: string,
    docNumber: string,
    reason?: string,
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
