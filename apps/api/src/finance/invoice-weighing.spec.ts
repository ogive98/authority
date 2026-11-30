import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ParseUUIDPipe,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { FinInvoiceStatus, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { TENANCY_HEADERS } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import {
  PERMISSION_KEYS,
  PERMISSION_METADATA_KEY,
} from '../permissions/permission.constants';
import { FinanceController } from './finance.controller';
import { WeighInvoiceDto, WeighInvoiceLineDto } from './finance.dto';
import { InvoiceService } from './invoice.service';

const companyId = '11111111-1111-4111-8111-111111111111';
const invoiceId = '22222222-2222-4222-8222-222222222222';
const actorUserId = '33333333-3333-4333-8333-333333333333';
const otherCompanyId = '44444444-4444-4444-8444-444444444444';
const productId = '55555555-5555-4555-8555-555555555555';
const taxCodeId = '66666666-6666-4666-8666-666666666666';
const foreignLineId = '77777777-7777-4777-8777-777777777777';
const oldDate = new Date('2026-10-28T08:00:00.000Z');
const decimal = (value: string | number) => new Prisma.Decimal(value);
const lineId = (n: number) =>
  `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;

function line(n: number) {
  return {
    id: lineId(n),
    invoiceId,
    companyId,
    lineNo: n,
    lineType: 'PRODUCT',
    description: `Fromage ${n}`,
    productId,
    product: { companyId, weighAtInvoicing: true } as {
      companyId: string;
      weighAtInvoicing: boolean;
    } | null,
    qty: decimal('2.500'),
    weighedQty: null as Prisma.Decimal | null,
    weighedAt: null as Date | null,
    weighedByUserId: null as string | null,
    unitPriceHt: decimal('40'),
    taxCodeId,
    taxCode: { code: 'TVA19' },
    uom: 'kg',
    lot: `LOT-${n}`,
    discountPct: decimal('10'),
    amountHt: decimal('90'),
    amountTax: decimal('17.1'),
    amountTtc: decimal('107.1'),
  };
}

function defaultLines() {
  return [
    line(1),
    line(2), // Same product, but a distinct required invoice line.
    { ...line(3), product: { companyId, weighAtInvoicing: false } },
    { ...line(4), lineType: 'TAX' },
    { ...line(5), product: null },
  ];
}

function payload(): WeighInvoiceDto {
  return {
    version: 4,
    lines: [
      { id: lineId(2), weighedQty: 3.125 },
      { id: lineId(1), weighedQty: 1.001 },
    ],
  };
}

const sharedRead = {
  where: { id: invoiceId, companyId, deletedAt: null },
  include: {
    lines: {
      orderBy: { lineNo: 'asc' },
      include: {
        product: { select: { companyId: true, weighAtInvoicing: true } },
      },
    },
  },
};

function build(
  options: {
    status?: FinInvoiceStatus;
    lines?: ReturnType<typeof line>[];
    posted?: boolean;
  } = {},
) {
  const existing = {
    id: invoiceId,
    companyId,
    customerId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    number: 'INV-2026-0042',
    status: options.status ?? FinInvoiceStatus.ISSUED,
    currency: 'TND',
    fulfillmentDoc: 'INVOICE',
    label: 'Facture',
    notes: 'Ne pas recalculer',
    dueDate: new Date('2026-11-01T00:00:00.000Z'),
    amountHt: decimal('270'),
    amountTax: decimal('51.3'),
    amountFodec: decimal('2.7'),
    amountTimbre: decimal('1'),
    amountTotal: decimal('325'),
    version: 4,
    salesOrderId: 'sales-order' as string | null,
    shipmentId: 'shipment',
    issuedAt: options.status === 'DRAFT' ? null : oldDate,
    deletedAt: null,
    createdAt: oldDate,
    updatedAt: oldDate,
    openItems: [{ id: 'open-item' }],
    pdfDocumentId: 'private-document',
    lines: options.lines ?? defaultLines(),
  };
  const persisted = {
    ...existing,
    version: 5,
    lines: existing.lines.map((item) => ({ ...item })),
  };
  const forbiddenWrites: jest.Mock[] = [];
  function mutations() {
    const delegate = {
      create: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    };
    forbiddenWrites.push(...Object.values(delegate));
    return delegate;
  }
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(1),
    finInvoice: {
      findFirst: jest.fn().mockResolvedValue(existing),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findFirstOrThrow: jest.fn().mockResolvedValue(persisted),
      update: jest.fn(),
      delete: jest.fn(),
    },
    finInvoiceLine: {
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: string; invoiceId: string; companyId: string };
          data: {
            weighedQty: number;
            weighedAt: Date;
            weighedByUserId: string;
          };
        }) => {
          const target = persisted.lines.find((item) => item.id === where.id);
          if (!target)
            return Promise.reject(new Error('unexpected line update'));
          Object.assign(target, data, { weighedQty: decimal(data.weighedQty) });
          return Promise.resolve(target);
        },
      ),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      updateMany: jest.fn(),
    },
    finOpenItem: mutations(),
    accJournalEntry: mutations(),
    accJournalLine: mutations(),
    salOrder: mutations(),
    taxWithholding: mutations(),
    audEvent: { create: jest.fn().mockResolvedValue({ id: 'audit-event' }) },
  };
  const transactionCompleted = jest.fn();
  const prisma = {
    $queryRaw: jest.fn(),
    finInvoice: {
      ...mutations(),
      findFirst: jest.fn().mockResolvedValue(existing),
    },
    finInvoiceLine: mutations(),
    finOpenItem: mutations(),
    accJournalLine: mutations(),
    salOrder: mutations(),
    audEvent: { create: jest.fn() },
    cusCustomer: { findMany: jest.fn().mockResolvedValue([]) },
    accJournalEntry: {
      ...mutations(),
      findFirst: jest.fn().mockResolvedValue(
        options.posted
          ? {
              id: 'posted-entry',
              postedAt: oldDate,
              createdAt: oldDate,
            }
          : null,
      ),
      findMany: jest.fn().mockResolvedValue(
        options.posted
          ? [
              {
                description: `invoice:${invoiceId}`,
                status: 'POSTED',
              },
            ]
          : [],
      ),
    },
    taxWithholding: {
      ...mutations(),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    $transaction: jest.fn(
      async (fn: (client: typeof tx) => Promise<unknown>) => {
        const result = await fn(tx);
        transactionCompleted();
        return result;
      },
    ),
  };
  const audit = new AuditService(prisma as never);
  const append = jest.spyOn(audit, 'append');
  const outbox = { enqueue: jest.fn() };
  const tax = { calculate: jest.fn(), freezeDocumentLines: jest.fn() };
  const expertise = { getFodec: jest.fn(), getTimbre: jest.fn() };
  const ras = { createFromArInvoice: jest.fn() };
  const financeGl = {
    postInvoiceIssued: jest.fn().mockResolvedValue({ outcome: 'posted' }),
  };
  const service = new InvoiceService(
    prisma as never,
    outbox as never,
    tax as never,
    { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
    expertise as never,
    ras as never,
    financeGl as never,
    audit,
  );
  function expectNoFinancialMutations() {
    for (const mock of [
      ...forbiddenWrites,
      tx.finInvoice.update,
      tx.finInvoice.delete,
      tx.finInvoiceLine.deleteMany,
      tx.finInvoiceLine.createMany,
      tx.finInvoiceLine.updateMany,
      prisma.audEvent.create,
      outbox.enqueue,
      tax.calculate,
      tax.freezeDocumentLines,
      expertise.getFodec,
      expertise.getTimbre,
      ras.createFromArInvoice,
      financeGl.postInvoiceIssued,
    ])
      expect(mock).not.toHaveBeenCalled();
  }
  function expectNoWeighingWrites() {
    expect(tx.finInvoice.updateMany).not.toHaveBeenCalled();
    expect(tx.finInvoiceLine.update).not.toHaveBeenCalled();
    expect(tx.finInvoice.findFirstOrThrow).not.toHaveBeenCalled();
    expect(tx.audEvent.create).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
    expect(transactionCompleted).not.toHaveBeenCalled();
    expectNoFinancialMutations();
  }
  return {
    service,
    prisma,
    tx,
    existing,
    persisted,
    append,
    transactionCompleted,
    financeGl,
    expectNoFinancialMutations,
    expectNoWeighingWrites,
  };
}

describe('InvoiceService.weigh', () => {
  it.each([
    { status: FinInvoiceStatus.DRAFT, posted: false },
    { status: FinInvoiceStatus.ISSUED, posted: false },
    { status: FinInvoiceStatus.ISSUED, posted: true },
  ])(
    'updates only weighing metadata for $status (posted=$posted)',
    async (options) => {
      const h = build(options);
      const original = JSON.stringify(h.existing);
      const started = Date.now();
      const result = await h.service.weigh(
        companyId,
        invoiceId,
        payload(),
        actorUserId,
      );
      const finished = Date.now();

      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(h.tx.finInvoice.findFirst).toHaveBeenCalledWith(sharedRead);
      expect(h.tx.$queryRaw).toHaveBeenCalledTimes(3);
      expect(h.tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
        h.tx.finInvoice.findFirst.mock.invocationCallOrder[0],
      );
      expect(h.tx.$executeRaw).toHaveBeenCalledTimes(2);
      expect(h.prisma.finInvoice.findFirst).not.toHaveBeenCalled();
      expect(h.prisma.$queryRaw).not.toHaveBeenCalled();
      expect(h.tx.finInvoice.updateMany).toHaveBeenCalledTimes(1);
      expect(h.tx.finInvoice.updateMany).toHaveBeenCalledWith({
        where: {
          id: invoiceId,
          companyId,
          deletedAt: null,
          version: 4,
          status: options.status,
        },
        data: { version: { increment: 1 } },
      });
      expect(h.tx.finInvoiceLine.update).toHaveBeenCalledTimes(2);
      const timestamp =
        h.tx.finInvoiceLine.update.mock.calls[0][0].data.weighedAt;
      expect(timestamp).toBeInstanceOf(Date);
      expect(timestamp.getTime()).toBeGreaterThanOrEqual(started);
      expect(timestamp.getTime()).toBeLessThanOrEqual(finished);
      payload().lines.forEach((item, index) => {
        expect(h.tx.finInvoiceLine.update).toHaveBeenNthCalledWith(index + 1, {
          where: { id: item.id, invoiceId, companyId },
          data: {
            weighedQty: item.weighedQty,
            weighedAt: timestamp,
            weighedByUserId: actorUserId,
          },
        });
        expect(
          h.tx.finInvoiceLine.update.mock.calls[index][0].data.weighedAt,
        ).toBe(timestamp);
      });
      expect(h.tx.finInvoice.findFirstOrThrow).toHaveBeenCalledWith({
        where: { id: invoiceId, companyId, deletedAt: null },
        include: {
          openItems: {
            where: { deletedAt: null },
            select: { id: true },
            take: 1,
          },
          lines: {
            orderBy: { lineNo: 'asc' },
            include: {
              taxCode: { select: { code: true } },
              product: { select: { companyId: true, weighAtInvoicing: true } },
            },
          },
        },
      });
      expect(result).toMatchObject({
        status: options.status,
        version: 5,
        glStatus: options.posted ? 'POSTED' : 'NONE',
        amountHt: '270.000',
        amountTax: '51.300',
        amountFodec: '2.700',
        amountTimbre: '1.000',
        amountTotal: '325.000',
        openItemId: 'open-item',
      });
      expect(result.lines.slice(0, 2)).toEqual([
        expect.objectContaining({
          id: lineId(1),
          qty: '2.500',
          weighedQty: '1.001',
          weighedAt: timestamp.toISOString(),
          weighedByUserId: actorUserId,
          weighAtInvoicing: true,
        }),
        expect.objectContaining({
          id: lineId(2),
          qty: '2.500',
          weighedQty: '3.125',
          weighedAt: timestamp.toISOString(),
          weighedByUserId: actorUserId,
          weighAtInvoicing: true,
        }),
      ]);
      for (const item of result.lines.slice(2)) {
        expect(item).toMatchObject({
          weighedQty: null,
          weighedAt: null,
          weighedByUserId: null,
          weighAtInvoicing: false,
        });
      }
      for (const item of result.lines) {
        expect(item).toMatchObject({
          qty: '2.500',
          unitPriceHt: '40.000',
          discountPct: '10.00',
          amountHt: '90.000',
          amountTax: '17.100',
          amountTtc: '107.100',
        });
      }
      expect(JSON.stringify(h.existing)).toBe(original);
      expect(h.transactionCompleted).toHaveBeenCalledTimes(1);
      h.expectNoFinancialMutations();
    },
  );

  it('audits persisted before/after weights and server identity in the same transaction', async () => {
    const h = build();
    const dto = {
      ...payload(),
      actorUserId: otherCompanyId,
      amountTotal: 1,
      lines: payload().lines.map((item) => ({
        ...item,
        weighedByUserId: otherCompanyId,
        weighedAt: oldDate.toISOString(),
        qty: 999,
        unitPriceHt: 0,
        amountHt: 0,
        amountTax: 0,
        amountTtc: 0,
      })),
    };
    await h.service.weigh(companyId, invoiceId, dto, actorUserId);
    const timestamp =
      h.tx.finInvoiceLine.update.mock.calls[0][0].data.weighedAt;
    expect(h.append).toHaveBeenCalledTimes(1);
    const [client, input] = h.append.mock.calls[0];
    expect(client).toBe(h.tx);
    expect(input).toMatchObject({
      companyId,
      actorUserId,
      action: 'finance.invoice.updated',
      entityType: 'fin_invoice',
      entityId: invoiceId,
    });
    expect(input.beforeJson).toMatchObject({
      version: '4',
      amountTotal: '325',
      'lines.1.qty': '2.5',
      'lines.1.weighedQty': null,
      'lines.1.weighedAt': null,
      'lines.1.weighedByUserId': null,
      'lines.2.weighedQty': null,
    });
    expect(input.afterJson).toEqual({
      ...(input.beforeJson as object),
      version: '5',
      'lines.1.weighedQty': '1.001',
      'lines.1.weighedAt': timestamp.toISOString(),
      'lines.1.weighedByUserId': actorUserId,
      'lines.2.weighedQty': '3.125',
      'lines.2.weighedAt': timestamp.toISOString(),
      'lines.2.weighedByUserId': actorUserId,
    });
    expect(h.tx.audEvent.create).toHaveBeenCalledTimes(1);
    expect(h.tx.audEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining(input),
      select: { id: true },
    });
    expect(JSON.stringify(input)).not.toContain('private-document');
    expect(JSON.stringify(input)).not.toContain(otherCompanyId);
    expect(h.tx.finInvoice.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      h.tx.finInvoiceLine.update.mock.invocationCallOrder[0],
    );
    expect(h.tx.finInvoiceLine.update.mock.invocationCallOrder[1]).toBeLessThan(
      h.tx.finInvoice.findFirstOrThrow.mock.invocationCallOrder[0],
    );
    expect(
      h.tx.finInvoice.findFirstOrThrow.mock.invocationCallOrder[0],
    ).toBeLessThan(h.append.mock.invocationCallOrder[0]);
    expect(h.tx.audEvent.create.mock.invocationCallOrder[0]).toBeLessThan(
      h.transactionCompleted.mock.invocationCallOrder[0],
    );
    h.expectNoFinancialMutations();
  });

  it('records old explicit metadata when replacing a weight, without changing ordered qty', async () => {
    const lines = defaultLines();
    Object.assign(lines[0], {
      weighedQty: decimal('8.765'),
      weighedAt: oldDate,
      weighedByUserId: otherCompanyId,
    });
    const h = build({ lines });
    await h.service.weigh(companyId, invoiceId, payload(), actorUserId);
    expect(h.append.mock.calls[0][1].beforeJson).toMatchObject({
      'lines.1.qty': '2.5',
      'lines.1.weighedQty': '8.765',
      'lines.1.weighedAt': oldDate.toISOString(),
      'lines.1.weighedByUserId': otherCompanyId,
    });
    expect(h.append.mock.calls[0][1].afterJson).toMatchObject({
      'lines.1.qty': '2.5',
      'lines.1.weighedQty': '1.001',
      'lines.1.weighedByUserId': actorUserId,
    });
    h.expectNoFinancialMutations();
  });

  it.each([0.001, 1.001, 12.345, 999999999999.999])(
    'preserves accepted precision %s without rounding the input',
    async (weighedQty) => {
      const h = build({ lines: [line(1)] });
      const result = await h.service.weigh(
        companyId,
        invoiceId,
        {
          version: 4,
          lines: [{ id: lineId(1), weighedQty }],
        },
        actorUserId,
      );
      expect(h.tx.finInvoiceLine.update.mock.calls[0][0].data.weighedQty).toBe(
        weighedQty,
      );
      expect(result.lines[0].weighedQty).toBe(decimal(weighedQty).toFixed(3));
      expect(h.append.mock.calls[0][1].afterJson).toMatchObject({
        'lines.1.weighedQty': decimal(weighedQty).toString(),
      });
      h.expectNoFinancialMutations();
    },
  );

  it.each([
    ['missing', undefined],
    ['null', null],
    ['zero', 0],
    ['negative', -1],
    ['NaN', NaN],
    ['infinity', Infinity],
    ['negative infinity', -Infinity],
    ['four decimals', 1.2345],
    ['below one milligram', 0.0001],
    ['floating-point residue', 0.1 + 0.2],
    ['overflow', 1000000000000],
    ['numeric string', '1.001'],
    ['boolean', true],
  ] as const)(
    'rejects %s weighedQty before any write',
    async (_name, weighedQty) => {
      const h = build();
      const dto = payload();
      dto.lines[0] = { id: lineId(2), weighedQty } as WeighInvoiceLineDto;
      await expect(
        h.service.weigh(companyId, invoiceId, dto, actorUserId),
      ).rejects.toBeInstanceOf(BadRequestException);
      h.expectNoWeighingWrites();
    },
  );

  it.each<[string, WeighInvoiceLineDto[]]>([
    ['empty lines', []],
    ['omitted required line', [{ id: lineId(1), weighedQty: 1 }]],
    [
      'duplicate IDs',
      [
        { id: lineId(1), weighedQty: 1 },
        { id: lineId(1), weighedQty: 2 },
      ],
    ],
    [
      'non-weighable line substituted',
      [
        { id: lineId(1), weighedQty: 1 },
        { id: lineId(3), weighedQty: 2 },
      ],
    ],
    [
      'tax line substituted',
      [
        { id: lineId(1), weighedQty: 1 },
        { id: lineId(4), weighedQty: 2 },
      ],
    ],
    [
      'productless line substituted',
      [
        { id: lineId(1), weighedQty: 1 },
        { id: lineId(5), weighedQty: 2 },
      ],
    ],
    [
      'another invoice/company line',
      [
        { id: lineId(1), weighedQty: 1 },
        { id: foreignLineId, weighedQty: 2 },
      ],
    ],
    [
      'extra non-required line',
      [...payload().lines, { id: lineId(3), weighedQty: 2 }],
    ],
  ])(
    'rejects %s: only all required line IDs may be supplied',
    async (_name, lines) => {
      const h = build();
      await expect(
        h.service.weigh(
          companyId,
          invoiceId,
          { version: 4, lines: lines },
          actorUserId,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      h.expectNoWeighingWrites();
    },
  );

  it('requires already weighed lines too when a mixed invoice is weighed again', async () => {
    const lines = defaultLines();
    Object.assign(lines[0], {
      weighedQty: decimal('1.001'),
      weighedAt: oldDate,
      weighedByUserId: actorUserId,
    });
    const h = build({ lines });
    await expect(
      h.service.weigh(
        companyId,
        invoiceId,
        {
          version: 4,
          lines: [{ id: lineId(2), weighedQty: 3.125 }],
        },
        actorUserId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    h.expectNoWeighingWrites();
  });

  it.each([false, true])(
    'refuses weighing with no weighable product (empty=%s)',
    async (empty) => {
      const h = build({ lines: empty ? [] : defaultLines().slice(2) });
      await expect(
        h.service.weigh(
          companyId,
          invoiceId,
          {
            version: 4,
            lines: empty ? [] : [{ id: lineId(3), weighedQty: 1 }],
          },
          actorUserId,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      h.expectNoWeighingWrites();
    },
  );

  it('refuses CANCELLED before updating or auditing', async () => {
    const h = build({ status: 'CANCELLED' });
    await expect(
      h.service.weigh(companyId, invoiceId, payload(), actorUserId),
    ).rejects.toMatchObject({ code: 'FIN.INVALID_STATUS', status: 409 });
    h.expectNoWeighingWrites();
  });

  it.each([3, 5, undefined])(
    'refuses stale or missing version %s',
    async (version) => {
      const h = build();
      await expect(
        h.service.weigh(
          companyId,
          invoiceId,
          { ...payload(), version } as WeighInvoiceDto,
          actorUserId,
        ),
      ).rejects.toMatchObject({ code: 'FIN.VERSION_CONFLICT', status: 409 });
      h.expectNoWeighingWrites();
    },
  );

  it('rejects CAS=0 without writing weights or audit', async () => {
    const h = build();
    h.tx.finInvoice.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      h.service.weigh(companyId, invoiceId, payload(), actorUserId),
    ).rejects.toMatchObject({ code: 'FIN.VERSION_CONFLICT' });
    expect(h.tx.finInvoice.updateMany).toHaveBeenCalledWith({
      where: {
        id: invoiceId,
        companyId,
        deletedAt: null,
        version: 4,
        status: 'ISSUED',
      },
      data: { version: { increment: 1 } },
    });
    expect(h.tx.finInvoiceLine.update).not.toHaveBeenCalled();
    expect(h.tx.finInvoice.findFirstOrThrow).not.toHaveBeenCalled();
    expect(h.append).not.toHaveBeenCalled();
    expect(h.transactionCompleted).not.toHaveBeenCalled();
    await expect(
      h.prisma.$transaction.mock.results[0].value,
    ).rejects.toMatchObject({ code: 'FIN.VERSION_CONFLICT' });
    h.expectNoFinancialMutations();
  });

  it('refuses an invoice absent from the active company-scoped read', async () => {
    const h = build();
    h.tx.finInvoice.findFirst.mockResolvedValue(null);
    await expect(
      h.service.weigh(companyId, invoiceId, payload(), actorUserId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(h.tx.finInvoice.findFirst).toHaveBeenCalledWith(sharedRead);
    h.expectNoWeighingWrites();
  });

  it.each(['line', 'product'] as const)(
    'refuses foreign-company %s ownership through the real shared helper',
    async (kind) => {
      const h = build();
      if (kind === 'line') h.existing.lines[0].companyId = otherCompanyId;
      else h.existing.lines[0].product!.companyId = otherCompanyId;
      await expect(
        h.service.weigh(companyId, invoiceId, payload(), actorUserId),
      ).rejects.toBeInstanceOf(ConflictException);
      h.expectNoWeighingWrites();
    },
  );

  it('propagates a line ownership/write failure without auditing or completing the transaction', async () => {
    const h = build();
    const failure = new Error('line no longer belongs to invoice');
    h.tx.finInvoiceLine.update.mockRejectedValueOnce(failure);
    await expect(
      h.service.weigh(companyId, invoiceId, payload(), actorUserId),
    ).rejects.toBe(failure);
    expect(h.tx.finInvoiceLine.update).toHaveBeenCalledTimes(1);
    expect(h.tx.finInvoiceLine.update).toHaveBeenCalledWith({
      where: { id: lineId(2), invoiceId, companyId },
      data: {
        weighedQty: 3.125,
        weighedAt: expect.any(Date),
        weighedByUserId: actorUserId,
      },
    });
    expect(h.tx.finInvoice.findFirstOrThrow).not.toHaveBeenCalled();
    expect(h.append).not.toHaveBeenCalled();
    expect(h.transactionCompleted).not.toHaveBeenCalled();
    await expect(h.prisma.$transaction.mock.results[0].value).rejects.toBe(
      failure,
    );
    h.expectNoFinancialMutations();
  });

  it('rejects the transaction promise if audit storage fails after the weight writes (not a PostgreSQL rollback test)', async () => {
    const h = build();
    const failure = new Error('audit unavailable');
    h.tx.audEvent.create.mockRejectedValue(failure);
    await expect(
      h.service.weigh(companyId, invoiceId, payload(), actorUserId),
    ).rejects.toBe(failure);
    expect(h.tx.finInvoice.updateMany).toHaveBeenCalledTimes(1);
    expect(h.tx.finInvoiceLine.update).toHaveBeenCalledTimes(2);
    expect(h.append).toHaveBeenCalledTimes(1);
    expect(h.append.mock.calls[0][0]).toBe(h.tx);
    await expect(h.prisma.$transaction.mock.results[0].value).rejects.toBe(
      failure,
    );
    expect(h.transactionCompleted).not.toHaveBeenCalled();
    expect(h.prisma.cusCustomer.findMany).not.toHaveBeenCalled();
    // The in-memory delegate above is not transactional; no rollback assertion.
    h.expectNoFinancialMutations();
  });
});

describe('InvoiceService.account weighing gate (real common helper)', () => {
  it.each([false, true])(
    'blocks ordered quantities alone, including already posted=%s',
    async (posted) => {
      const h = build({ posted });
      await expect(
        h.service.account(companyId, invoiceId),
      ).rejects.toMatchObject({
        status: 409,
        response: {
          code: 'FINANCE.INVOICE_WEIGHT_REQUIRED',
          lineIds: [lineId(1), lineId(2)],
        },
      });
      expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledTimes(2);
      expect(h.prisma.finInvoice.findFirst).toHaveBeenNthCalledWith(
        2,
        sharedRead,
      );
      expect(h.prisma.accJournalEntry.findFirst).not.toHaveBeenCalled();
      h.expectNoWeighingWrites();
    },
  );

  it('uses the second common read rather than trusting complete weights in the first read', async () => {
    const h = build();
    const completedLines = h.existing.lines.map((item) => ({
      ...item,
      weighedQty: decimal('1.001'),
      weighedAt: oldDate,
      weighedByUserId: actorUserId,
    }));
    h.prisma.finInvoice.findFirst
      .mockResolvedValueOnce({ ...h.existing, lines: completedLines })
      .mockResolvedValueOnce({
        ...h.existing,
        lines: [completedLines[0], line(2)],
      });
    await expect(h.service.account(companyId, invoiceId)).rejects.toMatchObject(
      {
        response: {
          code: 'FINANCE.INVOICE_WEIGHT_REQUIRED',
          lineIds: [lineId(2)],
        },
      },
    );
    expect(h.prisma.finInvoice.findFirst).toHaveBeenNthCalledWith(
      2,
      sharedRead,
    );
    h.expectNoWeighingWrites();
  });

  it.each(['DRAFT', 'CANCELLED'] as const)(
    'rejects %s even with complete explicit weights',
    async (status) => {
      const h = build({
        status,
        lines: [
          {
            ...line(1),
            weighedQty: decimal('1'),
            weighedAt: oldDate,
            weighedByUserId: actorUserId,
          },
        ],
      });
      await expect(
        h.service.account(companyId, invoiceId),
      ).rejects.toMatchObject({ code: 'FIN.INVALID_STATUS' });
      expect(h.prisma.accJournalEntry.findFirst).not.toHaveBeenCalled();
      h.expectNoWeighingWrites();
    },
  );

  it.each(['DRAFT', 'CANCELLED'] as const)(
    'also rejects %s discovered on the second read',
    async (status) => {
      const h = build();
      h.prisma.finInvoice.findFirst
        .mockResolvedValueOnce(h.existing)
        .mockResolvedValueOnce({ ...h.existing, status });
      await expect(
        h.service.account(companyId, invoiceId),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(h.prisma.accJournalEntry.findFirst).not.toHaveBeenCalled();
      h.expectNoWeighingWrites();
    },
  );

  it.each(['missing', 'foreign line', 'foreign product'] as const)(
    'propagates a %s on the common read before any posting',
    async (kind) => {
      const h = build();
      const invalid = line(1);
      if (kind === 'foreign line') invalid.companyId = otherCompanyId;
      if (kind === 'foreign product')
        invalid.product!.companyId = otherCompanyId;
      h.prisma.finInvoice.findFirst
        .mockResolvedValueOnce(h.existing)
        .mockResolvedValueOnce(
          kind === 'missing' ? null : { ...h.existing, lines: [invalid] },
        );
      await expect(
        h.service.account(companyId, invoiceId),
      ).rejects.toBeInstanceOf(
        kind === 'missing' ? NotFoundException : ConflictException,
      );
      expect(h.prisma.accJournalEntry.findFirst).not.toHaveBeenCalled();
      h.expectNoWeighingWrites();
    },
  );

  it.each([false, true])(
    'allows complete weights or no required products without changing posting amounts (no products=%s)',
    async (noProducts) => {
      const lines = noProducts
        ? defaultLines().slice(2)
        : defaultLines().map((item) => ({
            ...item,
            weighedQty: decimal('999.999'),
            weighedAt: oldDate,
            weighedByUserId: actorUserId,
          }));
      const h = build({ lines });
      const original = JSON.stringify(h.existing);
      const result = await h.service.account(companyId, invoiceId);
      expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledTimes(2);
      expect(h.prisma.finInvoice.findFirst).toHaveBeenNthCalledWith(
        2,
        sharedRead,
      );
      expect(h.financeGl.postInvoiceIssued).toHaveBeenCalledTimes(1);
      expect(h.financeGl.postInvoiceIssued).toHaveBeenCalledWith(companyId, {
        sourceId: expect.any(String),
        invoiceId,
        amount: 325,
        amountHt: 270,
        amountTax: 51.3,
        amountFodec: 2.7,
        amountTimbre: 1,
        entryDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        description: `invoice:${invoiceId}`,
      });
      expect(result.amountTotal).toBe('325.000');
      expect(JSON.stringify(h.existing)).toBe(original);
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
      expect(h.append).not.toHaveBeenCalled();
    },
  );

  it('does not repost an already posted invoice after verifying both complete line weights', async () => {
    const h = build({
      posted: true,
      lines: [1, 2].map((n) => ({
        ...line(n),
        weighedQty: decimal('1.001'),
        weighedAt: oldDate,
        weighedByUserId: actorUserId,
      })),
    });
    h.existing.salesOrderId = null;
    const result = await h.service.account(companyId, invoiceId);
    expect(result.glStatus).toBe('POSTED');
    expect(h.prisma.finInvoice.findFirst).toHaveBeenNthCalledWith(
      2,
      sharedRead,
    );
    expect(
      h.prisma.finInvoice.findFirst.mock.invocationCallOrder[1],
    ).toBeLessThan(
      h.prisma.accJournalEntry.findFirst.mock.invocationCallOrder[0],
    );
    h.expectNoFinancialMutations();
  });
});

describe('WeighInvoiceDto with the existing global ValidationPipe policy', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const parse = (value: unknown): Promise<WeighInvoiceDto> =>
    pipe.transform(value, { type: 'body', metatype: WeighInvoiceDto });

  it.each([0.001, 1.001, 12.345, 999999999999.999])(
    'accepts exactly represented valid precision %s and transforms nested DTOs',
    async (weighedQty) => {
      const result = await parse({
        version: 0,
        lines: [{ id: lineId(1), weighedQty }],
      });
      expect(result).toBeInstanceOf(WeighInvoiceDto);
      expect(result.lines[0]).toBeInstanceOf(WeighInvoiceLineDto);
      expect(result).toEqual({
        version: 0,
        lines: [{ id: lineId(1), weighedQty }],
      });
    },
  );

  it.each([undefined, null, -1, 1.5, '4', NaN, Infinity])(
    'requires a nonnegative integer version, rejects %s',
    async (version) => {
      await expect(parse({ ...payload(), version })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it.each([undefined, null, {}, 'lines', []])(
    'requires a nonempty lines array, rejects %j',
    async (lines) => {
      await expect(parse({ version: 4, lines })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it.each([
    ['missing', undefined],
    ['null', null],
    ['zero', 0],
    ['negative', -1],
    ['NaN', NaN],
    ['infinity', Infinity],
    ['negative infinity', -Infinity],
    ['four decimals', 1.2345],
    ['too small', 0.0001],
    ['overflow', 1000000000000],
    ['numeric string', '1.001'],
    ['boolean', true],
    ['array', [1.001]],
  ] as const)(
    'rejects %s weighedQty in nested validation',
    async (_name, weighedQty) => {
      await expect(
        parse({ version: 4, lines: [{ id: lineId(1), weighedQty }] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each([undefined, null, '', 'not-a-uuid'])(
    'requires a valid line UUID, rejects %s',
    async (id) => {
      await expect(
        parse({ version: 4, lines: [{ id, weighedQty: 1 }] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('rejects duplicate line IDs with different weights', async () => {
    await expect(
      parse({
        version: 4,
        lines: [
          { id: lineId(1), weighedQty: 1 },
          { id: lineId(1), weighedQty: 2 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts two distinct line IDs without requiring or grouping product IDs', async () => {
    await expect(parse(payload())).resolves.toEqual(payload());
  });

  it.each([
    'actorUserId',
    'companyId',
    'status',
    'qty',
    'amountHt',
    'amountTax',
    'amountTotal',
  ])('rejects extra root field %s', async (key) => {
    await expect(
      parse({ ...payload(), [key]: 'forged' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    'weighedAt',
    'weighedByUserId',
    'qty',
    'unitPriceHt',
    'amountHt',
    'amountTax',
    'amountTtc',
    'productId',
    'companyId',
    'invoiceId',
  ])(
    'rejects extra line field %s instead of accepting financial or identity changes',
    async (key) => {
      await expect(
        parse({
          version: 4,
          lines: [{ id: lineId(1), weighedQty: 1, [key]: 'forged' }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('does not let legacy qty replace weighedQty', async () => {
    await expect(
      parse({ version: 4, lines: [{ id: lineId(1), qty: 2.5 }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('FinanceController weigh route (metadata and real PermissionGuard, no HTTP server)', () => {
  function buildRoute(allowed: boolean, authenticated = true) {
    const invoices = {
      weigh: jest.fn().mockResolvedValue({ id: invoiceId, version: 5 }),
    };
    const controller = new FinanceController(
      {} as never,
      invoices as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const permissions = { evaluate: jest.fn().mockResolvedValue(allowed) };
    const guard = new PermissionGuard(new Reflector(), permissions as never);
    const request = {
      user: authenticated ? { id: actorUserId } : undefined,
      tenancy: { companyId },
      headers: { [TENANCY_HEADERS.companyId]: companyId },
      body: {
        ...payload(),
        actorUserId: otherCompanyId,
        companyId: otherCompanyId,
      },
    };
    const context = new ExecutionContextHost(
      [request],
      FinanceController,
      controller.weighInvoice,
    );
    context.setType('http');
    type RouteArgMetadata = {
      index: number;
      pipes: Array<ParseUUIDPipe | typeof ParseUUIDPipe>;
      factory?: (data: unknown, ctx: ExecutionContextHost) => unknown;
    };
    const metadata = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      FinanceController,
      'weighInvoice',
    ) as Record<string, RouteArgMetadata>;
    const args = Object.values(metadata);
    const invoke = async () => {
      if (await guard.canActivate(context)) {
        const tenancy = args.find((arg) => arg.index === 0)!.factory!(
          undefined,
          context,
        );
        const actor = args.find((arg) => arg.index === 3)!.factory!(
          undefined,
          context,
        );
        return controller.weighInvoice(
          tenancy as never,
          invoiceId,
          payload(),
          actor as never,
        );
      }
    };
    return { controller, invoices, permissions, invoke, args };
  }

  it('registers PATCH invoices/:id/weigh with the existing authenticated guard chain and finance.ar.write', () => {
    expect(Reflect.getMetadata(PATH_METADATA, FinanceController)).toBe(
      'api/v1/finance',
    );
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        FinanceController.prototype.weighInvoice,
      ),
    ).toBe('invoices/:id/weigh');
    expect(
      Reflect.getMetadata(
        METHOD_METADATA,
        FinanceController.prototype.weighInvoice,
      ),
    ).toBe(RequestMethod.PATCH);
    expect(Reflect.getMetadata(GUARDS_METADATA, FinanceController)).toEqual([
      SessionGuard,
      ModuleGuard,
      TenancyGuard,
      PermissionGuard,
    ]);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        FinanceController.prototype.weighInvoice,
      ),
    ).toBe(PERMISSION_KEYS.financeArWrite);
    expect(PERMISSION_KEYS.financeArWrite).toBe('finance.ar.write');
    expect(
      Reflect.getMetadata(
        'design:paramtypes',
        FinanceController.prototype,
        'weighInvoice',
      )[2],
    ).toBe(WeighInvoiceDto);
  });

  it('denies finance.ar.write with 403 before calling the service', async () => {
    const h = buildRoute(false);
    await expect(h.invoke()).rejects.toMatchObject({ status: 403 });
    expect(h.permissions.evaluate).toHaveBeenCalledWith(
      actorUserId,
      PERMISSION_KEYS.financeArWrite,
      { companyId, siteId: undefined },
    );
    expect(h.invoices.weigh).not.toHaveBeenCalled();
  });

  it('denies an absent authenticated actor without evaluating permissions or calling the service', async () => {
    const h = buildRoute(true, false);
    await expect(h.invoke()).rejects.toMatchObject({ status: 403 });
    expect(h.permissions.evaluate).not.toHaveBeenCalled();
    expect(h.invoices.weigh).not.toHaveBeenCalled();
  });

  it('forwards tenancy and CurrentUser identity from the actual parameter decorators, not the body', async () => {
    const h = buildRoute(true);
    await expect(h.invoke()).resolves.toEqual({ id: invoiceId, version: 5 });
    expect(h.permissions.evaluate).toHaveBeenCalledWith(
      actorUserId,
      PERMISSION_KEYS.financeArWrite,
      { companyId, siteId: undefined },
    );
    expect(h.invoices.weigh).toHaveBeenCalledWith(
      companyId,
      invoiceId,
      payload(),
      actorUserId,
    );
  });

  it('validates the invoice UUID with the pipe declared on the route', async () => {
    const { args } = buildRoute(true);
    const declared = args.find((arg) => arg.index === 1)!.pipes[0];
    const pipe = typeof declared === 'function' ? new declared() : declared;
    await expect(pipe.transform(invoiceId, { type: 'param' })).resolves.toBe(
      invoiceId,
    );
    await expect(
      pipe.transform('not-a-uuid', { type: 'param' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
