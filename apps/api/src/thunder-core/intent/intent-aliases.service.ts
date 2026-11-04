import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma, SetLevel } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { buildScopeKey } from '../../settings/settings.constants';
import type { IntentAliasesDto } from './intent-aliases.dto';

export type IntentAlias = { alias: string; raw: string };
export type IntentAliasContext = { companyId: string; userId: string };

const DEF_KEY = 'thunder.x.aliases';
const MAX_ALIASES = 20;
/** Words already meaningful to the parser; an alias must not shadow them. */
const RESERVED = new Set([
  'plein',
  'mouvement',
  'mouvements',
  'releve',
  'releves',
  'historique',
  'historiques',
  'situation',
  'payer',
  'paye',
  'paie',
  'vente',
  'vendre',
  'achat',
  'acheter',
  'virement',
  'virer',
  'depense',
  'depenses',
  'depenser',
  'encaisser',
  'encaissement',
  'salaire',
  'salaires',
  'comptabiliser',
  'ecriture',
  'ecritures',
  'transfert',
  'transferts',
]);

function normalizeToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase();
}

@Injectable()
export class IntentAliasesService {
  constructor(private readonly prisma: PrismaService) {}

  private identity(context: IntentAliasContext) {
    return {
      defKey: DEF_KEY,
      scopeKey: buildScopeKey(SetLevel.USER, {
        companyId: context.companyId,
        subjectId: context.userId,
      }),
    };
  }

  async list(
    context: IntentAliasContext,
  ): Promise<{ aliases: IntentAlias[]; version: number }> {
    const row = await this.prisma.setValue.findUnique({
      where: { defKey_scopeKey: this.identity(context) },
    });
    if (!row || row.deletedAt)
      return { aliases: [], version: row?.version ?? 0 };
    const value = row.valueJson as { aliases?: unknown } | null;
    if (
      !Array.isArray(value?.aliases) ||
      !value.aliases.every(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as IntentAlias).alias === 'string' &&
          typeof (item as IntentAlias).raw === 'string',
      )
    ) {
      throw new ConflictException(
        'Raccourcis invalides : enregistrez-les à nouveau.',
      );
    }
    return { aliases: value.aliases as IntentAlias[], version: row.version };
  }

  async save(
    context: IntentAliasContext,
    dto: IntentAliasesDto,
  ): Promise<{ aliases: IntentAlias[]; version: number }> {
    const aliases: IntentAlias[] = dto.aliases.map((item) => ({
      alias: item.alias.trim(),
      raw: item.raw.trim().replace(/\s+/g, ' '),
    }));
    const seen = new Set<string>();
    for (const item of aliases) {
      const key = normalizeToken(item.alias);
      if (seen.has(key))
        throw new BadRequestException(
          `Le raccourci « ${item.alias} » est déjà utilisé.`,
        );
      if (RESERVED.has(key))
        throw new BadRequestException(
          `« ${item.alias} » est réservé à une opération. Choisissez un autre mot.`,
        );
      seen.add(key);
      if (/^\s*\d+(?:[.,]\d+)?\s*$/.test(item.raw))
        throw new BadRequestException(
          'La commande du raccourci doit contenir une opération, pas seulement un nombre.',
        );
    }
    if (aliases.length > MAX_ALIASES)
      throw new BadRequestException(
        `Limitez-vous à ${MAX_ALIASES} raccourcis.`,
      );

    const identity = this.identity(context);
    const valueJson = { aliases };
    try {
      const row = await this.prisma.$transaction(
        async (tx) => {
          await tx.setDef.upsert({
            where: { key: identity.defKey },
            update: {},
            create: {
              key: identity.defKey,
              valueType: 'json',
              defaultJson: { aliases: [] },
              isPrefOnly: true,
              description: 'Raccourcis personnels AUTHORITY X',
            },
          });
          if (dto.version === 0) {
            return tx.setValue.create({
              data: {
                ...identity,
                level: SetLevel.USER,
                companyId: context.companyId,
                valueJson,
                version: 1,
              },
            });
          }
          const changed = await tx.setValue.updateMany({
            where: {
              ...identity,
              companyId: context.companyId,
              version: dto.version,
            },
            data: { valueJson, version: { increment: 1 }, deletedAt: null },
          });
          if (changed.count !== 1)
            throw new ConflictException(
              'Les raccourcis ont changé. Actualisez avant de les enregistrer à nouveau.',
            );
          return tx.setValue.findUniqueOrThrow({
            where: { defKey_scopeKey: identity },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return { aliases, version: row.version };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2034'].includes(error.code)
      ) {
        throw new ConflictException(
          'Les raccourcis ont changé. Actualisez avant de les enregistrer à nouveau.',
        );
      }
      throw error;
    }
  }

  /** Replaces a leading shorthand with its stored command, keeping any extra tokens. */
  async expand(context: IntentAliasContext, raw: string): Promise<string> {
    const input = raw.trim();
    if (!input) return input;
    const first = input.split(/\s+/)[0];
    let aliases: IntentAlias[];
    try {
      ({ aliases } = await this.list(context));
    } catch {
      return input;
    }
    const key = normalizeToken(first);
    const hit = aliases.find((item) => normalizeToken(item.alias) === key);
    if (!hit) return input;
    const rest = input.slice(first.length).trim();
    return rest ? `${hit.raw} ${rest}` : hit.raw;
  }
}
