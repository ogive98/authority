import { ConflictException, NotFoundException } from '@nestjs/common';
import { FinInvoiceStatus, Prisma } from '@prisma/client';
import {
  assertInvoiceWeighed,
  invoiceLineHasWeight,
  invoiceLineNeedsWeight,
  readInvoiceWeighing,
} from './invoice-weighing';

const companyId = '11111111-1111-4111-8111-111111111111';
const invoiceId = '22222222-2222-4222-8222-222222222222';
const actorUserId = '33333333-3333-4333-8333-333333333333';
const otherCompanyId = '44444444-4444-4444-8444-444444444444';
const productId = '55555555-5555-4555-8555-555555555555';
const weighedAt = new Date('2026-10-29T10:15:30.000Z');
const decimal = (value: string) => new Prisma.Decimal(value);

function line(n = 1) {
  return {
    id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`,
    invoiceId,
    companyId,
    lineNo: n,
    lineType: 'PRODUCT',
    productId,
    product: { companyId, weighAtInvoicing: true } as {
      companyId: string;
      weighAtInvoicing: boolean;
    } | null,
    qty: decimal('25.125'),
    weighedQty: null as Prisma.Decimal | null,
    weighedAt: null as Date | null,
    weighedByUserId: null as string | null,
  };
}

function weighedLine(n = 1) {
  return {
    ...line(n),
    weighedQty: decimal('1.001'),
    weighedAt,
    weighedByUserId: actorUserId,
  };
}

function build(lines = [line()], status: FinInvoiceStatus = 'ISSUED') {
  const invoice = { id: invoiceId, companyId, status, deletedAt: null, lines };
  const db = {
    finInvoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  return { db, invoice };
}

const scopedRead = {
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

const weightRequired = (lineIds: string[]) => ({
  status: 409,
  response: { code: 'FINANCE.INVOICE_WEIGHT_REQUIRED', lineIds },
});

describe('invoiceLineNeedsWeight / invoiceLineHasWeight', () => {
  it('uses the existing product flag, independently of the ordered quantity', () => {
    const zeroOrderedQty = { ...line(), qty: decimal('0') };
    expect(invoiceLineNeedsWeight(line(), companyId)).toBe(true);
    expect(invoiceLineNeedsWeight(zeroOrderedQty, companyId)).toBe(true);
    expect(invoiceLineHasWeight(line())).toBe(false);
  });

  it.each([
    [
      'non-weighable product',
      { ...line(), product: { companyId, weighAtInvoicing: false } },
    ],
    ['no product', { ...line(), product: null }],
    [
      'foreign product',
      {
        ...line(),
        product: { companyId: otherCompanyId, weighAtInvoicing: true },
      },
    ],
    ['tax line', { ...line(), lineType: 'TAX' }],
  ] as const)('does not require weight for %s', (_name, value) => {
    expect(invoiceLineNeedsWeight(value, companyId)).toBe(false);
  });

  it.each(['0.001', '1.001', '3.125', '999999999999.999'])(
    'recognizes an explicit positive Decimal weight %s with server metadata',
    (value) => {
      expect(
        invoiceLineHasWeight({ ...weighedLine(), weighedQty: decimal(value) }),
      ).toBe(true);
    },
  );

  it.each([
    ['missing quantity', { ...weighedLine(), weighedQty: undefined }],
    ['null quantity', { ...weighedLine(), weighedQty: null }],
    ['zero', { ...weighedLine(), weighedQty: decimal('0') }],
    ['negative', { ...weighedLine(), weighedQty: decimal('-1') }],
    ['NaN', { ...weighedLine(), weighedQty: decimal('NaN') }],
    ['infinity', { ...weighedLine(), weighedQty: decimal('Infinity') }],
    [
      'negative infinity',
      { ...weighedLine(), weighedQty: decimal('-Infinity') },
    ],
    ['missing date', { ...weighedLine(), weighedAt: undefined }],
    ['null date', { ...weighedLine(), weighedAt: null }],
    ['missing actor', { ...weighedLine(), weighedByUserId: undefined }],
    ['null actor', { ...weighedLine(), weighedByUserId: null }],
    ['empty actor', { ...weighedLine(), weighedByUserId: '' }],
    ['ordered quantity only', line()],
  ] as const)('does not treat %s as a completed weighing', (_name, value) => {
    expect(invoiceLineHasWeight(value)).toBe(false);
  });
});

describe('readInvoiceWeighing (real helper, mocked persistence only)', () => {
  it('reads the active company invoice and its ordered lines with the product flag', async () => {
    const { db, invoice } = build();
    await expect(
      readInvoiceWeighing(db as never, companyId, invoiceId),
    ).resolves.toBe(invoice);
    expect(db.finInvoice.findFirst).toHaveBeenCalledTimes(1);
    expect(db.finInvoice.findFirst).toHaveBeenCalledWith(scopedRead);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });

  it('locks the scoped active invoice then its company products before reading', async () => {
    const { db } = build();
    await readInvoiceWeighing(db as never, companyId, invoiceId, true);
    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
    const [invoiceLock, productLock] = db.$queryRaw.mock.calls.map(
      ([sql]) => sql as Prisma.Sql,
    );
    expect(invoiceLock.values).toEqual([invoiceId, companyId]);
    expect(invoiceLock.text.replace(/\s+/g, ' ')).toMatch(
      /SELECT id FROM fin_invoice WHERE id = \$1::uuid AND company_id = \$2::uuid AND deleted_at IS NULL FOR UPDATE/,
    );
    expect(productLock.values).toEqual([invoiceId, companyId, companyId]);
    expect(productLock.text.replace(/\s+/g, ' ')).toMatch(
      /JOIN fin_invoice_line l ON l.product_id = p.id WHERE l.invoice_id = \$1::uuid AND l.company_id = \$2::uuid AND p.company_id = \$3::uuid ORDER BY p.id FOR SHARE OF p/,
    );
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      db.$queryRaw.mock.invocationCallOrder[1],
    );
    expect(db.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
      db.finInvoice.findFirst.mock.invocationCallOrder[0],
    );
    expect(db.finInvoice.findFirst).toHaveBeenCalledWith(scopedRead);
  });

  it.each(['missing', 'deleted', 'other company'])(
    'does not expose a %s invoice',
    async (kind) => {
      const { db, invoice } = build();
      const stored =
        kind === 'missing'
          ? []
          : [
              {
                ...invoice,
                companyId:
                  kind === 'other company' ? otherCompanyId : companyId,
                deletedAt: kind === 'deleted' ? weighedAt : null,
              },
            ];
      db.finInvoice.findFirst.mockImplementation(
        ({ where }: { where: typeof scopedRead.where }) =>
          Promise.resolve(
            stored.find(
              (row) =>
                row.id === where.id &&
                row.companyId === where.companyId &&
                row.deletedAt === where.deletedAt,
            ) ?? null,
          ),
      );
      await expect(
        readInvoiceWeighing(db as never, companyId, invoiceId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.finInvoice.findFirst).toHaveBeenCalledWith(scopedRead);
    },
  );

  it.each(['line', 'product'] as const)(
    'rejects a foreign-company %s even if it would not require a weight',
    async (kind) => {
      const invalid = line();
      invalid.product = { companyId, weighAtInvoicing: false };
      if (kind === 'line') invalid.companyId = otherCompanyId;
      else invalid.product.companyId = otherCompanyId;
      const { db } = build([invalid]);
      await expect(
        readInvoiceWeighing(db as never, companyId, invoiceId),
      ).rejects.toBeInstanceOf(ConflictException);
    },
  );
});

describe('assertInvoiceWeighed (no helper mocks)', () => {
  it.each(['DRAFT', 'CANCELLED'] as const)(
    'requires ISSUED, including a fully weighed %s invoice',
    async (status) => {
      const { db } = build([weighedLine()], status);
      await expect(
        assertInvoiceWeighed(db as never, companyId, invoiceId),
      ).rejects.toMatchObject({
        status: 409,
        message: 'Seule une facture émise peut être comptabilisée ou envoyée.',
      });
    },
  );

  it('blocks an ordered quantity without any explicit weight and lists every missing line ID', async () => {
    const first = line(1);
    const second = line(2);
    const { db } = build([first, second]);
    await expect(
      assertInvoiceWeighed(db as never, companyId, invoiceId),
    ).rejects.toMatchObject(weightRequired([first.id, second.id]));
  });

  it('does not let a weight on one occurrence cover another line of the same product', async () => {
    const first = weighedLine(1);
    const second = line(2);
    expect(first.productId).toBe(second.productId);
    const { db } = build([first, second]);
    await expect(
      assertInvoiceWeighed(db as never, companyId, invoiceId),
    ).rejects.toMatchObject(weightRequired([second.id]));
  });

  it.each([
    [
      'quantity without audit metadata',
      { ...line(), weighedQty: decimal('3.125') },
    ],
    [
      'date and actor without quantity',
      { ...line(), weighedAt, weighedByUserId: actorUserId },
    ],
    ['zero explicit quantity', { ...weighedLine(), weighedQty: decimal('0') }],
    [
      'negative explicit quantity',
      { ...weighedLine(), weighedQty: decimal('-1') },
    ],
    ['NaN explicit quantity', { ...weighedLine(), weighedQty: decimal('NaN') }],
    [
      'infinite explicit quantity',
      { ...weighedLine(), weighedQty: decimal('Infinity') },
    ],
  ] as const)(
    'blocks %s through the real predicate',
    async (_name, invalid) => {
      const { db } = build([invalid]);
      await expect(
        assertInvoiceWeighed(db as never, companyId, invoiceId),
      ).rejects.toMatchObject(weightRequired([invalid.id]));
    },
  );

  it('accepts complete explicit weights and ignores non-weighable, tax and productless lines', async () => {
    const lines = [
      weighedLine(1),
      weighedLine(2),
      { ...line(3), product: { companyId, weighAtInvoicing: false } },
      { ...line(4), lineType: 'TAX' },
      { ...line(5), product: null },
    ];
    const { db } = build(lines);
    const before = JSON.stringify(lines);
    await expect(
      assertInvoiceWeighed(db as never, companyId, invoiceId, true),
    ).resolves.toBeUndefined();
    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(lines)).toBe(before);
  });

  it.each([false, true])(
    'accepts an issued invoice with no weighable product (empty=%s)',
    async (empty) => {
      const { db } = build(
        empty
          ? []
          : [{ ...line(), product: { companyId, weighAtInvoicing: false } }],
      );
      await expect(
        assertInvoiceWeighed(db as never, companyId, invoiceId),
      ).resolves.toBeUndefined();
    },
  );

  it('still rejects missing weight when the invoice is already posted', async () => {
    const { db, invoice } = build();
    db.finInvoice.findFirst.mockResolvedValue({
      ...invoice,
      glStatus: 'POSTED',
    });
    await expect(
      assertInvoiceWeighed(db as never, companyId, invoiceId),
    ).rejects.toMatchObject(weightRequired([invoice.lines[0].id]));
  });

  it('propagates missing invoices and invalid ownership instead of bypassing the shared read', async () => {
    const { db } = build();
    db.finInvoice.findFirst.mockResolvedValueOnce(null);
    await expect(
      assertInvoiceWeighed(db as never, companyId, invoiceId),
    ).rejects.toBeInstanceOf(NotFoundException);
    const foreign = { ...weighedLine(), companyId: otherCompanyId };
    db.finInvoice.findFirst.mockResolvedValueOnce({
      status: 'ISSUED',
      lines: [foreign],
    });
    await expect(
      assertInvoiceWeighed(db as never, companyId, invoiceId),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
