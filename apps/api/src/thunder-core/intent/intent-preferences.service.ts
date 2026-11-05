import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma, SetLevel } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { buildScopeKey } from '../../settings/settings.constants';
import {
  X_ACTIONS,
  type XAction,
  type XPaymentMethod,
} from './intent-actions.dto';
import type { IntentPreferencesDto } from './intent-preferences.dto';

export type XPreferences = {
  defaultPaymentMethod: XPaymentMethod | null;
  autoActions: XAction[];
  version: number;
};

type Context = { companyId: string; userId: string };

const DEF_KEY = 'thunder.x.preferences';
const METHODS = new Set<string>(['transfer', 'cheque', 'cash']);

/** Personal defaults for AUTHORITY X. They pre-check boxes; they never execute. */
@Injectable()
export class IntentPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  private identity(context: Context) {
    return {
      defKey: DEF_KEY,
      scopeKey: buildScopeKey(SetLevel.USER, {
        companyId: context.companyId,
        subjectId: context.userId,
      }),
    };
  }

  async get(context: Context): Promise<XPreferences> {
    const row = await this.prisma.setValue.findUnique({
      where: { defKey_scopeKey: this.identity(context) },
    });
    if (!row || row.deletedAt)
      return {
        defaultPaymentMethod: null,
        autoActions: [],
        version: row?.version ?? 0,
      };
    const value = row.valueJson as {
      defaultPaymentMethod?: unknown;
      autoActions?: unknown;
    } | null;
    const method = value?.defaultPaymentMethod ?? null;
    const auto = value?.autoActions;
    if (
      (method !== null && !METHODS.has(method as string)) ||
      !Array.isArray(auto) ||
      !auto.every(
        (id) =>
          typeof id === 'string' && (X_ACTIONS as readonly string[]).includes(id),
      ) ||
      new Set(auto).size !== auto.length
    ) {
      throw new ConflictException(
        'Préférences invalides : enregistrez-les à nouveau.',
      );
    }
    return {
      defaultPaymentMethod: method as XPaymentMethod | null,
      autoActions: X_ACTIONS.filter((id) => (auto as string[]).includes(id)),
      version: row.version,
    };
  }

  async save(
    context: Context,
    dto: IntentPreferencesDto,
  ): Promise<XPreferences> {
    const preferences = {
      defaultPaymentMethod: (dto.defaultPaymentMethod ??
        null) as XPaymentMethod | null,
      autoActions: X_ACTIONS.filter((id) => dto.autoActions.includes(id)),
    };
    const identity = this.identity(context);
    try {
      const row = await this.prisma.$transaction(
        async (tx) => {
          await tx.setDef.upsert({
            where: { key: identity.defKey },
            update: {},
            create: {
              key: identity.defKey,
              valueType: 'json',
              defaultJson: { defaultPaymentMethod: null, autoActions: [] },
              isPrefOnly: true,
              description: 'Préférences personnelles de préparation AUTHORITY X',
            },
          });
          if (dto.version === 0) {
            return tx.setValue.create({
              data: {
                ...identity,
                level: SetLevel.USER,
                companyId: context.companyId,
                valueJson: preferences,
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
            data: {
              valueJson: preferences,
              version: { increment: 1 },
              deletedAt: null,
            },
          });
          if (changed.count !== 1)
            throw new ConflictException(
              'Les préférences ont changé. Actualisez avant de les enregistrer à nouveau.',
            );
          return tx.setValue.findUniqueOrThrow({
            where: { defKey_scopeKey: identity },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return { ...preferences, version: row.version };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2034'].includes(error.code)
      ) {
        throw new ConflictException(
          'Les préférences ont changé. Actualisez avant de les enregistrer à nouveau.',
        );
      }
      throw error;
    }
  }
}
