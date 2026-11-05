import { Prisma, SetLevel } from '@prisma/client';
import { validate } from 'class-validator';
import type { PrismaService } from '../../prisma/prisma.service';
import type { PermissionService } from '../../permissions/permission.service';
import type { ModuleRegistryService } from '../../modules-registry/module-registry.service';
import {
  PERMISSION_KEYS as P,
  type PermissionKey,
} from '../../permissions/permission.constants';
import { IntentActionsService } from './intent-actions.service';
import { actionsFor } from './intent-action-plan';
import {
  IntentActionProfileDto,
  IntentActionsPreviewDto,
  X_ACTIONS,
  X_OPERATIONS,
  type XAction,
  type XOperation,
} from './intent-actions.dto';
import type {
  IntentPrepareService,
  IntentPrepareResult,
  IntentSuggestionDto,
} from './intent-prepare.service';
import { parseIntentCommand } from './intent-parse';

// Infrastructure imports are inert; service, graph, parser and DTO validation are real.
jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../../permissions/permission.service', () => ({
  PermissionService: class {},
}));
jest.mock('../../modules-registry/module-registry.service', () => ({
  ModuleRegistryService: class {},
}));

const context = {
  companyId: '00000000-0000-4000-8000-000000000001',
  userId: '00000000-0000-4000-8000-000000000002',
  siteId: '00000000-0000-4000-8000-000000000003',
};
const ENTITY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RAW = 'payer Ahmed 125 DT';
const DATE = '2026-10-22';

function suggestion(
  operation: IntentSuggestionDto['actionId'] = 'purchase',
): IntentSuggestionDto {
  return {
    id: `${operation}-${ENTITY}-none`,
    actionId: operation,
    icon: 'receipt',
    title: 'Server suggestion',
    description: 'Prepared only',
    route: '/workflow',
    score: 70,
    entity: null,
    product: null,
    prefill: { at: DATE, amount: '125.000', raw: RAW },
    requirements: [
      'Choisir le fournisseur',
      'Tarif fournisseur applicable à renseigner',
    ],
    amount: 125,
    currency: 'TND',
  };
}

function setup(
  options: {
    operation?: XOperation;
    denied?: PermissionKey[];
    disabled?: string[];
  } = {},
) {
  const mutation = jest.fn(() => {
    throw new Error('Unexpected infrastructure access');
  });
  const forbidden = new Proxy({}, { get: () => mutation });
  const guard = <T extends object>(target: T): T =>
    new Proxy(target, {
      get: (object, key) =>
        key in object ? Reflect.get(object, key) : mutation,
    });
  const db = new Proxy(
    {
      setValue: guard({ findUnique: jest.fn().mockResolvedValue(null) }),
      setDef: forbidden,
      $transaction: jest.fn().mockImplementation(mutation),
    },
    {
      get: (object, key) =>
        key in object
          ? Reflect.get(object, key)
          : String(key).startsWith('$')
            ? mutation
            : forbidden,
    },
  );
  const permissions = {
    evaluate: jest.fn(
      async (_user: string, key: PermissionKey, _scope: unknown) =>
        !options.denied?.includes(key),
    ),
  };
  const modules = {
    isEnabled: jest.fn(
      async (_company: string, key: string) => !options.disabled?.includes(key),
    ),
  };
  const prepared: IntentPrepareResult = {
    correlationId: 'server-correlation',
    source: 'thunder',
    parsed: parseIntentCommand(RAW),
    entities: [],
    ambiguous: false,
    suggestions: [suggestion(options.operation)],
    notices: [],
    openWorkflow: null,
  };
  const prepare = { prepare: jest.fn().mockResolvedValue(prepared) };
  const service = new IntentActionsService(
    db as unknown as PrismaService,
    prepare as unknown as IntentPrepareService,
    permissions as unknown as PermissionService,
    modules as unknown as ModuleRegistryService,
  );
  const run = (patch: Partial<IntentActionsPreviewDto> = {}, scope = context) =>
    service.preview(scope, {
      raw: RAW,
      suggestionId: prepared.suggestions[0]?.id ?? 'missing',
      ...patch,
    });
  return {
    db,
    mutation,
    forbidden,
    guard,
    permissions,
    modules,
    prepared,
    prepare,
    service,
    run,
  };
}

const identity = (operation: XOperation, scope = context) => ({
  defKey: `thunder.x.actions.${operation}`,
  scopeKey: `user:${scope.companyId}:${scope.userId}`,
});

describe('IntentActionsService preview boundary', () => {
  it.each(X_OPERATIONS)(
    '%s never writes or claims execution, even with every action selected',
    async (operation) => {
      const h = setup({ operation });
      const result = await h.run({
        actions: actionsFor(operation).map((a) => a.id),
        paymentMethod: 'transfer',
      });
      expect(result.mode).toBe('preview');
      expect(result.notice).toMatch(/Préparation uniquement/);
      expect(result.notice).toMatch(/aucun/);
      for (const key of [
        'success',
        'executed',
        'execution',
        'created',
        'documents',
        'paymentId',
      ]) {
        expect(result).not.toHaveProperty(key);
      }
      expect(result.requirements).toEqual(
        h.prepared.suggestions[0].requirements,
      );
      expect(result.parsed).toEqual(h.prepared.parsed);
      expect(h.db.setValue.findUnique).toHaveBeenCalledTimes(1);
      expect(h.db.$transaction).not.toHaveBeenCalled();
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it('forwards only tenant/site/raw/entity/date and trusts returned values, not client amounts', async () => {
    const h = setup();
    const result = await h.run(
      Object.assign(
        { entityId: ENTITY, entityKind: 'supplier', at: '2026-10-01' },
        {
          amount: 999999,
          quantity: 999,
          unitPrice: 1,
          companyId: 'forged',
          userId: 'forged',
          operation: 'journal',
          prefill: { amount: '999999' },
          actions: ['receive_purchase'] as XAction[],
        },
      ),
    );
    expect(h.prepare.prepare).toHaveBeenCalledTimes(1);
    expect(h.prepare.prepare).toHaveBeenCalledWith({
      ...context,
      dto: {
        raw: RAW,
        entityId: ENTITY,
        entityKind: 'supplier',
        at: '2026-10-01',
      },
    });
    expect(result.operation).toBe('purchase');
    expect(result.at).toBe(DATE);
    expect(result.suggestion.amount).toBe(125);
    expect(result.suggestion.prefill.amount).toBe('125.000');
    expect(result.parsed).toEqual(h.prepared.parsed);
  });

  it.each(['ambiguous', 'missing', 'missing-id', 'forged', 'open_entity'])(
    'rejects %s before profile or action permission reads',
    async (kind) => {
      const h = setup();
      const id =
        kind === 'missing-id' ? undefined : h.prepared.suggestions[0].id;
      if (kind === 'ambiguous') h.prepared.ambiguous = true;
      if (kind === 'missing') h.prepared.suggestions = [];
      if (kind === 'open_entity')
        h.prepared.suggestions = [suggestion('open_entity')];
      await expect(
        h.run({
          suggestionId:
            kind === 'open_entity'
              ? h.prepared.suggestions[0].id
              : kind === 'forged'
                ? `${id}-forged`
                : id,
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(h.db.setValue.findUnique).not.toHaveBeenCalled();
      expect(h.permissions.evaluate).not.toHaveBeenCalled();
      expect(h.modules.isEnabled).not.toHaveBeenCalled();
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it('selects only the matching currently returned suggestion, not the first or an action name', async () => {
    const h = setup();
    const second = suggestion('ap_payment');
    h.prepared.suggestions.push(second);
    expect((await h.run({ suggestionId: second.id })).suggestion).toEqual(
      second,
    );
    await expect(
      h.run({ suggestionId: second.actionId }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('re-prepares each request and rejects a previously returned ID that disappeared', async () => {
    const h = setup();
    const id = h.prepared.suggestions[0].id;
    await h.run();
    h.prepared.suggestions = [];
    h.db.setValue.findUnique.mockClear();
    h.permissions.evaluate.mockClear();
    h.modules.isEnabled.mockClear();
    await expect(h.run({ suggestionId: id })).rejects.toMatchObject({
      status: 400,
    });
    expect(h.prepare.prepare).toHaveBeenCalledTimes(2);
    expect(h.db.setValue.findUnique).not.toHaveBeenCalled();
    expect(h.permissions.evaluate).not.toHaveBeenCalled();
    expect(h.modules.isEnabled).not.toHaveBeenCalled();
  });

  it.each([
    ['purchase', 'receive_purchase'],
    ['expense', 'receive_purchase'],
    ['sale', 'record_sale'],
    ['ap_payment', 'record_payment'],
    ['ar_payment', 'record_payment'],
    ['salary_payment', 'record_payment'],
    ['transfer', 'record_payment'],
    ['journal', 'post_accounting'],
  ] as [XOperation, XAction][])(
    'defaults %s to only %s',
    async (operation, action) => {
      const h = setup({ operation });
      const result = await h.run();
      expect(result.selectedActions).toEqual([action]);
      expect(result.profileVersion).toBe(0);
    },
  );

  it.each([
    {
      saved: ['record_payment'],
      explicit: undefined,
      expected: ['record_payment'],
    },
    { saved: [], explicit: undefined, expected: [] },
    { saved: ['record_payment'], explicit: [], expected: [] },
    {
      saved: ['record_payment'],
      explicit: ['receive_purchase'],
      expected: ['receive_purchase'],
    },
  ])(
    'honors saved and explicit actions: %j',
    async ({ saved, explicit, expected }) => {
      const h = setup();
      h.db.setValue.findUnique.mockResolvedValue({
        version: 7,
        valueJson: { actions: saved },
      });
      const result = await h.run({
        actions: explicit as XAction[] | undefined,
        paymentMethod: 'cash',
      });
      expect(result.selectedActions).toEqual(expected);
      expect(result.profileVersion).toBe(7);
      expect(result.issues).toEqual(
        expected.length ? [] : ['Sélectionnez au moins une action.'],
      );
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it('does not fall through to a different default when the first is denied', async () => {
    const h = setup({ denied: [P.procurementReceiptPost] });
    const result = await h.run();
    expect(result.selectedActions).toEqual([]);
    expect(
      result.actions.find((a) => a.id === 'record_payment')?.available,
    ).toBe(true);
    expect(result.issues).toContain('Sélectionnez au moins une action.');
  });

  it.each(['saved', 'explicit'])(
    'keeps %s denied actions visible and blocked',
    async (source) => {
      const h = setup({ denied: [P.procurementReceiptPost] });
      if (source === 'saved')
        h.db.setValue.findUnique.mockResolvedValue({
          version: 3,
          valueJson: { actions: ['receive_purchase'] },
        });
      const result = await h.run(
        source === 'explicit' ? { actions: ['receive_purchase'] } : {},
      );
      expect(result.selectedActions).toEqual(['receive_purchase']);
      expect(
        result.actions.find((a) => a.id === 'receive_purchase'),
      ).toMatchObject({
        available: false,
        unavailableReason: expect.any(String),
      });
      expect(result.issues).toEqual([
        expect.stringMatching(/droits ou module indisponibles/),
      ]);
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['purchase', ['record_sale']],
    ['sale', ['transfer_order']],
    ['journal', ['record_payment']],
    ['ar_payment', ['withholding_attestation']],
    ['purchase', ['receive_purchase', 'receive_purchase']],
  ] as [XOperation, XAction[]][])(
    'rejects incompatible or duplicate actions for %s',
    async (operation, actions) => {
      const h = setup({ operation });
      await expect(h.run({ actions })).rejects.toMatchObject({ status: 400 });
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it('preserves preparation errors without reading profiles', async () => {
    const h = setup();
    const error = new Error('Preparation failed');
    h.prepare.prepare.mockRejectedValue(error);
    await expect(h.run()).rejects.toBe(error);
    expect(h.db.setValue.findUnique).not.toHaveBeenCalled();
    expect(h.permissions.evaluate).not.toHaveBeenCalled();
  });
});

describe('action graph and selection validation', () => {
  it.each(X_OPERATIONS)(
    '%s exposes only operation-compatible action nodes',
    (operation) => {
      const ids = actionsFor(operation).map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(
        expect.arrayContaining([
          'post_accounting',
          'export_pdf',
          'export_excel',
          'print_preview',
        ]),
      );
      expect(ids.includes('receive_purchase')).toBe(
        ['purchase', 'expense'].includes(operation),
      );
      expect(ids.includes('record_sale')).toBe(operation === 'sale');
      expect(ids.includes('record_payment')).toBe(operation !== 'journal');
      expect(ids.includes('transfer_order')).toBe(
        !['sale', 'ar_payment', 'journal'].includes(operation),
      );
      expect(ids.includes('withholding_attestation')).toBe(
        ['purchase', 'expense', 'ap_payment', 'transfer'].includes(operation),
      );
      for (const action of actionsFor(operation)) {
        expect(action.dependencies).toEqual(
          ['transfer_order', 'withholding_attestation'].includes(action.id)
            ? ['record_payment']
            : action.id === 'print_preview'
              ? ['export_pdf']
              : [],
        );
        for (const reference of [...action.dependencies, ...action.requiresAny])
          expect(ids).toContain(reference);
      }
    },
  );

  it.each([
    ['purchase', ['receive_purchase', 'record_payment']],
    ['sale', ['record_sale', 'record_payment']],
    ['ap_payment', ['record_payment']],
    ['journal', []],
  ] as [XOperation, XAction[]][])(
    '%s accounting requires a selected base action, except journal',
    (operation, required) => {
      expect(
        actionsFor(operation).find((a) => a.id === 'post_accounting')
          ?.requiresAny,
      ).toEqual(required);
    },
  );

  it('documents require a base document; journal exports require accounting', () => {
    for (const id of ['export_pdf', 'export_excel']) {
      expect(
        actionsFor('purchase').find((a) => a.id === id)?.requiresAny,
      ).toEqual([
        'receive_purchase',
        'record_payment',
        'transfer_order',
        'withholding_attestation',
      ]);
      expect(
        actionsFor('journal').find((a) => a.id === id)?.requiresAny,
      ).toEqual(['post_accounting']);
    }
  });

  it.each([
    'post_accounting',
    'transfer_order',
    'withholding_attestation',
    'export_pdf',
    'export_excel',
    'print_preview',
  ] as XAction[])(
    'reports %s dependencies without selecting them automatically',
    async (action) => {
      const h = setup();
      const result = await h.run({
        actions: [action],
        paymentMethod: 'transfer',
      });
      expect(result.selectedActions).toEqual([action]);
      expect(result.issues.some((issue) => issue.includes('nécessite'))).toBe(
        true,
      );
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it.each([
    'purchase',
    'expense',
    'ap_payment',
    'salary_payment',
    'transfer',
  ] as XOperation[])(
    '%s transfer payment mandates a selected order',
    async (operation) => {
      const h = setup({ operation });
      const blocked = await h.run({
        actions: ['record_payment'],
        paymentMethod: 'transfer',
      });
      expect(blocked.selectedActions).toEqual(['record_payment']);
      expect(blocked.issues).toEqual([expect.stringMatching(/cochez aussi/)]);
      const valid = await h.run({
        actions: ['record_payment', 'transfer_order'],
        paymentMethod: 'transfer',
      });
      expect(valid.issues).toEqual([]);
      expect(valid.mode).toBe('preview');
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, 'cash', 'cheque'] as const)(
    'order rejects payment method %s without switching it',
    async (paymentMethod) => {
      const h = setup();
      const result = await h.run({
        actions: ['record_payment', 'transfer_order'],
        paymentMethod,
      });
      expect(result.issues).toContain(
        'L’ordre de virement nécessite le mode virement.',
      );
      expect(result.paymentMethod).toBe(paymentMethod ?? null);
      expect(result.selectedActions).toEqual([
        'record_payment',
        'transfer_order',
      ]);
    },
  );

  it('payment requires an explicit method', async () => {
    const result = await setup().run({ actions: ['record_payment'] });
    expect(result.paymentMethod).toBeNull();
    expect(result.issues).toContain('Choisissez un mode de règlement.');
  });

  it.each(['cash', 'cheque'] as const)(
    '%s payment neither requires nor selects an order',
    async (paymentMethod) => {
      const result = await setup().run({
        actions: ['record_payment'],
        paymentMethod,
      });
      expect(result.selectedActions).toEqual(['record_payment']);
      expect(result.issues).toEqual([]);
    },
  );

  it.each(['sale', 'ar_payment'] as XOperation[])(
    '%s permits transfer payment without an unavailable outgoing order',
    async (operation) => {
      const result = await setup({ operation }).run({
        actions: ['record_payment'],
        paymentMethod: 'transfer',
      });
      expect(result.issues).toEqual([]);
      expect(result.actions.map((a) => a.id)).not.toContain('transfer_order');
    },
  );

  it.each([
    ['receive_purchase', 'post_accounting'],
    ['record_payment', 'post_accounting'],
    ['receive_purchase', 'export_pdf', 'print_preview'],
    ['record_payment', 'withholding_attestation', 'export_excel'],
  ] as XAction[][])(
    'accepts a complete graph %j without adding other actions',
    async (...actions) => {
      const result = await setup().run({ actions, paymentMethod: 'cash' });
      expect(new Set(result.selectedActions)).toEqual(new Set(actions));
      expect(result.issues).toEqual([]);
    },
  );
});

const gates: [XOperation, XAction, PermissionKey, string][] = [
  ['purchase', 'receive_purchase', P.procurementReceiptPost, 'procurement'],
  ['sale', 'record_sale', P.salesWrite, 'sales'],
  ['sale', 'record_sale', P.salesConfirm, 'sales'],
  ['purchase', 'record_payment', P.financeArWrite, 'finance'],
  ['purchase', 'record_payment', P.financeAllocate, 'finance'],
  ['purchase', 'post_accounting', P.accountingWrite, 'accounting'],
  ['purchase', 'post_accounting', P.accountingPost, 'accounting'],
  ['purchase', 'transfer_order', P.financeArWrite, 'finance'],
  ['purchase', 'withholding_attestation', P.taxRead, 'tax'],
];

describe('preview permissions and modules', () => {
  it.each(gates)(
    '%s %s requires %s in %s, scoped to the caller',
    async (operation, action, permission, module) => {
      const h = setup({ operation, denied: [permission] });
      const result = await h.run({
        actions: [action],
        paymentMethod: 'transfer',
      });
      expect(result.selectedActions).toEqual([action]);
      expect(result.actions.find((a) => a.id === action)).toMatchObject({
        available: false,
        unavailableReason: expect.any(String),
      });
      expect(
        result.issues.some((issue) =>
          issue.includes('droits ou module indisponibles'),
        ),
      ).toBe(true);
      expect(h.permissions.evaluate).toHaveBeenCalledWith(
        context.userId,
        permission,
        {
          companyId: context.companyId,
          siteId: context.siteId,
        },
      );
      expect(h.modules.isEnabled).toHaveBeenCalledWith(
        context.companyId,
        module,
      );
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it.each(gates)(
    '%s %s is blocked despite %s permission when module %s is disabled',
    async (operation, action, _permission, module) => {
      const result = await setup({ operation, disabled: [module] }).run({
        actions: [action],
        paymentMethod: 'cash',
      });
      expect(result.selectedActions).toEqual([action]);
      expect(result.actions.find((a) => a.id === action)?.available).toBe(
        false,
      );
      expect(
        result.issues.some((issue) =>
          issue.includes('droits ou module indisponibles'),
        ),
      ).toBe(true);
    },
  );

  it.each([P.hrWageRead, P.hrEmployeeWrite])(
    'salary blocks every action without %s',
    async (permission) => {
      const h = setup({ operation: 'salary_payment', denied: [permission] });
      const result = await h.run({
        actions: ['record_payment', 'transfer_order'],
        paymentMethod: 'transfer',
      });
      expect(result.selectedActions).toEqual([
        'record_payment',
        'transfer_order',
      ]);
      expect(result.actions.every((a) => !a.available)).toBe(true);
      expect(result.issues).toHaveLength(2);
      expect(h.permissions.evaluate).toHaveBeenCalledWith(
        context.userId,
        P.hrWageRead,
        { companyId: context.companyId, siteId: context.siteId },
      );
      expect(h.permissions.evaluate).toHaveBeenCalledWith(
        context.userId,
        P.hrEmployeeWrite,
        { companyId: context.companyId, siteId: context.siteId },
      );
    },
  );

  it('salary blocks all actions when HR is disabled', async () => {
    const result = await setup({
      operation: 'salary_payment',
      disabled: ['hr'],
    }).run({ actions: ['record_payment'], paymentMethod: 'cash' });
    expect(result.selectedActions).toEqual(['record_payment']);
    expect(result.actions.every((a) => !a.available)).toBe(true);
    expect(result.issues).not.toEqual([]);
  });

  it('available actions retain their real graph and have no denial reason', async () => {
    const result = await setup().run();
    expect(result.actions).toEqual(
      actionsFor('purchase').map((action) => ({
        ...action,
        available: true,
        unavailableReason: null,
      })),
    );
  });
});

function saveSetup(options: Parameters<typeof setup>[0] = {}) {
  const h = setup(options);
  const tx = h.guard({
    setDef: h.guard({ upsert: jest.fn().mockResolvedValue({}) }),
    setValue: h.guard({
      create: jest.fn().mockResolvedValue({ version: 1 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ version: 8 }),
    }),
  });
  h.db.$transaction.mockImplementation(
    async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
  );
  const save = (patch: Partial<IntentActionProfileDto> = {}, scope = context) =>
    h.service.saveProfile(scope, {
      operation: 'purchase',
      actions: ['receive_purchase'],
      version: 7,
      ...patch,
    });
  return { ...h, tx, save };
}

describe('personal action profiles', () => {
  it.each([
    ['purchase', context],
    ['purchase', { ...context, userId: 'other-user' }],
    ['purchase', { ...context, companyId: 'other-company' }],
    ['sale', context],
    ['purchase', { ...context, siteId: 'other-site' }],
  ] as [XOperation, typeof context][])(
    'reads %s using only the current user/company/operation scope %j',
    async (operation, scope) => {
      const h = setup({ operation });
      await h.run({}, scope);
      expect(h.db.setValue.findUnique).toHaveBeenCalledWith({
        where: { defKey_scopeKey: identity(operation, scope) },
      });
      expect(h.db.setValue.findUnique).toHaveBeenCalledTimes(1);
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it('updates only setDef/setValue using a serializable version-checked write', async () => {
    const h = saveSetup();
    const result = await h.save({
      actions: ['export_pdf', 'receive_purchase'],
    });
    expect(h.db.$transaction).toHaveBeenCalledTimes(1);
    expect(h.db.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
    expect(h.tx.setDef.upsert).toHaveBeenCalledWith({
      where: { key: 'thunder.x.actions.purchase' },
      update: {},
      create: {
        key: 'thunder.x.actions.purchase',
        valueType: 'json',
        defaultJson: { actions: [] },
        isPrefOnly: true,
        description: expect.any(String),
      },
    });
    expect(h.tx.setValue.updateMany).toHaveBeenCalledTimes(1);
    expect(h.tx.setValue.updateMany).toHaveBeenCalledWith({
      where: {
        ...identity('purchase'),
        companyId: context.companyId,
        version: 7,
      },
      data: {
        valueJson: { actions: ['receive_purchase', 'export_pdf'] },
        version: { increment: 1 },
        deletedAt: null,
      },
    });
    expect(h.tx.setValue.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { defKey_scopeKey: identity('purchase') },
    });
    expect(result).toEqual({
      operation: 'purchase',
      actions: ['receive_purchase', 'export_pdf'],
      version: 8,
    });
    expect(h.tx.setValue.create).not.toHaveBeenCalled();
    expect(h.db.setValue.findUnique).not.toHaveBeenCalled();
    expect(h.prepare.prepare).not.toHaveBeenCalled();
    expect(h.permissions.evaluate).not.toHaveBeenCalled();
    expect(h.modules.isEnabled).not.toHaveBeenCalled();
    expect(h.mutation).not.toHaveBeenCalled();
  });

  it.each([{ actions: ['receive_purchase'] }, { actions: [] }] as {
    actions: XAction[];
  }[])(
    'creates initial version 1 with actions $actions',
    async ({ actions }) => {
      const h = saveSetup();
      expect(await h.save({ version: 0, actions })).toEqual({
        operation: 'purchase',
        actions,
        version: 1,
      });
      expect(h.tx.setValue.create).toHaveBeenCalledWith({
        data: {
          ...identity('purchase'),
          level: SetLevel.USER,
          companyId: context.companyId,
          valueJson: { actions },
          version: 1,
        },
      });
      expect(h.tx.setValue.updateMany).not.toHaveBeenCalled();
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it('persists explicit empty actions instead of restoring defaults', async () => {
    const h = saveSetup();
    const result = await h.save({ actions: [] });
    expect(result).toEqual({ operation: 'purchase', actions: [], version: 8 });
    expect(h.tx.setValue.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          valueJson: { actions: [] },
          version: { increment: 1 },
          deletedAt: null,
        },
      }),
    );
    h.db.setValue.findUnique.mockResolvedValue({
      version: result.version,
      valueJson: { actions: result.actions },
    });
    expect((await h.run()).selectedActions).toEqual([]);
  });

  it('saves denied choices and subsequently shows them blocked, never filtered out', async () => {
    const h = saveSetup({ denied: [P.procurementReceiptPost] });
    const saved = await h.save();
    expect(saved.actions).toEqual(['receive_purchase']);
    expect(h.permissions.evaluate).not.toHaveBeenCalled();
    h.db.setValue.findUnique.mockResolvedValue({
      version: saved.version,
      valueJson: { actions: saved.actions },
    });
    const preview = await h.run();
    expect(preview.selectedActions).toEqual(['receive_purchase']);
    expect(
      preview.actions.find((a) => a.id === 'receive_purchase')?.available,
    ).toBe(false);
    expect(preview.issues).toEqual([
      expect.stringMatching(/droits ou module indisponibles/),
    ]);
  });

  it('stale CAS returns 409 without overwriting or re-reading the winning profile', async () => {
    const h = saveSetup();
    h.tx.setValue.updateMany.mockResolvedValue({ count: 0 });
    await expect(h.save()).rejects.toMatchObject({ status: 409 });
    expect(h.tx.setValue.updateMany).toHaveBeenCalledTimes(1);
    expect(h.tx.setValue.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          ...identity('purchase'),
          companyId: context.companyId,
          version: 7,
        },
      }),
    );
    expect(h.tx.setValue.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(h.tx.setValue.create).not.toHaveBeenCalled();
    expect(h.db.$transaction).toHaveBeenCalledTimes(1);
    expect(h.mutation).not.toHaveBeenCalled();
  });

  it.each(['P2002', 'P2034'])(
    'maps %s to 409 without blindly retrying the transaction',
    async (code) => {
      const h = saveSetup();
      const error = new Prisma.PrismaClientKnownRequestError(
        'Concurrent profile write',
        { code, clientVersion: '6.16.1' },
      );
      const version = code === 'P2002' ? 0 : 7;
      if (code === 'P2002') h.tx.setValue.create.mockRejectedValue(error);
      else h.tx.setValue.updateMany.mockRejectedValue(error);
      await expect(h.save({ version })).rejects.toMatchObject({ status: 409 });
      expect(h.db.$transaction).toHaveBeenCalledTimes(1);
      expect(h.tx.setDef.upsert).toHaveBeenCalledTimes(1);
      expect(h.tx.setValue.create).toHaveBeenCalledTimes(version === 0 ? 1 : 0);
      expect(h.tx.setValue.updateMany).toHaveBeenCalledTimes(
        version === 0 ? 0 : 1,
      );
      expect(h.tx.setValue.findUniqueOrThrow).not.toHaveBeenCalled();
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it('also maps a serialization failure raised at commit without retrying', async () => {
    const h = saveSetup();
    h.db.$transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Commit conflict', {
        code: 'P2034',
        clientVersion: '6.16.1',
      }),
    );
    await expect(h.save()).rejects.toMatchObject({ status: 409 });
    expect(h.db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('does not disguise unrelated storage failures as a conflict', async () => {
    const h = saveSetup();
    const error = new Prisma.PrismaClientKnownRequestError(
      'Unavailable storage',
      { code: 'P2024', clientVersion: '6.16.1' },
    );
    h.tx.setDef.upsert.mockRejectedValue(error);
    await expect(h.save()).rejects.toBe(error);
    expect(h.db.$transaction).toHaveBeenCalledTimes(1);
    expect(h.tx.setValue.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['purchase', ['record_sale']],
    ['journal', ['receive_purchase']],
    ['sale', ['transfer_order']],
    ['purchase', ['record_payment', 'record_payment']],
  ] as [XOperation, XAction[]][])(
    'rejects incompatible %s profile actions before opening a transaction',
    async (operation, actions) => {
      const h = saveSetup();
      await expect(h.save({ operation, actions })).rejects.toMatchObject({
        status: 400,
      });
      expect(h.db.$transaction).not.toHaveBeenCalled();
      expect(h.tx.setDef.upsert).not.toHaveBeenCalled();
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['purchase', { ...context, userId: 'other-user' }],
    ['purchase', { ...context, companyId: 'other-company' }],
    ['sale', context],
    ['purchase', { ...context, siteId: 'other-site' }],
  ] as [XOperation, typeof context][])(
    'scopes both create and CAS for %s to %j',
    async (operation, scope) => {
      const h = saveSetup();
      await h.save({ operation, actions: [], version: 0 }, scope);
      expect(h.tx.setValue.create).toHaveBeenCalledWith({
        data: {
          ...identity(operation, scope),
          companyId: scope.companyId,
          level: SetLevel.USER,
          valueJson: { actions: [] },
          version: 1,
        },
      });
      await h.save({ operation, actions: [], version: 7 }, scope);
      expect(h.tx.setValue.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            ...identity(operation, scope),
            companyId: scope.companyId,
            version: 7,
          },
        }),
      );
    },
  );

  it('uses defaults for a deleted profile but retains its CAS version', async () => {
    const h = setup();
    h.db.setValue.findUnique.mockResolvedValue({
      version: 5,
      deletedAt: new Date(),
      valueJson: { actions: ['record_payment'] },
    });
    const result = await h.run();
    expect(result.selectedActions).toEqual(['receive_purchase']);
    expect(result.profileVersion).toBe(5);
    expect(h.mutation).not.toHaveBeenCalled();
  });

  it.each([
    null,
    {},
    { actions: null },
    { actions: 'record_payment' },
    { actions: [1] },
  ])(
    'rejects malformed stored data %j without repairing it during preview',
    async (valueJson) => {
      const h = setup();
      h.db.setValue.findUnique.mockResolvedValue({ version: 5, valueJson });
      await expect(h.run()).rejects.toMatchObject({ status: 409 });
      expect(h.permissions.evaluate).not.toHaveBeenCalled();
      expect(h.mutation).not.toHaveBeenCalled();
    },
  );
});

const previewDto = (patch: Record<string, unknown> = {}) =>
  Object.assign(new IntentActionsPreviewDto(), {
    raw: RAW,
    suggestionId: suggestion().id,
    ...patch,
  });
const profileDto = (patch: Record<string, unknown> = {}) =>
  Object.assign(new IntentActionProfileDto(), {
    operation: 'purchase',
    actions: ['receive_purchase'],
    version: 0,
    ...patch,
  });

describe('real action DTO validation', () => {
  it('accepts omitted optional preview fields and an explicit empty selection', async () => {
    expect(await validate(previewDto())).toEqual([]);
    expect(await validate(previewDto({ actions: [] }))).toEqual([]);
  });

  it.each(X_OPERATIONS)(
    'accepts operation %s and the valid version boundaries',
    async (operation) => {
      for (const version of [0, 1, 2147483646]) {
        expect(
          await validate(profileDto({ operation, actions: [], version })),
        ).toEqual([]);
      }
    },
  );

  it.each(X_ACTIONS)(
    'accepts action enum member %s at the DTO boundary',
    async (action) => {
      expect(await validate(previewDto({ actions: [action] }))).toEqual([]);
      expect(await validate(profileDto({ actions: [action] }))).toEqual([]);
    },
  );

  it.each(['transfer', 'cheque', 'cash'])(
    'accepts payment method %s and a real leap date',
    async (paymentMethod) => {
      expect(
        await validate(
          previewDto({
            paymentMethod,
            at: '2024-02-29',
            entityId: ENTITY,
            entityKind: 'supplier',
          }),
        ),
      ).toEqual([]);
    },
  );

  it.each([
    'raw',
    'suggestionId',
    'actions',
    'paymentMethod',
    'entityId',
    'entityKind',
    'at',
  ])(
    'rejects null preview %s instead of treating it as omitted',
    async (field) => {
      const errors = await validate(previewDto({ [field]: null }));
      expect(errors.map((error) => error.property)).toContain(field);
    },
  );

  it.each([
    ['raw', undefined],
    ['raw', 123],
    ['raw', 'x'.repeat(513)],
    ['suggestionId', undefined],
    ['suggestionId', 123],
    ['suggestionId', 'x'.repeat(201)],
    ['entityId', 'not-a-uuid'],
    ['entityKind', 'account'],
    ['paymentMethod', 'wire'],
    ['paymentMethod', ''],
    ['paymentMethod', 1],
  ])('rejects invalid preview %s: %j', async (field, value) => {
    const errors = await validate(previewDto({ [field as string]: value }));
    expect(errors.map((error) => error.property)).toContain(field);
  });

  it.each([
    '2026-02-29',
    '2026-04-31',
    '2026-13-01',
    '2026-00-01',
    '2026-10-00',
    '2026-10-32',
    '0000-01-01',
    '2026-1-01',
    '22/10/2026',
    '2026-10-22T00:00:00Z',
    '',
    42,
    new Date(DATE),
  ])('rejects invalid preview date %j', async (at) => {
    expect(
      (await validate(previewDto({ at }))).map((error) => error.property),
    ).toContain('at');
  });

  it.each(['operation', 'actions', 'version'])(
    'rejects null or missing profile %s',
    async (field) => {
      for (const value of [null, undefined]) {
        expect(
          (await validate(profileDto({ [field]: value }))).map(
            (error) => error.property,
          ),
        ).toContain(field);
      }
    },
  );

  it.each([-1, 0.5, '0', '1', 2147483647, NaN, Infinity, true])(
    'rejects invalid version %j',
    async (version) => {
      expect(
        (await validate(profileDto({ version }))).map(
          (error) => error.property,
        ),
      ).toContain('version');
    },
  );

  it.each(
    ['open_entity', 'record_payment', 'PURCHASE', '', 1, []].map(
      (operation) => ({ operation }),
    ),
  )('rejects invalid operation $operation', async ({ operation }) => {
    expect(
      (await validate(profileDto({ operation }))).map(
        (error) => error.property,
      ),
    ).toContain('operation');
  });

  describe.each([
    ['preview', previewDto],
    ['profile', profileDto],
  ] as const)('%s action array', (_name, dto) => {
    it.each([
      { actions: null },
      { actions: 'record_payment' },
      { actions: {} },
      { actions: [null] },
      { actions: [1] },
      { actions: [['record_payment']] },
      { actions: ['open_entity'] },
      { actions: ['unknown'] },
      { actions: [''] },
    ])('rejects invalid action values %j', async ({ actions }) => {
      expect(
        (await validate(dto({ actions }))).map((error) => error.property),
      ).toContain('actions');
    });

    it('rejects duplicate actions with ArrayUnique', async () => {
      const errors = await validate(
        dto({ actions: ['record_payment', 'record_payment'] }),
      );
      expect(
        errors.find((error) => error.property === 'actions')?.constraints,
      ).toHaveProperty('arrayUnique');
    });

    it('enforces ArrayMaxSize even when every member is a known action', async () => {
      const errors = await validate(
        dto({ actions: [...X_ACTIONS, X_ACTIONS[0]] }),
      );
      expect(
        errors.find((error) => error.property === 'actions')?.constraints,
      ).toHaveProperty('arrayMaxSize');
    });

    it('accepts exactly the maximum number of distinct action enum members', async () => {
      expect(await validate(dto({ actions: [...X_ACTIONS] }))).toEqual([]);
    });
  });
});

describe('settings panel profile listing', () => {
  it('lists every operation with its action graph and stored choices without any write', async () => {
    const h = setup();
    h.db.setValue.findUnique.mockImplementation(
      ({
        where,
      }: {
        where: { defKey_scopeKey: { defKey: string } };
      }) =>
        Promise.resolve(
          where.defKey_scopeKey.defKey === 'thunder.x.actions.purchase'
            ? {
                version: 3,
                deletedAt: null,
                valueJson: { actions: ['post_accounting'] },
              }
            : null,
        ),
    );
    const result = await h.service.listProfiles(context);
    expect(result.profiles.map((profile) => profile.operation)).toEqual([
      ...X_OPERATIONS,
    ]);
    const purchase = result.profiles.find(
      (profile) => profile.operation === 'purchase',
    )!;
    expect(purchase.version).toBe(3);
    expect(purchase.selectedActions).toEqual(['post_accounting']);
    expect(purchase.actions).toEqual(actionsFor('purchase'));
    const sale = result.profiles.find((profile) => profile.operation === 'sale')!;
    expect(sale.version).toBe(0);
    expect(sale.selectedActions).toEqual([]);
    expect(sale.actions).toEqual(actionsFor('sale'));
    expect(h.db.setValue.findUnique).toHaveBeenCalledTimes(X_OPERATIONS.length);
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.mutation).not.toHaveBeenCalled();
  });

  it('fails closed on a corrupted stored profile', async () => {
    const h = setup();
    h.db.setValue.findUnique.mockResolvedValue({
      version: 2,
      deletedAt: null,
      valueJson: { actions: 'not-a-list' },
    });
    await expect(h.service.listProfiles(context)).rejects.toMatchObject({
      status: 409,
    });
    expect(h.mutation).not.toHaveBeenCalled();
  });
});
