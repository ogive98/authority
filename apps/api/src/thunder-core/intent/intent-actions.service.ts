import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma, SetLevel } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { buildScopeKey } from '../../settings/settings.constants';
import { PermissionService } from '../../permissions/permission.service';
import {
  PERMISSION_KEYS,
  type PermissionKey,
} from '../../permissions/permission.constants';
import { ModuleRegistryService } from '../../modules-registry/module-registry.service';
import { IntentPrepareService } from './intent-prepare.service';
import {
  X_OPERATIONS,
  type IntentActionProfileDto,
  type IntentActionsPreviewDto,
  type XAction,
  type XOperation,
} from './intent-actions.dto';
import {
  ACTION_DEFINITIONS,
  BASE_ACTIONS,
  actionsFor,
} from './intent-action-plan';

type Context = { companyId: string; userId: string; siteId?: string };

@Injectable()
export class IntentActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prepare: IntentPrepareService,
    private readonly permissions: PermissionService,
    private readonly modules: ModuleRegistryService,
  ) {}

  private profileIdentity(context: Context, operation: XOperation) {
    return {
      defKey: `thunder.x.actions.${operation}`,
      scopeKey: buildScopeKey(SetLevel.USER, {
        companyId: context.companyId,
        subjectId: context.userId,
      }),
    };
  }

  private validateActions(operation: XOperation, actions: XAction[]) {
    const allowed = new Set(actionsFor(operation).map((action) => action.id));
    if (
      new Set(actions).size !== actions.length ||
      actions.some((id) => !allowed.has(id))
    ) {
      throw new BadRequestException(
        'Actions incompatibles avec cette opération.',
      );
    }
  }

  private async profile(context: Context, operation: XOperation) {
    const identity = this.profileIdentity(context, operation);
    const row = await this.prisma.setValue.findUnique({
      where: { defKey_scopeKey: identity },
    });
    if (!row || row.deletedAt)
      return { version: row?.version ?? 0, actions: null };
    const value = row.valueJson as { actions?: unknown } | null;
    if (
      !Array.isArray(value?.actions) ||
      !value.actions.every((id) => typeof id === 'string')
    ) {
      throw new ConflictException(
        'Profil invalide : enregistrez à nouveau vos choix.',
      );
    }
    const actions = value.actions as XAction[];
    this.validateActions(operation, actions);
    return { version: row.version, actions };
  }

  private async availableActions(context: Context, operation: XOperation) {
    const decisions = new Map<string, Promise<boolean>>();
    const moduleDecisions = new Map<string, Promise<boolean>>();
    const can = (module: string, permission: PermissionKey) => {
      const key = `${module}:${permission}`;
      if (!decisions.has(key)) {
        if (!moduleDecisions.has(module))
          moduleDecisions.set(
            module,
            this.modules.isEnabled(context.companyId, module),
          );
        decisions.set(
          key,
          Promise.all([
            moduleDecisions.get(module)!,
            this.permissions.evaluate(context.userId, permission, {
              companyId: context.companyId,
              siteId: context.siteId,
            }),
          ]).then(([enabled, allowed]) => enabled && allowed),
        );
      }
      return decisions.get(key)!;
    };
    return Promise.all(
      actionsFor(operation).map(async (action) => {
        const definition = ACTION_DEFINITIONS[action.id];
        const checks = await Promise.all(
          definition.permissions.map((key) => can(definition.module, key)),
        );
        if (operation === 'salary_payment')
          checks.push(
            await can('hr', PERMISSION_KEYS.hrEmployeeWrite),
            await can('hr', PERMISSION_KEYS.hrWageRead),
          );
        return {
          ...action,
          available: checks.every(Boolean),
          unavailableReason: checks.every(Boolean)
            ? null
            : 'Droits ou module indisponibles.',
        };
      }),
    );
  }

  private selectionIssues(
    actions: Awaited<ReturnType<IntentActionsService['availableActions']>>,
    selectedIds: XAction[],
    method?: string,
  ) {
    const selected = new Set(selectedIds);
    const issues: string[] = [];
    if (!selected.size) issues.push('Sélectionnez au moins une action.');
    for (const action of actions.filter((item) => selected.has(item.id))) {
      if (!action.available)
        issues.push(`${action.label} : droits ou module indisponibles.`);
      for (const dependency of action.dependencies) {
        if (!selected.has(dependency))
          issues.push(
            `${action.label} nécessite « ${ACTION_DEFINITIONS[dependency].label} ».`,
          );
      }
      if (
        action.requiresAny.length &&
        !action.requiresAny.some((id) => selected.has(id))
      ) {
        issues.push(
          `${action.label} nécessite au moins une action : ${action.requiresAny.map((id) => ACTION_DEFINITIONS[id].label).join(', ')}.`,
        );
      }
    }
    if (selected.has('record_payment') && !method)
      issues.push('Choisissez un mode de règlement.');
    if (selected.has('transfer_order') && method !== 'transfer')
      issues.push('L’ordre de virement nécessite le mode virement.');
    if (
      selected.has('record_payment') &&
      method === 'transfer' &&
      actions.some((a) => a.id === 'transfer_order') &&
      !selected.has('transfer_order')
    ) {
      issues.push(
        'Pour un virement, cochez aussi « Générer l’ordre de virement ».',
      );
    }
    return issues;
  }

  /** Every per-operation profile plus its allowed action graph for the X settings panel. */
  async listProfiles(context: Context) {
    const profiles = await Promise.all(
      X_OPERATIONS.map(async (operation) => {
        const current = await this.profile(context, operation);
        return {
          operation,
          actions: actionsFor(operation),
          selectedActions: current.actions ?? [],
          version: current.version,
        };
      }),
    );
    return { profiles };
  }

  async preview(context: Context, dto: IntentActionsPreviewDto) {
    const result = await this.prepare.prepare({
      ...context,
      dto: {
        raw: dto.raw,
        entityId: dto.entityId,
        entityKind: dto.entityKind,
        at: dto.at,
        recentPurchaseId: dto.recentPurchaseId,
      },
    });
    const suggestion = result.suggestions.find(
      (item) => item.id === dto.suggestionId,
    );
    if (
      !suggestion ||
      result.ambiguous ||
      !X_OPERATIONS.includes(suggestion.actionId as XOperation)
    ) {
      throw new BadRequestException(
        'La proposition a changé. Revenez à la saisie et sélectionnez une proposition actuelle.',
      );
    }
    const operation = suggestion.actionId as XOperation;
    const profile = await this.profile(context, operation);
    const actions = await this.availableActions(context, operation);
    const selectedIds =
      dto.actions ??
      profile.actions ??
      BASE_ACTIONS[operation]
        .slice(0, 1)
        .filter((id) => actions.some((a) => a.id === id && a.available));
    this.validateActions(operation, selectedIds);
    return {
      mode: 'preview' as const,
      operation,
      suggestion,
      parsed: result.parsed,
      at: suggestion.prefill.at,
      actions,
      selectedActions: actions
        .filter((a) => selectedIds.includes(a.id))
        .map((a) => a.id),
      paymentMethod: dto.paymentMethod ?? null,
      issues: this.selectionIssues(actions, selectedIds, dto.paymentMethod),
      requirements: suggestion.requirements,
      profileVersion: profile.version,
      notice:
        'Préparation uniquement : aucun achat, règlement, document ou mouvement comptable enregistré.',
    };
  }

  async saveProfile(context: Context, dto: IntentActionProfileDto) {
    this.validateActions(dto.operation, dto.actions);
    const identity = this.profileIdentity(context, dto.operation);
    const valueJson = {
      actions: actionsFor(dto.operation)
        .filter((a) => dto.actions.includes(a.id))
        .map((a) => a.id),
    };
    try {
      const row = await this.prisma.$transaction(
        async (tx) => {
          await tx.setDef.upsert({
            where: { key: identity.defKey },
            update: {},
            create: {
              key: identity.defKey,
              valueType: 'json',
              defaultJson: { actions: [] },
              isPrefOnly: true,
              description: 'Préférences personnelles des actions AUTHORITY X',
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
              'Le profil a changé. Actualisez avant de l’enregistrer à nouveau.',
            );
          return tx.setValue.findUniqueOrThrow({
            where: { defKey_scopeKey: identity },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return {
        operation: dto.operation,
        actions: valueJson.actions,
        version: row.version,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2034'].includes(error.code)
      ) {
        throw new ConflictException(
          'Le profil a changé. Actualisez avant de l’enregistrer à nouveau.',
        );
      }
      throw error;
    }
  }
}
