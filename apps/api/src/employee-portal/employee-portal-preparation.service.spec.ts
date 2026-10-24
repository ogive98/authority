import assert from 'node:assert/strict';
import { ProdWorksheetStatus, SalOrderStatus } from '@prisma/client';
import { EmployeePortalPreparationService } from './employee-portal-preparation.service';
import type { PortalConfirmPreparationLineDto } from './employee-portal.dto';

const EMP = 'e1';
const OTHER = 'e2';

function order(over: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    number: 'SO-1',
    companyId: 'c1',
    status: SalOrderStatus.CONFIRMED,
    preferredDriverId: EMP,
    lines: [
      { id: 'ol1', productId: 'p1', qty: { toString: () => '5.000' } },
      { id: 'ol2', productId: 'p2', qty: { toString: () => '66.000' } },
    ],
    ...over,
  };
}

function draftWorksheet(over: Record<string, unknown> = {}) {
  return {
    id: 'w1',
    number: 'WS-2026-0007',
    status: ProdWorksheetStatus.DRAFT,
    lines: [
      { id: 'wl1', productId: 'p1' },
      { id: 'wl2', productId: 'p2' },
    ],
    ...over,
  };
}

function mocks(opts: {
  order?: unknown;
  worksheet?: unknown;
  products?: Array<{ id: string; uom: string | null }>;
}) {
  const prisma = {
    salOrder: {
      findFirst: () => {
        return opts.order ?? null;
      },
    },
    prodWorksheet: {
      findFirst: () => {
        return opts.worksheet ?? null;
      },
      update: (...args: unknown[]) => {
        prisma.prodWorksheet.updated.push(args);
        return {};
      },
      updated: [] as unknown[][],
    },
    prdProduct: {
      findMany: () =>
        opts.products ?? [
          { id: 'p1', uom: 'kg' },
          { id: 'p2', uom: 'kg' },
        ],
    },
  };
  const sales = {
    preparationSheet: (...args: unknown[]) => {
      sales.calls.push(args);
      return { sheet: true };
    },
    calls: [] as unknown[][],
  };
  const worksheets = {
    create: (_c: string, dto: { lines: Array<{ productId: string }> }) => {
      worksheets.created.push(dto);
      return {
        id: 'ws-new',
        number: 'WS-2026-0009',
        lines: dto.lines.map((l, i) => ({
          id: `nwl${i + 1}`,
          productId: l.productId,
        })),
      };
    },
    created: [] as unknown[],
    prepare: (...args: unknown[]) => {
      worksheets.prepared.push(args);
      return {};
    },
    prepared: [] as unknown[][],
  };
  const svc = new EmployeePortalPreparationService(
    prisma as never,
    sales as never,
    worksheets as never,
  );
  return { svc, prisma, sales, worksheets };
}

describe('EmployeePortalPreparationService.mySheet (D339)', () => {
  it('delegates to sales.preparationSheet filtered on the logged-in driver', async () => {
    const { svc, sales } = mocks({});
    const res = await svc.mySheet('c1', EMP, '2026-10-23');
    assert.deepEqual(res, { sheet: true });
    assert.deepEqual(sales.calls[0], [
      'c1',
      { date: '2026-10-23', driverId: EMP },
    ]);
  });

  it('omits the date when not provided', async () => {
    const { svc, sales } = mocks({});
    await svc.mySheet('c1', EMP);
    assert.deepEqual(sales.calls[0][1], { date: undefined, driverId: EMP });
  });
});

describe('EmployeePortalPreparationService.confirm (D339)', () => {
  it('creates a worksheet from order lines then prepares confirmed qtys (0 allowed)', async () => {
    const { svc, worksheets } = mocks({ order: order() });
    const lines: PortalConfirmPreparationLineDto[] = [
      { orderId: 'o1', productId: 'p1', qty: 5 },
      { orderId: 'o1', productId: 'p2', qty: 0, observation: 'rupture stock' },
    ];
    const report = await svc.confirm('c1', EMP, { date: '2026-10-23', lines });

    assert.equal(worksheets.created.length, 1);
    const createDto = worksheets.created[0] as {
      orderId: string;
      notes?: string;
      lines: Array<{
        productId: string;
        requestedQty: number;
        unit?: string;
        notes?: string;
      }>;
    };
    assert.equal(createDto.orderId, 'o1');
    assert.equal(createDto.lines[0].requestedQty, 5);
    assert.equal(createDto.lines[0].unit, 'kg');
    assert.equal(createDto.lines[1].notes, 'rupture stock');
    assert.match(createDto.notes ?? '', /préparateur/);

    assert.equal(worksheets.prepared.length, 1);
    const [, wsId, prepareDto] = worksheets.prepared[0];
    assert.equal(wsId, 'ws-new');
    assert.deepEqual(prepareDto, {
      lines: [
        { id: 'nwl1', qty: 5 },
        { id: 'nwl2', qty: 0 },
      ],
    });

    assert.deepEqual(report.prepared, [
      {
        orderId: 'o1',
        number: 'SO-1',
        worksheetId: 'ws-new',
        worksheetNumber: 'WS-2026-0009',
      },
    ]);
    assert.deepEqual(report.skipped, []);
    assert.equal(report.date, '2026-10-23');
  });

  it('prepares an existing DRAFT worksheet and stores observations in notes', async () => {
    const { svc, worksheets, prisma } = mocks({
      order: order(),
      worksheet: draftWorksheet(),
    });
    const lines: PortalConfirmPreparationLineDto[] = [
      { orderId: 'o1', productId: 'p1', qty: 4 },
      { orderId: 'o1', productId: 'p2', qty: 66, observation: 'ok' },
    ];
    const report = await svc.confirm('c1', EMP, { lines });

    assert.equal(worksheets.created.length, 0);
    assert.equal(worksheets.prepared.length, 1);
    const [, wsId, prepareDto] = worksheets.prepared[0];
    assert.equal(wsId, 'w1');
    assert.deepEqual(prepareDto, {
      lines: [
        { id: 'wl1', qty: 4 },
        { id: 'wl2', qty: 66 },
      ],
    });
    assert.equal(prisma.prodWorksheet.updated.length, 1);
    const [updateArgs] = prisma.prodWorksheet.updated[0];
    assert.equal((updateArgs as { where: { id: string } }).where.id, 'w1');
    assert.match(
      (updateArgs as { data: { notes: string } }).data.notes,
      /SO-1 — préparateur : ok/,
    );
    assert.equal(report.prepared[0].worksheetNumber, 'WS-2026-0007');
  });

  it('skips orders whose worksheet is already PREPARED', async () => {
    const { svc, worksheets } = mocks({
      order: order(),
      worksheet: draftWorksheet({ status: ProdWorksheetStatus.PREPARED }),
    });
    const report = await svc.confirm('c1', EMP, {
      lines: [{ orderId: 'o1', productId: 'p1', qty: 5 }],
    });
    assert.equal(worksheets.prepared.length, 0);
    assert.equal(report.prepared.length, 0);
    assert.equal(report.skipped.length, 1);
    assert.match(report.skipped[0].reason, /already PREPARED/);
  });

  it('skips orders that are no longer CONFIRMED', async () => {
    const { svc, worksheets } = mocks({
      order: order({ status: SalOrderStatus.CANCELLED }),
    });
    const report = await svc.confirm('c1', EMP, {
      lines: [{ orderId: 'o1', productId: 'p1', qty: 5 }],
    });
    assert.equal(worksheets.prepared.length, 0);
    assert.equal(report.skipped.length, 1);
    assert.match(report.skipped[0].reason, /CANCELLED/);
  });

  it('recreates a CANCELLED worksheet instead of skipping', async () => {
    const { svc, worksheets } = mocks({
      order: order(),
      worksheet: draftWorksheet({ status: ProdWorksheetStatus.CANCELLED }),
    });
    const report = await svc.confirm('c1', EMP, {
      lines: [
        { orderId: 'o1', productId: 'p1', qty: 5 },
        { orderId: 'o1', productId: 'p2', qty: 66 },
      ],
    });
    assert.equal(worksheets.created.length, 1);
    assert.equal(worksheets.prepared.length, 1);
    assert.equal(report.prepared[0].worksheetId, 'ws-new');
  });

  it('rejects orders assigned to another driver', async () => {
    const { svc } = mocks({ order: order({ preferredDriverId: OTHER }) });
    await assert.rejects(
      svc.confirm('c1', EMP, {
        lines: [{ orderId: 'o1', productId: 'p1', qty: 5 }],
      }),
      /not assigned to you/,
    );
  });

  it('rejects when a payload line is missing for an order product', async () => {
    const { svc, worksheets } = mocks({ order: order() });
    await assert.rejects(
      svc.confirm('c1', EMP, {
        lines: [{ orderId: 'o1', productId: 'p1', qty: 5 }],
      }),
      /Missing line for product p2/,
    );
    assert.equal(worksheets.created.length, 0);
  });

  it('rejects payload lines for a product outside the order', async () => {
    const { svc } = mocks({ order: order() });
    await assert.rejects(
      svc.confirm('c1', EMP, {
        lines: [
          { orderId: 'o1', productId: 'p1', qty: 5 },
          { orderId: 'o1', productId: 'p2', qty: 66 },
          { orderId: 'o1', productId: 'pX', qty: 1 },
        ],
      }),
      /Unknown product line/,
    );
  });

  it('rejects unknown orders', async () => {
    const { svc } = mocks({ order: null });
    await assert.rejects(
      svc.confirm('c1', EMP, {
        lines: [{ orderId: 'oX', productId: 'p1', qty: 5 }],
      }),
      /not found/,
    );
  });
});
