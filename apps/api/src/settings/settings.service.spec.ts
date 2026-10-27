import { SetLevel } from '@prisma/client';
import { AUDIT_ACTIONS } from '../audit/audit.constants';
import {
  INVOICE_PRINT_DEFAULTS,
  INVOICE_PRINT_SETTING_KEYS,
  type InvoicePrintTexts,
} from '../finance/invoice-print-settings.constants';
import { isCompanyOnlySettingKey } from './settings.constants';
import { SettingsException } from './settings.exception';
import { SettingsService } from './settings.service';

// Unit tests inject Prisma; do not import its runtime .env loader or connect.
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

describe('SettingsService hierarchy', () => {
  let prisma: {
    setDef: { findMany: jest.Mock; findUnique: jest.Mock; upsert: jest.Mock };
    setValue: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    setExpertise: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    orgUserAssignment: { findFirst: jest.Mock };
    taxCode: { findMany: jest.Mock };
    taxRate: { findMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditService: { append: jest.Mock };
  let inviteSettings: { resolve: jest.Mock };
  let mail: { isConfigured: jest.Mock; send: jest.Mock };
  let service: SettingsService;

  beforeEach(() => {
    prisma = {
      setDef: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        upsert: jest.fn().mockResolvedValue({
          key: 'ops.unlock_code',
          valueType: 'string',
          defaultJson: '3141',
          description: 'ops unlock',
          isPrefOnly: true,
        }),
      },
      setValue: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      setExpertise: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
      },
      orgUserAssignment: { findFirst: jest.fn() },
      taxCode: { findMany: jest.fn().mockResolvedValue([]) },
      taxRate: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        Promise.resolve(callback(prisma)),
      ),
    };

    auditService = { append: jest.fn().mockResolvedValue({ id: 'a1' }) };
    const outboxService = {
      enqueue: jest.fn().mockResolvedValue({ id: 'o1' }),
    };
    inviteSettings = { resolve: jest.fn() };
    mail = { isConfigured: jest.fn(), send: jest.fn() };
    const opsVisibility = {
      ensureDefinitions: jest.fn().mockResolvedValue(undefined),
      resolve: jest.fn(),
    };

    service = new SettingsService(
      prisma as never,
      auditService as never,
      outboxService as never,
      inviteSettings as never,
      mail as never,
      opsVisibility as never,
    );
  });

  it('resolves USER over ROLE over COMPANY over SYSTEM', async () => {
    prisma.setDef.findMany.mockResolvedValue([
      {
        key: 'ui.theme',
        valueType: 'enum',
        defaultJson: 'system',
        description: 'theme',
        isPrefOnly: true,
      },
      {
        key: 'ui.density',
        valueType: 'enum',
        defaultJson: 'comfortable',
        description: 'density',
        isPrefOnly: true,
      },
      {
        key: 'ui.locale',
        valueType: 'enum',
        defaultJson: 'fr-TN',
        description: 'locale',
        isPrefOnly: true,
      },
    ]);

    prisma.setValue.findMany.mockResolvedValue([
      {
        defKey: 'ui.theme',
        scopeKey: 'company:company-demo',
        valueJson: 'dark',
        level: SetLevel.COMPANY,
      },
      {
        defKey: 'ui.theme',
        scopeKey: 'user:company-demo:user-demo',
        valueJson: 'light',
        level: SetLevel.USER,
      },
      {
        defKey: 'ui.density',
        scopeKey: 'role:company-demo:operator',
        valueJson: 'compact',
        level: SetLevel.ROLE,
      },
    ]);

    const result = await service.getEffective({
      userId: 'user-demo',
      companyId: 'company-demo',
      roleCode: 'operator',
    });

    const theme = result.settings.find((row) => row.key === 'ui.theme');
    const density = result.settings.find((row) => row.key === 'ui.density');
    const locale = result.settings.find((row) => row.key === 'ui.locale');

    expect(theme).toMatchObject({ value: 'light', source: SetLevel.USER });
    expect(density).toMatchObject({ value: 'compact', source: SetLevel.ROLE });
    expect(locale).toMatchObject({ value: 'fr-TN', source: SetLevel.SYSTEM });
  });

  it('resolves SITE between COMPANY and ROLE (D302)', async () => {
    prisma.setDef.findMany.mockResolvedValue([
      {
        key: 'ui.theme',
        valueType: 'enum',
        defaultJson: 'system',
        description: 'theme',
        isPrefOnly: true,
      },
    ]);
    prisma.setValue.findMany.mockResolvedValue([
      {
        defKey: 'ui.theme',
        scopeKey: 'company:company-demo',
        valueJson: 'dark',
        level: SetLevel.COMPANY,
      },
      {
        defKey: 'ui.theme',
        scopeKey: 'site:company-demo:site-1',
        valueJson: 'light',
        level: SetLevel.SITE,
      },
    ]);

    const withSite = await service.getEffective({
      userId: 'user-demo',
      companyId: 'company-demo',
      siteId: 'site-1',
    });
    expect(withSite.settings[0]).toMatchObject({
      value: 'light',
      source: SetLevel.SITE,
    });

    const withoutSite = await service.getEffective({
      userId: 'user-demo',
      companyId: 'company-demo',
    });
    expect(withoutSite.settings[0]).toMatchObject({
      value: 'dark',
      source: SetLevel.COMPANY,
    });
  });

  it('rejects SITE write without tenancy siteId', async () => {
    await expect(
      service.upsertValue({
        context: {
          userId: 'user-demo',
          companyId: 'company-demo',
        },
        key: 'ui.theme',
        value: 'dark',
        level: 'SITE',
        actorUserId: 'user-demo',
      }),
    ).rejects.toMatchObject({ code: 'SET.SITE_REQUIRED' });
  });

  it('resolves DOCUMENT between SITE and ROLE (D303)', async () => {
    prisma.setDef.findMany.mockResolvedValue([
      {
        key: 'ui.theme',
        valueType: 'enum',
        defaultJson: 'system',
        description: 'theme',
        isPrefOnly: true,
      },
    ]);
    prisma.setValue.findMany.mockResolvedValue([
      {
        defKey: 'ui.theme',
        scopeKey: 'company:company-demo',
        valueJson: 'dark',
        level: SetLevel.COMPANY,
      },
      {
        defKey: 'ui.theme',
        scopeKey: 'document:company-demo:sales.invoice',
        valueJson: 'light',
        level: SetLevel.DOCUMENT,
      },
    ]);

    const withDoc = await service.getEffective({
      userId: 'user-demo',
      companyId: 'company-demo',
      documentType: 'sales.invoice',
    });
    expect(withDoc.settings[0]).toMatchObject({
      value: 'light',
      source: SetLevel.DOCUMENT,
    });

    const withoutDoc = await service.getEffective({
      userId: 'user-demo',
      companyId: 'company-demo',
    });
    expect(withoutDoc.settings[0]).toMatchObject({
      value: 'dark',
      source: SetLevel.COMPANY,
    });
  });

  it('rejects DOCUMENT write without documentType', async () => {
    await expect(
      service.upsertValue({
        context: {
          userId: 'user-demo',
          companyId: 'company-demo',
        },
        key: 'ui.theme',
        value: 'dark',
        level: 'DOCUMENT',
        actorUserId: 'user-demo',
      }),
    ).rejects.toMatchObject({ code: 'SET.DOCUMENT_TYPE_REQUIRED' });
  });

  it('rejects permission keys as settings values', async () => {
    await expect(
      service.upsertValue({
        context: {
          userId: 'user-demo',
          companyId: 'company-demo',
        },
        key: 'identity.user.manage',
        value: 'allowed',
        level: 'USER',
        actorUserId: 'user-demo',
      }),
    ).rejects.toMatchObject({ code: 'SET.INVALID' });
  });

  it('lists expertise slots without inventing FODEC/CNSS rates', async () => {
    const catalog = await service.listExpertise('company-demo');
    expect(catalog.items.length).toBeGreaterThanOrEqual(6);
    const fodec = catalog.items.find((i) => i.key === 'tax.fodec');
    const cnss = catalog.items.find((i) => i.key === 'hr.cnss.employee');
    const vat = catalog.items.find((i) => i.key === 'tax.vat');
    const ras = catalog.items.find((i) => i.key === 'tax.ras');
    const tej = catalog.items.find((i) => i.key === 'tax.tej');
    expect(fodec?.status).toBe('PENDING_EXPERT');
    expect(fodec?.valueSummary).toBeNull();
    expect(fodec?.isStub).toBe(false);
    expect(cnss?.status).toBe('PENDING_EXPERT');
    expect(vat?.status).toBe('PENDING_EXPERT');
    expect(ras?.status).toBe('PENDING_EXPERT');
    expect(ras?.valueSummary).toBeNull();
    expect(tej?.status).toBe('PENDING_EXPERT');
    expect(tej?.valueSummary).toBeNull();
    expect(catalog.pendingExpertCount).toBeGreaterThan(0);
    expect(catalog.stubUntilExpertCount).toBe(0);
  });

  it('flags STUB_UNTIL_EXPERT rows as isStub (not Validé expert)', async () => {
    prisma.setExpertise.findMany.mockResolvedValue([
      {
        id: 'e-stub',
        companyId: 'company-demo',
        slotKey: 'tax.fodec',
        valueLabel: '1 %',
        rateBps: 100,
        amountMilli: null,
        lawRef: 'STUB_UNTIL_EXPERT — remplacer par le comptable',
        expertValidatedAt: new Date('2026-09-15T00:00:00.000Z'),
        notes: 'STUB_UNTIL_EXPERT — valeurs opérationnelles temporaires (D272)',
        version: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      },
    ]);
    const catalog = await service.listExpertise('company-demo');
    const fodec = catalog.items.find((i) => i.key === 'tax.fodec');
    expect(fodec?.status).toBe('VALIDATED');
    expect(fodec?.isStub).toBe(true);
    expect(catalog.stubUntilExpertCount).toBe(1);
  });

  it('marks TVA VALIDATED when Tax Engine rates exist', async () => {
    prisma.taxCode.findMany.mockResolvedValue([
      { id: 'c1', code: 'TVA19' },
      { id: 'c2', code: 'TVA7' },
    ]);
    prisma.taxRate.findMany.mockResolvedValue([
      {
        taxCodeId: 'c1',
        rateBps: 1900,
        lawRef: 'Code TVA art.7',
        expertValidatedAt: new Date('2026-09-08T00:00:00.000Z'),
      },
      {
        taxCodeId: 'c2',
        rateBps: 700,
        lawRef: 'LF2018 art.43',
        expertValidatedAt: new Date('2026-09-08T00:00:00.000Z'),
      },
    ]);

    const catalog = await service.listExpertise('company-demo');
    const vat = catalog.items.find((i) => i.key === 'tax.vat');
    expect(vat?.status).toBe('VALIDATED');
    expect(vat?.valueSummary).toContain('TVA19');
    expect(vat?.manageHref).toBe('/tax');
    const fodec = catalog.items.find((i) => i.key === 'tax.fodec');
    expect(fodec?.status).toBe('PENDING_EXPERT');
  });

  it('upserts FODEC expertise when expert provides lawRef + value', async () => {
    const saved = {
      id: 'e1',
      companyId: 'company-demo',
      slotKey: 'tax.fodec',
      valueLabel: '1 %',
      rateBps: 100,
      amountMilli: null,
      lawRef: 'Expert note 2026',
      expertValidatedAt: new Date('2026-09-08T00:00:00.000Z'),
      notes: null,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };
    prisma.setExpertise.create.mockResolvedValue(saved);
    prisma.setExpertise.findMany.mockResolvedValue([saved]);

    const item = await service.upsertExpertise(
      'company-demo',
      'tax.fodec',
      {
        valueLabel: '1 %',
        lawRef: 'Expert note 2026',
        expertValidatedAt: '2026-09-08T00:00:00.000Z',
        rateBps: 100,
      },
      'user-demo',
    );

    expect(item.status).toBe('VALIDATED');
    expect(item.valueSummary).toBe('1 %');
    expect(item.lawRef).toBe('Expert note 2026');
    expect(item.rateBps).toBe(100);
    expect(item.isStub).toBe(false);
  });

  it('rejects upsert that keeps STUB_UNTIL_EXPERT marker', async () => {
    await expect(
      service.upsertExpertise(
        'company-demo',
        'tax.fodec',
        {
          valueLabel: '1 %',
          lawRef: 'STUB_UNTIL_EXPERT — keep',
          expertValidatedAt: '2026-09-08T00:00:00.000Z',
          rateBps: 100,
        },
        'user-demo',
      ),
    ).rejects.toMatchObject({ code: 'SET.EXPERTISE_STUB_MARKER' });
  });

  it('audits stub_replaced when replacing a STUB_UNTIL_EXPERT row', async () => {
    const existing = {
      id: 'e-stub',
      companyId: 'company-demo',
      slotKey: 'tax.fodec',
      valueLabel: '1 %',
      rateBps: 100,
      amountMilli: null,
      lawRef: 'STUB_UNTIL_EXPERT — remplacer',
      expertValidatedAt: new Date('2026-09-15T00:00:00.000Z'),
      notes: 'STUB_UNTIL_EXPERT',
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };
    const saved = {
      ...existing,
      lawRef: 'LF 2026 art.12',
      notes: null,
      version: 1,
      expertValidatedAt: new Date('2026-09-16T00:00:00.000Z'),
    };
    prisma.setExpertise.findUnique.mockResolvedValue(existing);
    prisma.setExpertise.update.mockResolvedValue(saved);
    prisma.setExpertise.findMany.mockResolvedValue([saved]);

    const item = await service.upsertExpertise(
      'company-demo',
      'tax.fodec',
      {
        valueLabel: '1 %',
        lawRef: 'LF 2026 art.12',
        expertValidatedAt: '2026-09-16T00:00:00.000Z',
        rateBps: 100,
      },
      'user-demo',
    );

    expect(item.isStub).toBe(false);
    expect(auditService.append).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: AUDIT_ACTIONS.settingsExpertiseStubReplaced,
      }),
    );
  });

  it('rejects writing TVA via preferences (Tax Engine only)', async () => {
    await expect(
      service.upsertExpertise(
        'company-demo',
        'tax.vat',
        {
          valueLabel: '19%',
          lawRef: 'x',
          expertValidatedAt: '2026-09-08T00:00:00.000Z',
        },
        'user-demo',
      ),
    ).rejects.toMatchObject({ code: 'SET.EXPERTISE_READONLY' });
  });

  describe('Envois value types (D146/D147)', () => {
    function mockWritableDef(key: string, valueType: string) {
      prisma.setDef.findUnique.mockResolvedValue({
        key,
        valueType,
        defaultJson:
          valueType === 'boolean' ? false : valueType === 'number' ? 0 : '',
        description: key,
        isPrefOnly: true,
      });
      prisma.setValue.findUnique.mockResolvedValue(null);
      prisma.setValue.create.mockResolvedValue({
        id: 'sv-1',
        defKey: key,
        scopeKey: 'company:company-demo',
        valueJson: null,
      });
      prisma.setDef.findMany.mockResolvedValue([
        {
          key,
          valueType,
          defaultJson:
            valueType === 'boolean' ? false : valueType === 'number' ? 0 : '',
          description: key,
          isPrefOnly: true,
        },
      ]);
      prisma.setValue.findMany.mockResolvedValue([]);
    }

    it('accepts number for identity.invite.ttl_days', async () => {
      mockWritableDef('identity.invite.ttl_days', 'number');
      prisma.setValue.findMany.mockResolvedValue([
        {
          defKey: 'identity.invite.ttl_days',
          scopeKey: 'company:company-demo',
          valueJson: 10,
          level: SetLevel.COMPANY,
        },
      ]);
      const row = await service.upsertValue({
        context: { userId: 'admin-1', companyId: 'company-demo' },
        key: 'identity.invite.ttl_days',
        value: 10,
        level: 'COMPANY',
        actorUserId: 'admin-1',
      });
      expect(row.value).toBe(10);
      expect(prisma.setValue.create).toHaveBeenCalled();
    });

    it('accepts boolean for identity.invite.auto_send', async () => {
      mockWritableDef('identity.invite.auto_send', 'boolean');
      prisma.setValue.findMany.mockResolvedValue([
        {
          defKey: 'identity.invite.auto_send',
          scopeKey: 'company:company-demo',
          valueJson: true,
          level: SetLevel.COMPANY,
        },
      ]);
      const row = await service.upsertValue({
        context: { userId: 'admin-1', companyId: 'company-demo' },
        key: 'identity.invite.auto_send',
        value: true,
        level: 'COMPANY',
        actorUserId: 'admin-1',
      });
      expect(row.value).toBe(true);
    });

    it('accepts empty string for identity.smtp.host', async () => {
      mockWritableDef('identity.smtp.host', 'string');
      prisma.setValue.findMany.mockResolvedValue([
        {
          defKey: 'identity.smtp.host',
          scopeKey: 'company:company-demo',
          valueJson: '',
          level: SetLevel.COMPANY,
        },
      ]);
      const row = await service.upsertValue({
        context: { userId: 'admin-1', companyId: 'company-demo' },
        key: 'identity.smtp.host',
        value: '',
        level: 'COMPANY',
        actorUserId: 'admin-1',
      });
      expect(row.value).toBe('');
    });

    it('rejects non-number for number settings', async () => {
      mockWritableDef('identity.invite.ttl_days', 'number');
      await expect(
        service.upsertValue({
          context: { userId: 'admin-1', companyId: 'company-demo' },
          key: 'identity.invite.ttl_days',
          value: '10',
          level: 'COMPANY',
          actorUserId: 'admin-1',
        }),
      ).rejects.toMatchObject({ code: 'SET.INVALID' });
    });
  });

  describe('SMTP pass write-only (D137/D148)', () => {
    it('redacts identity.smtp.pass in getEffective and sets secretSet', async () => {
      prisma.setDef.findMany.mockResolvedValue([
        {
          key: 'identity.smtp.pass',
          valueType: 'string',
          defaultJson: '',
          description: 'SMTP pass',
          isPrefOnly: true,
        },
      ]);
      prisma.setValue.findMany.mockResolvedValue([
        {
          defKey: 'identity.smtp.pass',
          scopeKey: 'company:company-demo',
          valueJson: 'super-secret',
          level: SetLevel.COMPANY,
        },
      ]);

      const result = await service.getEffective({
        userId: 'admin-1',
        companyId: 'company-demo',
      });
      const row = result.settings.find((s) => s.key === 'identity.smtp.pass');
      expect(row?.value).toBe('');
      expect(row?.secretSet).toBe(true);
      expect(JSON.stringify(result)).not.toContain('super-secret');
    });

    it('empty PUT keeps previous smtp.pass', async () => {
      prisma.setDef.findUnique.mockResolvedValue({
        key: 'identity.smtp.pass',
        valueType: 'string',
        defaultJson: '',
        description: 'SMTP pass',
        isPrefOnly: true,
      });
      prisma.setValue.findUnique.mockResolvedValue({
        id: 'sv-pass',
        defKey: 'identity.smtp.pass',
        scopeKey: 'company:company-demo',
        valueJson: 'kept-secret',
      });
      prisma.setDef.findMany.mockResolvedValue([
        {
          key: 'identity.smtp.pass',
          valueType: 'string',
          defaultJson: '',
          description: 'SMTP pass',
          isPrefOnly: true,
        },
      ]);
      prisma.setValue.findMany.mockResolvedValue([
        {
          defKey: 'identity.smtp.pass',
          scopeKey: 'company:company-demo',
          valueJson: 'kept-secret',
          level: SetLevel.COMPANY,
        },
      ]);

      const row = await service.upsertValue({
        context: { userId: 'admin-1', companyId: 'company-demo' },
        key: 'identity.smtp.pass',
        value: '',
        level: 'COMPANY',
        actorUserId: 'admin-1',
      });
      expect(row.value).toBe('');
      expect(row.secretSet).toBe(true);
      expect(prisma.setValue.create).not.toHaveBeenCalled();
      expect(prisma.setValue.update).not.toHaveBeenCalled();
    });
  });

  describe('invoice print company settings', () => {
    const fields = Object.keys(
      INVOICE_PRINT_SETTING_KEYS,
    ) as (keyof InvoicePrintTexts)[];
    const printKeys = Object.values(INVOICE_PRINT_SETTING_KEYS);
    const companyKeys = [
      ...printKeys,
      'accounting.gl.fodec',
      'accounting.gl.timbre',
    ];
    const context = { userId: 'admin-1', companyId: 'company-a' };
    type Definition = {
      key: string;
      valueType: string;
      defaultJson: unknown;
      description: string | null;
      isPrefOnly: boolean;
    };
    type Value = {
      id: string;
      defKey: string;
      scopeKey: string;
      companyId: string;
      level: SetLevel;
      valueJson: unknown;
      deletedAt: Date | null;
    };
    let definitions: Map<string, Definition>;
    let values: Map<string, Value>;

    beforeEach(() => {
      definitions = new Map();
      values = new Map();
      prisma.setDef.upsert.mockImplementation(
        async ({
          where,
          create,
          update,
        }: {
          where: { key: string };
          create: Definition;
          update: Partial<Definition>;
        }) => {
          const existing = definitions.get(where.key);
          const row = existing ? { ...existing, ...update } : create;
          definitions.set(where.key, row);
          return row;
        },
      );
      prisma.setDef.findMany.mockImplementation(async () => [
        ...definitions.values(),
      ]);
      prisma.setDef.findUnique.mockImplementation(
        async ({ where }: { where: { key: string } }) =>
          definitions.get(where.key) ?? null,
      );
      prisma.setValue.findMany.mockImplementation(
        async ({
          where,
        }: {
          where: { scopeKey: { in: string[] }; deletedAt: null };
        }) =>
          [...values.values()].filter(
            (row) =>
              where.scopeKey.in.includes(row.scopeKey) &&
              row.deletedAt === where.deletedAt,
          ),
      );
      prisma.setValue.findUnique.mockImplementation(
        async ({
          where,
        }: {
          where: { defKey_scopeKey: { defKey: string; scopeKey: string } };
        }) =>
          [...values.values()].find(
            (row) =>
              row.defKey === where.defKey_scopeKey.defKey &&
              row.scopeKey === where.defKey_scopeKey.scopeKey,
          ) ?? null,
      );
      prisma.setValue.create.mockImplementation(
        async ({ data }: { data: Omit<Value, 'id' | 'deletedAt'> }) => {
          expect(definitions.has(data.defKey)).toBe(true);
          const row = { ...data, id: `value-${values.size}`, deletedAt: null };
          values.set(row.id, row);
          return row;
        },
      );
      prisma.setValue.update.mockImplementation(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<Value>;
        }) => {
          const row = { ...values.get(where.id)!, ...data };
          values.set(row.id, row);
          return row;
        },
      );
    });

    function write(key: string, value: unknown, companyId = context.companyId) {
      return service.upsertValue({
        context: { ...context, companyId },
        key,
        value,
        level: 'COMPANY',
        actorUserId: context.userId,
      });
    }

    it('exposes model defaults and ensures definitions only once for concurrent GETs', async () => {
      const [first] = await Promise.all([
        service.getEffective(context),
        service.getEffective(context),
      ]);
      await service.getEffective(context);
      for (const field of fields) {
        const key = INVOICE_PRINT_SETTING_KEYS[field];
        expect(first.settings.find((row) => row.key === key)).toMatchObject({
          value: INVOICE_PRINT_DEFAULTS[field],
          source: SetLevel.SYSTEM,
          valueType: 'string',
        });
        expect(definitions.get(key)).toMatchObject({
          isPrefOnly: true,
          defaultJson: INVOICE_PRINT_DEFAULTS[field],
        });
        expect(
          prisma.setDef.upsert.mock.calls.filter(
            ([input]) => input.where.key === key,
          ),
        ).toHaveLength(1);
        expect(INVOICE_PRINT_DEFAULTS[field].length).toBeLessThanOrEqual(
          field === 'terms' ? 4000 : 500,
        );
      }
      expect(INVOICE_PRINT_DEFAULTS.terms).toContain('10 %');
      expect(INVOICE_PRINT_DEFAULTS.terms).toContain("12 % l'an");
      expect(INVOICE_PRINT_DEFAULTS.terms).toContain('48 heures');
      expect(INVOICE_PRINT_DEFAULTS.terms).toContain('TUNIS');
      expect(INVOICE_PRINT_DEFAULTS.healthNotice).toBe(
        'Tous nos produits sont testés et certifiés dans les règles de la santé',
      );
      expect(INVOICE_PRINT_DEFAULTS.claimsNotice).toBe(
        'Toute réclamation sur marchandise vendue est irrecevable après 48 heures de la livraison.',
      );
      expect(INVOICE_PRINT_DEFAULTS.taxNotice).toBe(
        'Le montant final de la facture inclut toutes les taxes',
      );
      expect(prisma.setValue.create).not.toHaveBeenCalled();
    });

    it('can retry definition initialization after a failed upsert', async () => {
      prisma.setDef.upsert.mockRejectedValueOnce(
        new Error('temporary failure'),
      );
      await expect(service.getEffective(context)).rejects.toThrow(
        'temporary failure',
      );
      const result = await service.getEffective(context);
      expect(
        result.settings.filter((row) =>
          (printKeys as string[]).includes(row.key),
        ),
      ).toHaveLength(4);
    });

    it.each(companyKeys)(
      'rejects USER writes and dry-runs for %s',
      async (key) => {
        expect(isCompanyOnlySettingKey(key)).toBe(true);
        const params = {
          context,
          key,
          value: 'override',
          level: 'USER' as const,
        };
        await expect(
          service.upsertValue({ ...params, actorUserId: context.userId }),
        ).rejects.toMatchObject({ code: 'SET.FORBIDDEN_LEVEL' });
        await expect(service.dryRunUpsert(params)).resolves.toMatchObject({
          ok: false,
          code: 'SET.FORBIDDEN_LEVEL',
        });
        expect(prisma.setValue.create).not.toHaveBeenCalled();
        expect(prisma.setValue.update).not.toHaveBeenCalled();
      },
    );

    it.each(fields)(
      'allows PUT before GET and preserves raw %s text',
      async (field) => {
        const key = INVOICE_PRINT_SETTING_KEYS[field];
        const text =
          '  Texte modifié <à échapper au PDF> & "CGV"\nDeuxième ligne  ';
        expect(definitions.has(key)).toBe(false);
        expect(prisma.setDef.findMany).not.toHaveBeenCalled();
        expect(await write(key, text)).toMatchObject({
          key,
          value: text,
          source: SetLevel.COMPANY,
        });
        expect(prisma.setDef.upsert.mock.invocationCallOrder[0]).toBeLessThan(
          prisma.setValue.create.mock.invocationCallOrder[0],
        );
        await write(key, text);
        expect(
          [...values.values()].filter((row) => row.defKey === key),
        ).toHaveLength(1);
        expect(definitions.get(key)?.defaultJson).toBe(
          INVOICE_PRINT_DEFAULTS[field],
        );
      },
    );

    it.each(fields)(
      'enforces the exact length boundary for %s in PUT and dry-run',
      async (field) => {
        const key = INVOICE_PRINT_SETTING_KEYS[field];
        const max = field === 'terms' ? 4000 : 500;
        expect(await write(key, 'a'.repeat(max))).toMatchObject({
          value: 'a'.repeat(max),
        });
        await expect(write(key, 'a'.repeat(max + 1))).rejects.toMatchObject({
          code: 'SET.INVALID',
        });
        expect(
          await service.dryRunUpsert({
            context,
            key,
            value: 'a'.repeat(max + 1),
            level: 'COMPANY',
          }),
        ).toMatchObject({ ok: false, code: 'SET.INVALID' });
        expect(
          [...values.values()].find((row) => row.defKey === key)?.valueJson,
        ).toBe('a'.repeat(max));
      },
    );

    it.each(fields)('rejects non-string %s values', async (field) => {
      for (const value of [null, 123, true, {}, [], undefined]) {
        await expect(
          write(INVOICE_PRINT_SETTING_KEYS[field], value),
        ).rejects.toMatchObject({ code: 'SET.INVALID' });
      }
      expect(prisma.setValue.create).not.toHaveBeenCalled();
    });

    it.each(fields)(
      'persists empty %s to hide it rather than restoring its default',
      async (field) => {
        const key = INVOICE_PRINT_SETTING_KEYS[field];
        await write(key, 'Texte société');
        expect(await write(key, '')).toMatchObject({
          value: '',
          source: SetLevel.COMPANY,
        });
        expect(
          (await service.getEffective(context)).settings.find(
            (row) => row.key === key,
          )?.value,
        ).toBe('');
        expect(
          await service.dryRunUpsert({
            context,
            key,
            value: '',
            level: 'COMPANY',
          }),
        ).toMatchObject({
          ok: true,
          normalizedValue: '',
          emptySecretKeepsPrevious: false,
        });
      },
    );

    it.each(fields)(
      'isolates %s overrides and erasure between companies',
      async (field) => {
        const key = INVOICE_PRINT_SETTING_KEYS[field];
        await write(key, 'Société A');
        const contextB = { ...context, companyId: 'company-b' };
        expect(
          (await service.getEffective(contextB)).settings.find(
            (row) => row.key === key,
          )?.value,
        ).toBe(INVOICE_PRINT_DEFAULTS[field]);
        await write(key, 'Société B', contextB.companyId);
        expect(
          (
            await service.getEffective({ ...context, userId: 'other-user' })
          ).settings.find((row) => row.key === key)?.value,
        ).toBe('Société A');
        await write(key, '');
        expect(
          (await service.getEffective(contextB)).settings.find(
            (row) => row.key === key,
          )?.value,
        ).toBe('Société B');
        expect(prisma.setValue.findMany).toHaveBeenLastCalledWith({
          where: {
            scopeKey: {
              in: ['system', 'company:company-b', 'user:company-b:admin-1'],
            },
            deletedAt: null,
          },
        });
      },
    );

    it.each(['accounting.gl.fodec', 'accounting.gl.timbre'])(
      'keeps %s empty until human input',
      async (key) => {
        // Existing definitions are owned by AccountingGlMappingResolver.
        definitions.set(key, {
          key,
          valueType: 'string',
          defaultJson: '',
          description: null,
          isPrefOnly: true,
        });
        expect(
          (await service.getEffective(context)).settings.find(
            (row) => row.key === key,
          )?.value,
        ).toBe('');
        expect(await write(key, 'human-code')).toMatchObject({
          value: 'human-code',
          source: SetLevel.COMPANY,
        });
        expect(await write(key, '')).toMatchObject({
          value: '',
          source: SetLevel.COMPANY,
        });
      },
    );

    it('does not add invoice text limits to unrelated string preferences', async () => {
      const key = 'hr.contract.body_html';
      definitions.set(key, {
        key,
        valueType: 'string',
        defaultJson: '',
        description: null,
        isPrefOnly: true,
      });
      expect(await write(key, 'x'.repeat(5001))).toMatchObject({
        value: 'x'.repeat(5001),
      });
    });
  });

  describe('sendSmtpTest (D154)', () => {
    const actor = {
      companyId: 'company-demo',
      actorUserId: 'admin-1',
      actorEmail: 'demo@authority.local',
    };
    const smtp = {
      host: 'smtp.test',
      port: 587,
      secure: false,
      user: 'u',
      pass: 'p',
      from: 'noreply@test.tn',
    };

    it('rejects when SMTP not configured', async () => {
      inviteSettings.resolve.mockResolvedValue({ smtp: { host: '' } });
      mail.isConfigured.mockReturnValue(false);
      await expect(service.sendSmtpTest(actor)).rejects.toBeInstanceOf(
        SettingsException,
      );
      expect(mail.send).not.toHaveBeenCalled();
      expect(auditService.append).not.toHaveBeenCalled();
    });

    it('sends and audits test_sent', async () => {
      inviteSettings.resolve.mockResolvedValue({ smtp });
      mail.isConfigured.mockReturnValue(true);
      mail.send.mockResolvedValue(undefined);
      const res = await service.sendSmtpTest(actor);
      expect(res).toEqual({
        ok: true,
        to: 'demo@authority.local',
        from: 'noreply@test.tn',
      });
      expect(mail.send).toHaveBeenCalled();
      expect(auditService.append).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          action: AUDIT_ACTIONS.settingsMailTestSent,
          companyId: 'company-demo',
          actorUserId: 'admin-1',
          afterJson: expect.objectContaining({
            to: 'demo@authority.local',
            from: 'noreply@test.tn',
            via: 'smtp',
          }),
        }),
      );
    });

    it('audits test_failed then throws on SMTP error', async () => {
      inviteSettings.resolve.mockResolvedValue({ smtp });
      mail.isConfigured.mockReturnValue(true);
      mail.send.mockRejectedValue(new Error('relay denied'));
      await expect(service.sendSmtpTest(actor)).rejects.toBeInstanceOf(
        SettingsException,
      );
      expect(auditService.append).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          action: AUDIT_ACTIONS.settingsMailTestFailed,
          afterJson: expect.objectContaining({
            error: 'relay denied',
            via: 'smtp',
          }),
        }),
      );
    });
  });
});
