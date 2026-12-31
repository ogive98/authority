import { MeRegistryService } from './me-registry.service';

describe('MeRegistryService', () => {
  function createService(opts: {
    companyId: string | null;
    states: { moduleKey: string; status: string }[];
    flags: { flagKey: string; enabled: boolean }[];
    manifests?: Record<
      string,
      { name: string; navigationEntries?: Record<string, unknown>[] }
    >;
    allowedModules?: '*' | readonly string[];
  }) {
    const moduleRegistry = {
      resolveCompanyId: jest.fn().mockResolvedValue(opts.companyId),
      listStates: jest.fn().mockResolvedValue(opts.states),
    };
    const catalog = {
      getByKey: jest.fn(
        (key: string) => opts.manifests?.[key] ?? { name: key },
      ),
      list: jest.fn(() =>
        Object.entries(opts.manifests ?? {}).map(([id, manifest]) => ({
          id,
          ...manifest,
        })),
      ),
    };
    const flags = {
      listFlags: jest.fn().mockResolvedValue(opts.flags),
    };
    const permissions = {
      evaluate: jest.fn().mockResolvedValue(true),
    };
    const license = {
      getAllowedModuleKeys: jest
        .fn()
        .mockResolvedValue(opts.allowedModules ?? '*'),
    };
    return new MeRegistryService(
      moduleRegistry as never,
      catalog as never,
      flags as never,
      permissions as never,
      license as never,
    );
  }

  it('always includes home and omits DISABLED modules', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [
        { moduleKey: 'settings', status: 'ENABLED' },
        { moduleKey: 'sales', status: 'DISABLED' },
      ],
      flags: [],
    });

    const res = await svc.buildForUser('u1', {}, {});
    expect(res.modules.map((m) => m.key)).toEqual(['home', 'settings']);
    expect(res.modules.find((m) => m.key === 'sales')).toBeUndefined();
  });

  it('hides flag-gated feature when flag is off', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [{ moduleKey: 'platform', status: 'ENABLED' }],
      flags: [{ flagKey: 'platform.search', enabled: false }],
      manifests: {
        platform: {
          name: 'Platform',
          navigationEntries: [
            { id: 'platform-overview', label: 'Platform', href: '/m/platform' },
            {
              id: 'platform-search',
              label: 'Recherche',
              href: '/search',
              flagKey: 'platform.search',
            },
          ],
        },
      },
    });

    const res = await svc.buildForUser('u1', {}, {});
    const platform = res.modules.find((m) => m.key === 'platform');
    expect(platform?.features.map((f) => f.id)).not.toContain(
      'platform-search',
    );
  });

  it('shows flag-gated feature when flag is on', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [{ moduleKey: 'platform', status: 'ENABLED' }],
      flags: [{ flagKey: 'platform.search', enabled: true }],
      manifests: {
        platform: {
          name: 'Platform',
          navigationEntries: [
            { id: 'platform-overview', label: 'Platform', href: '/m/platform' },
            {
              id: 'platform-search',
              label: 'Recherche',
              href: '/search',
              flagKey: 'platform.search',
            },
          ],
        },
      },
    });

    const res = await svc.buildForUser('u1', {}, {});
    const platform = res.modules.find((m) => m.key === 'platform');
    expect(platform?.features.some((f) => f.id === 'platform-search')).toBe(
      true,
    );
  });

  it('never includes super-admin', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [
        { moduleKey: 'super-admin', status: 'ENABLED' },
        { moduleKey: 'settings', status: 'ENABLED' },
      ],
      flags: [],
    });

    const res = await svc.buildForUser('u1', {}, {});
    expect(res.modules.map((m) => m.key)).not.toContain('super-admin');
  });

  it('hides nav apps when permissionKey is denied', async () => {
    const moduleRegistry = {
      resolveCompanyId: jest.fn().mockResolvedValue('co-1'),
      listStates: jest
        .fn()
        .mockResolvedValue([{ moduleKey: 'identity', status: 'ENABLED' }]),
    };
    const identityManifest = {
      id: 'identity',
      name: 'Identité',
      navigationEntries: [
        { id: 'account', label: 'Mon compte', href: '/account' },
        {
          id: 'users',
          label: 'Utilisateurs',
          href: '/users',
          permissionKey: 'identity.user.manage',
        },
      ],
    };
    const catalog = {
      getByKey: jest.fn(() => identityManifest),
      list: jest.fn(() => [identityManifest]),
    };
    const flags = { listFlags: jest.fn().mockResolvedValue([]) };
    const permissions = {
      evaluate: jest.fn(async (_u: string, key: string) => {
        return key !== 'identity.user.manage';
      }),
    };
    const license = {
      getAllowedModuleKeys: jest.fn().mockResolvedValue('*'),
    };
    const svc = new MeRegistryService(
      moduleRegistry as never,
      catalog as never,
      flags as never,
      permissions as never,
      license as never,
    );

    const res = await svc.buildForUser('u1', {}, {});
    const identity = res.modules.find((m) => m.key === 'identity');
    expect(identity?.features.map((f) => f.id)).toEqual(['account']);
  });

  it('orders sales right below home, rest alphabetical (D334)', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [
        { moduleKey: 'finance', status: 'ENABLED' },
        { moduleKey: 'sales', status: 'ENABLED' },
        { moduleKey: 'delivery', status: 'ENABLED' },
      ],
      flags: [],
      manifests: {
        finance: {
          name: 'Finance',
          navigationEntries: [{ id: 'f', label: 'F', href: '/finance' }],
        },
        sales: {
          name: 'Ventes',
          navigationEntries: [{ id: 's', label: 'S', href: '/sales' }],
        },
        delivery: {
          name: 'Livraison',
          navigationEntries: [{ id: 'd', label: 'D', href: '/delivery' }],
        },
      },
    });

    const res = await svc.buildForUser('u1', {}, {});
    expect(res.modules.map((m) => m.key)).toEqual([
      'home',
      'sales',
      'finance',
      'delivery',
    ]);
  });

  it('hides enabled modules excluded from the active license edition', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [
        { moduleKey: 'sales', status: 'ENABLED' },
        { moduleKey: 'production', status: 'ENABLED' },
        { moduleKey: 'haccp', status: 'ENABLED' },
      ],
      flags: [],
      allowedModules: ['home', 'sales'],
      manifests: {
        sales: {
          name: 'Ventes',
          navigationEntries: [{ id: 's', label: 'S', href: '/sales' }],
        },
        production: {
          name: 'Production',
          navigationEntries: [{ id: 'p', label: 'P', href: '/production' }],
        },
        haccp: {
          name: 'HACCP',
          navigationEntries: [{ id: 'h', label: 'H', href: '/haccp' }],
        },
      },
    });

    const res = await svc.buildForUser('u1', {}, {});
    expect(res.modules.map((m) => m.key)).toEqual(['home', 'sales']);
  });

  it('groups sub-modules under their parent hub with deterministic order', async () => {
    const nav = (id: string, href: string) => ({ id, label: id, href });
    const svc = createService({
      companyId: 'co-1',
      states: [
        { moduleKey: 'production', status: 'ENABLED' },
        { moduleKey: 'bom', status: 'ENABLED' },
        { moduleKey: 'costing', status: 'ENABLED' },
        { moduleKey: 'labels', status: 'ENABLED' },
        { moduleKey: 'quality', status: 'ENABLED' },
        { moduleKey: 'traceability', status: 'ENABLED' },
        { moduleKey: 'haccp', status: 'ENABLED' },
      ],
      flags: [],
      manifests: {
        production: {
          name: 'Production',
          navigationEntries: [nav('production', '/production')],
        },
        bom: { name: 'Nomenclatures', navigationEntries: [nav('bom', '/bom')] },
        costing: {
          name: 'Coûts',
          navigationEntries: [nav('costing', '/costing')],
        },
        labels: {
          name: 'Étiquettes',
          navigationEntries: [nav('labels', '/labels')],
        },
        quality: {
          name: 'Qualité',
          navigationEntries: [nav('quality', '/quality')],
        },
        haccp: { name: 'HACCP', navigationEntries: [nav('haccp', '/haccp')] },
        traceability: {
          name: 'Traçabilité',
          navigationEntries: [nav('traceability', '/traceability')],
        },
      },
    });

    const res = await svc.buildForUser('u1', {}, {});
    expect(res.modules.map((m) => m.key)).toEqual([
      'home',
      'production',
      'bom',
      'costing',
      'labels',
      'quality',
      'haccp',
      'traceability',
    ]);
    expect(res.modules.find((m) => m.key === 'bom')?.parentKey).toBe(
      'production',
    );
    expect(res.modules.find((m) => m.key === 'haccp')?.parentKey).toBe(
      'quality',
    );
    expect(res.modules.find((m) => m.key === 'production')?.parentKey).toBe(
      undefined,
    );
  });

  it('hides cross-module links when the target module is not active', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [
        { moduleKey: 'sales', status: 'ENABLED' },
        { moduleKey: 'analytics', status: 'DISABLED' },
      ],
      flags: [],
      allowedModules: ['home', 'sales'],
      manifests: {
        sales: {
          name: 'Ventes',
          navigationEntries: [
            { id: 'orders', label: 'Commandes', href: '/sales' },
            {
              id: 'sales-stats',
              label: 'Statistiques ventes',
              href: '/analytics?tab=sales',
            },
          ],
        },
        analytics: {
          name: 'Statistiques',
          navigationEntries: [
            { id: 'analytics-home', label: 'Statistiques', href: '/analytics' },
          ],
        },
      },
    });

    const res = await svc.buildForUser('u1', {}, {});
    const sales = res.modules.find((m) => m.key === 'sales');
    expect(sales?.features.map((f) => f.id)).toEqual(['orders']);
  });

  it('keeps cross-module links when the target module is active', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [
        { moduleKey: 'sales', status: 'ENABLED' },
        { moduleKey: 'analytics', status: 'ENABLED' },
      ],
      flags: [],
      allowedModules: ['home', 'sales', 'analytics'],
      manifests: {
        sales: {
          name: 'Ventes',
          navigationEntries: [
            { id: 'orders', label: 'Commandes', href: '/sales' },
            {
              id: 'sales-stats',
              label: 'Statistiques ventes',
              href: '/analytics?tab=sales',
            },
          ],
        },
        analytics: {
          name: 'Statistiques',
          navigationEntries: [
            { id: 'analytics-home', label: 'Statistiques', href: '/analytics' },
          ],
        },
      },
    });

    const res = await svc.buildForUser('u1', {}, {});
    const sales = res.modules.find((m) => m.key === 'sales');
    expect(sales?.features.map((f) => f.id)).toEqual(['orders', 'sales-stats']);
  });

  it('promotes an orphan sub-module to a root when its parent is hidden', async () => {
    const svc = createService({
      companyId: 'co-1',
      states: [{ moduleKey: 'haccp', status: 'ENABLED' }],
      flags: [],
      manifests: {
        haccp: {
          name: 'HACCP',
          navigationEntries: [{ id: 'haccp', label: 'HACCP', href: '/haccp' }],
        },
      },
    });

    const res = await svc.buildForUser('u1', {}, {});
    expect(res.modules.map((m) => m.key)).toEqual(['home', 'haccp']);
    expect(
      res.modules.find((m) => m.key === 'haccp')?.parentKey,
    ).toBeUndefined();
  });
});
