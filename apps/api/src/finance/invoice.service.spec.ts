import { FinInvoiceStatus, Prisma } from '@prisma/client';
import {
  BadRequestException,
  ParseUUIDPipe,
  RequestMethod,
} from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { AuditService } from '../audit/audit.service';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { TENANCY_HEADERS } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { FinanceController } from './finance.controller';
import { InvoiceService } from './invoice.service';

const financeGlStub = {
  postInvoiceIssued: jest.fn().mockResolvedValue({
    outcome: 'posted',
    entryId: 'gl-1',
    number: 'JE-1',
  }),
  reverseInvoiceIssued: jest.fn().mockResolvedValue({
    outcome: 'posted',
    entryId: 'gl-2',
    number: 'JE-2',
  }),
};

describe('InvoiceService expertise surcharges (D093)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';
  const taxCodeId = '33333333-3333-3333-3333-333333333333';

  function build(opts: {
    fodec?: { rateBps: number } | null;
    timbre?: { amountMilli?: number; rateBps?: number } | null;
  }) {
    const prisma: Record<string, unknown> = {
      salOrder: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([{ id: 'so-1' }]),
      },
      cusCustomer: {
        findFirst: jest.fn().mockResolvedValue({
          id: customerId,
          fulfillmentDoc: 'DELIVERY_NOTE',
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: customerId,
            code: 'C1',
            party: { legalName: 'Client Demo' },
          },
        ]),
      },
      finInvoice: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        findFirstOrThrow: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
      finInvoiceLine: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      prdProduct: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      taxCode: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      taxWithholding: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      accJournalEntry: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
    };

    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const tax = {
      resolveRateBps: jest.fn().mockResolvedValue({ rateBps: 1900 }),
      findCodeByCode: jest.fn(),
      resolveStubVat19: jest.fn().mockResolvedValue(taxCodeId),
      calculate: jest.fn().mockResolvedValue({
        decisions: [
          {
            applicable: true,
            kind: 'VAT',
            calculatedAmount: 19,
            rateBps: 1900,
            taxCode: 'TVA19',
            ruleId: taxCodeId,
            source: 'SYSTEM_RULE',
          },
        ],
      }),
      freezeDocumentLines: jest.fn().mockResolvedValue(0),
    };
    const expertise = {
      getFodec: jest.fn().mockResolvedValue(
        opts.fodec
          ? {
              key: 'tax.fodec',
              valueLabel: 'x',
              rateBps: opts.fodec.rateBps,
              amountMilli: null,
              lawRef: 'expert',
              expertValidatedAt: '2026-09-08',
              domain: 'tax',
              label: 'FODEC',
            }
          : null,
      ),
      getTimbre: jest.fn().mockResolvedValue(
        opts.timbre
          ? {
              key: 'tax.timbre',
              valueLabel: 'x',
              rateBps: opts.timbre.rateBps ?? null,
              amountMilli: opts.timbre.amountMilli ?? null,
              lawRef: 'expert',
              expertValidatedAt: '2026-09-08',
              domain: 'tax',
              label: 'Timbre',
            }
          : null,
      ),
    };

    const created = {
      id: 'inv-1',
      companyId,
      number: 'INV-2026-0001',
      customerId,
      status: 'DRAFT',
      salesOrderId: null,
      shipmentId: null,
      fulfillmentDoc: 'DELIVERY_NOTE',
      currency: 'TND',
      amountHt: 100,
      amountTax: 19,
      amountFodec: 0,
      amountTimbre: 0,
      amountTotal: 119,
      dueDate: null,
      issuedAt: null,
      label: null,
      notes: null,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      openItems: [],
      lines: [],
    };

    (prisma.finInvoice as { create: jest.Mock }).create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(created, {
          amountHt: data.amountHt,
          amountTax: data.amountTax,
          amountFodec: data.amountFodec,
          amountTimbre: data.amountTimbre,
          amountTotal: data.amountTotal,
          fulfillmentDoc: data.fulfillmentDoc ?? created.fulfillmentDoc,
        });
        return Promise.resolve(created);
      },
    );
    (
      prisma.finInvoice as { findFirstOrThrow: jest.Mock }
    ).findFirstOrThrow.mockResolvedValue(created);

    const service = new InvoiceService(
      prisma as never,
      outbox as never,
      tax as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      expertise as never,
      { createFromArInvoice: jest.fn() } as never,
      financeGlStub as never,
      { append: jest.fn() } as never,
    );

    return { service, prisma, expertise, created, tax };
  }

  it('does not invent FODEC/timbre when expertise is PENDING', async () => {
    const { service, expertise, created, tax } = build({
      fodec: null,
      timbre: null,
    });

    await service.create(companyId, {
      customerId,
      lines: [
        {
          description: 'Fromage',
          qty: 1,
          unitPriceHt: 100,
          taxCodeId,
        },
      ],
    });

    expect(expertise.getFodec).toHaveBeenCalled();
    expect(Number(created.amountFodec)).toBe(0);
    expect(Number(created.amountTimbre)).toBe(0);
    expect(Number(created.amountTotal)).toBe(119);
    expect(tax.calculate).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({ customerId }),
    );
  });

  it('resolves VAT from product when taxCodeId omitted (D271)', async () => {
    const productId = '44444444-4444-4444-4444-444444444444';
    const { service, prisma, tax } = build({
      fodec: null,
      timbre: null,
    });
    (prisma.prdProduct as { findFirst: jest.Mock }).findFirst.mockResolvedValue(
      {
        id: productId,
      },
    );

    await service.create(companyId, {
      customerId,
      lines: [
        {
          description: 'Fromage',
          qty: 1,
          unitPriceHt: 100,
          productId,
        },
      ],
    });

    expect(tax.calculate).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            productId,
            taxCodeId: undefined,
          }),
        ],
      }),
    );
  });

  it('passes productId to tax.calculate when provided', async () => {
    const productId = '44444444-4444-4444-4444-444444444444';
    const { service, prisma, tax } = build({
      fodec: null,
      timbre: null,
    });
    (prisma.prdProduct as { findFirst: jest.Mock }).findFirst.mockResolvedValue(
      {
        id: productId,
      },
    );

    await service.create(companyId, {
      customerId,
      lines: [
        {
          description: 'Fromage',
          qty: 1,
          unitPriceHt: 100,
          taxCodeId,
          productId,
        },
      ],
    });

    expect(tax.calculate).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        customerId,
        lines: [expect.objectContaining({ productId, taxCodeId })],
      }),
    );
  });

  it('applies FODEC rateBps on HT when VALIDATED', async () => {
    const { service, created } = build({ fodec: { rateBps: 100 } });

    await service.create(companyId, {
      customerId,
      lines: [
        {
          description: 'Fromage',
          qty: 1,
          unitPriceHt: 100,
          taxCodeId,
        },
      ],
    });

    expect(Number(created.amountFodec)).toBe(1);
    expect(Number(created.amountTotal)).toBe(120);
  });

  it('applies timbre millimes when VALIDATED', async () => {
    const { service, created } = build({
      timbre: { amountMilli: 1000 },
    });

    await service.create(companyId, {
      customerId,
      lines: [
        {
          description: 'Fromage',
          qty: 1,
          unitPriceHt: 100,
          taxCodeId,
        },
      ],
    });

    expect(Number(created.amountTimbre)).toBe(1);
    expect(Number(created.amountTotal)).toBe(120);
  });

  it('inherits customer fulfillmentDoc and allows override (title only)', async () => {
    const { service, prisma, created } = build({ fodec: null, timbre: null });
    await service.create(companyId, {
      customerId,
      lines: [
        {
          description: 'Fromage',
          qty: 1,
          unitPriceHt: 100,
          taxCodeId,
        },
      ],
    });
    expect(created.fulfillmentDoc).toBe('DELIVERY_NOTE');

    await service.create(companyId, {
      customerId,
      fulfillmentDoc: 'INVOICE',
      lines: [
        {
          description: 'Fromage',
          qty: 1,
          unitPriceHt: 100,
          taxCodeId,
        },
      ],
    });
    expect(created.fulfillmentDoc).toBe('INVOICE');
    expect(
      (prisma.finInvoice as { create: jest.Mock }).create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ fulfillmentDoc: 'INVOICE' }),
      }),
    );
  });
});

describe('InvoiceService.cancel (D183)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const invoiceId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const openItemId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  it('cancels ISSUED invoice, closes open AR, emits cancelled', async () => {
    const invoice = {
      id: invoiceId,
      companyId,
      number: 'INV-1',
      customerId: '22222222-2222-2222-2222-222222222222',
      status: 'ISSUED',
      amountHt: { toString: () => '100' },
      amountTax: { toString: () => '19' },
      amountTotal: { toString: () => '119' },
      amountFodec: 0,
      amountTimbre: 0,
      salesOrderId: null,
      shipmentId: null,
      fulfillmentDoc: 'DELIVERY_NOTE',
      currency: 'TND',
      dueDate: null,
      issuedAt: new Date(),
      label: null,
      notes: null,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      openItems: [{ id: openItemId }],
      lines: [],
    };
    const prisma: Record<string, unknown> = {
      salOrder: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([{ id: 'so-1' }]),
      },
      finInvoice: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ ...invoice, status: 'ISSUED' }),
        update: jest.fn().mockResolvedValue(null),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          ...invoice,
          status: 'CANCELLED',
          openItems: [],
        }),
      },
      finOpenItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: openItemId,
          status: 'OPEN',
          amountOpen: 119,
          amountTotal: 119,
        }),
        update: jest.fn().mockResolvedValue(null),
      },
      finPromiseToPay: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      accJournalEntry: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      taxWithholding: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const service = new InvoiceService(
      prisma as never,
      outbox as never,
      {} as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      financeGlStub as never,
      { append: jest.fn() } as never,
    );

    const dto = await service.cancel(companyId, invoiceId);
    expect(dto.status).toBe('CANCELLED');
    expect(
      (prisma.finOpenItem as { update: jest.Mock }).update,
    ).toHaveBeenCalled();
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        eventType: 'finance.invoice.cancelled.v1',
        payloadJson: expect.objectContaining({ invoiceId }),
      }),
    );
  });

  it('rejects cancel when AR is partially allocated', async () => {
    const prisma: Record<string, unknown> = {
      salOrder: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([{ id: 'so-1' }]),
      },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({
          id: invoiceId,
          companyId,
          status: 'ISSUED',
          number: 'INV-1',
          customerId: 'c1',
          amountHt: 100,
          amountTax: 19,
          amountTotal: 119,
        }),
      },
      finOpenItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: openItemId,
          status: 'PARTIAL',
          amountOpen: 50,
          amountTotal: 119,
        }),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
    };
    const service = new InvoiceService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      {} as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      financeGlStub as never,
      { append: jest.fn() } as never,
    );
    await expect(service.cancel(companyId, invoiceId)).rejects.toMatchObject({
      code: 'FIN.INVALID_STATUS',
    });
  });
});

describe('InvoiceService issue (D336)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const invoiceId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const customerId = '22222222-2222-2222-2222-222222222222';

  function buildIssue(status: 'DRAFT' | 'ISSUED') {
    const invoice = {
      id: invoiceId,
      companyId,
      number: 'INV-2026-0042',
      customerId,
      status,
      amountHt: 100,
      amountTax: 19,
      amountFodec: 1,
      amountTimbre: 1.5,
      amountTotal: 121.5,
      salesOrderId: null,
      shipmentId: null,
      fulfillmentDoc: 'DELIVERY_NOTE',
      currency: 'TND',
      dueDate: null,
      issuedAt: null,
      label: null,
      notes: null,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      openItems: [],
      lines: [],
    };
    const prisma: Record<string, unknown> = {
      salOrder: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([{ id: 'so-1' }]),
      },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(invoice),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          ...invoice,
          status: 'ISSUED',
          issuedAt: new Date(),
          version: 1,
        }),
      },
      finInvoiceLine: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      finOpenItem: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({
          id: 'oi-1',
          number: 'FIN-2026-0001',
          customerId,
          amountTotal: 121.5,
        }),
      },
      cusFiscalProfile: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      taxWithholding: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      accJournalEntry: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const tax = { freezeDocumentLines: jest.fn().mockResolvedValue(0) };
    const service = new InvoiceService(
      prisma as never,
      outbox as never,
      tax as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      { createFromArInvoice: jest.fn() } as never,
      financeGlStub as never,
      { append: jest.fn() } as never,
    );
    return { prisma, outbox, service, tax };
  }

  it('emits INVOICE_ISSUED payload with FODEC/timbre as-recorded', async () => {
    const { prisma, outbox, service } = buildIssue('DRAFT');
    const dto = await service.issue(companyId, invoiceId);
    expect(dto.status).toBe('ISSUED');
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        eventType: 'finance.invoice.issued.v1',
        payloadJson: expect.objectContaining({
          invoiceId,
          amountFodec: '1',
          amountTimbre: '1.5',
          amountTotal: '121.5',
        }),
      }),
    );
  });

  it('is idempotent — already ISSUED re-reads without re-emitting', async () => {
    const { prisma, outbox, service, tax } = buildIssue('ISSUED');
    const dto = await service.issue(companyId, invoiceId);
    expect(dto.status).toBe('ISSUED');
    expect(outbox.enqueue).not.toHaveBeenCalled();
    expect(
      (prisma.finInvoice as { updateMany: jest.Mock }).updateMany,
    ).not.toHaveBeenCalled();
    expect(tax.freezeDocumentLines).not.toHaveBeenCalled();
  });

  it('recrée une créance quand l’ancienne porte une facture annulée (remplacement)', async () => {
    const { prisma, service } = buildIssue('DRAFT');
    const finInvoice = prisma.finInvoice as {
      findFirst: jest.Mock;
      findFirstOrThrow: jest.Mock;
    };
    const fixture = await finInvoice.findFirst({});
    finInvoice.findFirst
      .mockResolvedValueOnce(fixture) // lecture de la facture DRAFT
      .mockResolvedValueOnce({ status: 'CANCELLED' }) // porteuse de l'ancienne AR
      .mockResolvedValue(fixture);
    finInvoice.findFirstOrThrow.mockResolvedValue({
      ...fixture,
      salesOrderId: 'so-1',
      status: 'ISSUED',
      issuedAt: new Date(),
      version: 1,
    });

    (prisma.finOpenItem as { findFirst: jest.Mock }).findFirst
      .mockResolvedValueOnce({ id: 'oi-old', invoiceId: 'inv-old' })
      .mockResolvedValueOnce(null);

    await service.issue(companyId, invoiceId);

    expect(
      (prisma.finOpenItem as { create: jest.Mock }).create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ invoiceId }),
      }),
    );
  });

  it('rejects the issue transaction on an edit/issue race, including the freeze', async () => {
    const { prisma, outbox, service, tax } = buildIssue('DRAFT');
    const invoices = prisma.finInvoice as {
      updateMany: jest.Mock;
      findFirstOrThrow: jest.Mock;
    };
    invoices.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.issue(companyId, invoiceId)).rejects.toMatchObject({
      code: 'FIN.VERSION_CONFLICT',
    });
    expect(invoices.updateMany).toHaveBeenCalledWith({
      where: {
        id: invoiceId,
        companyId,
        version: 0,
        status: 'DRAFT',
        deletedAt: null,
      },
      data: {
        status: 'ISSUED',
        issuedAt: expect.any(Date),
        version: { increment: 1 },
      },
    });
    expect(tax.freezeDocumentLines).toHaveBeenCalledWith(
      prisma,
      companyId,
      expect.objectContaining({ sourceId: invoiceId }),
    );
    await expect(
      (prisma.$transaction as jest.Mock).mock.results[0].value,
    ).rejects.toMatchObject({ code: 'FIN.VERSION_CONFLICT' });
    expect(invoices.findFirstOrThrow).not.toHaveBeenCalled();
    expect(
      (prisma.finOpenItem as { create: jest.Mock }).create,
    ).not.toHaveBeenCalled();
    expect(
      (prisma.salOrder as { updateMany: jest.Mock }).updateMany,
    ).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('refuse la modification d’une facture ISSUED — figée (D336)', async () => {
    const prisma: Record<string, unknown> = {
      salOrder: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([{ id: 'so-1' }]),
      },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({
          id: invoiceId,
          companyId,
          status: 'ISSUED',
          lines: [],
        }),
      },
      $transaction: jest.fn(),
    };
    const service = new InvoiceService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      {} as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      financeGlStub as never,
      { append: jest.fn() } as never,
    );
    await expect(
      service.update(
        companyId,
        invoiceId,
        {
          version: 1,
          label: 'retouche interdite',
        },
        '33333333-3333-4333-8333-333333333333',
      ),
    ).rejects.toMatchObject({
      code: 'FIN.INVALID_STATUS',
    });
  });
});

describe('InvoiceService D342 — GL, comptabilisation, suppression', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';
  const invoiceId = '99999999-9999-9999-9999-999999999999';

  function invoiceRow(status: string) {
    return {
      id: invoiceId,
      companyId,
      number: 'INV-2026-0009',
      customerId,
      status,
      salesOrderId: null,
      shipmentId: null,
      fulfillmentDoc: 'DELIVERY_NOTE',
      currency: 'TND',
      amountHt: 100,
      amountTax: 19,
      amountFodec: 0,
      amountTimbre: 0,
      amountTotal: 119,
      dueDate: null,
      issuedAt: new Date(),
      label: null,
      notes: null,
      pdfDocumentId: null,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      openItems: [],
      lines: [],
    };
  }

  function build(opts: {
    status: string;
    glEntries?: Array<{ description: string; status: string }>;
    postedEntry?: { id: string } | null;
  }) {
    const row = invoiceRow(opts.status);
    const prisma: Record<string, unknown> = {
      salOrder: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([{ id: 'so-1' }]),
      },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(row),
        findMany: jest.fn().mockResolvedValue([row]),
        update: jest.fn().mockResolvedValue(null),
      },
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      taxWithholding: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      accJournalEntry: {
        findMany: jest.fn().mockResolvedValue(opts.glEntries ?? []),
        findFirst: jest.fn().mockResolvedValue(opts.postedEntry ?? null),
      },
    };
    const financeGl = {
      postInvoiceIssued: jest.fn().mockResolvedValue({
        outcome: 'posted',
        entryId: 'entry-1',
        number: 'JE-2026-0001',
      }),
    };
    const service = new InvoiceService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      {} as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      { createFromArInvoice: jest.fn() } as never,
      financeGl as never,
      { append: jest.fn() } as never,
    );
    return { service, prisma, financeGl };
  }

  it('comptabilise une facture émise non postée', async () => {
    const { service, financeGl } = build({ status: 'ISSUED' });

    await service.account(companyId, invoiceId);

    expect(financeGl.postInvoiceIssued).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        invoiceId,
        amount: 119,
        amountHt: 100,
        amountTax: 19,
        description: `invoice:${invoiceId}`,
      }),
    );
  });

  it('ne recomptabilise pas une facture déjà postée', async () => {
    const { service, financeGl } = build({
      status: 'ISSUED',
      postedEntry: { id: 'entry-1' },
      glEntries: [{ description: `invoice:${invoiceId}`, status: 'POSTED' }],
    });

    const dto = await service.account(companyId, invoiceId);

    expect(financeGl.postInvoiceIssued).not.toHaveBeenCalled();
    expect(dto.glStatus).toBe('POSTED');
  });

  it('refuse de comptabiliser un brouillon', async () => {
    const { service, financeGl } = build({ status: 'DRAFT' });

    await expect(service.account(companyId, invoiceId)).rejects.toMatchObject({
      code: 'FIN.INVALID_STATUS',
    });
    expect(financeGl.postInvoiceIssued).not.toHaveBeenCalled();
  });

  it('expose glStatus REVERSED après décomptabilisation', async () => {
    const { service } = build({
      status: 'ISSUED',
      glEntries: [{ description: `invoice:${invoiceId}`, status: 'REVERSED' }],
    });

    const res = await service.list(companyId);

    expect(res.items[0]?.glStatus).toBe('REVERSED');
  });

  it('filtre les factures par livreur via la commande d’origine', async () => {
    const { service, prisma } = build({ status: 'DRAFT' });

    await service.list(companyId, { driverId: 'drv-1' });

    expect(
      (prisma.salOrder as { findMany: jest.Mock }).findMany,
    ).toHaveBeenCalledWith({
      where: { companyId, preferredDriverId: 'drv-1', deletedAt: null },
      select: { id: true },
    });
    expect(
      (prisma.finInvoice as { findMany: jest.Mock }).findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId,
          salesOrderId: { in: ['so-1'] },
        }),
      }),
    );
  });

  it('supprime doucement un brouillon', async () => {
    const { service, prisma } = build({ status: 'DRAFT' });

    await service.remove(companyId, invoiceId);

    expect(
      (prisma.finInvoice as { update: jest.Mock }).update,
    ).toHaveBeenCalledWith({
      where: { id: invoiceId },
      data: { deletedAt: expect.any(Date), version: { increment: 1 } },
    });
  });

  it('refuse de supprimer une facture émise', async () => {
    const { service, prisma } = build({ status: 'ISSUED' });

    await expect(service.remove(companyId, invoiceId)).rejects.toMatchObject({
      code: 'FIN.INVALID_STATUS',
    });
    expect(
      (prisma.finInvoice as { update: jest.Mock }).update,
    ).not.toHaveBeenCalled();
  });
});

describe('FinanceController invoice routes (real permission guard, no server)', () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const invoiceId = '22222222-2222-4222-8222-222222222222';
  const actorUserId = '33333333-3333-4333-8333-333333333333';
  const cursor = '44444444-4444-4444-8444-444444444444';
  function build(allowed: boolean, authenticated = true) {
    const invoices = {
      listHistory: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
      update: jest.fn(),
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
    };
    const context = new ExecutionContextHost(
      [request],
      FinanceController,
      controller.listInvoiceHistory,
    );
    context.setType('http');
    const invoke = async () => {
      if (await guard.canActivate(context)) {
        return controller.listInvoiceHistory(
          request.tenancy,
          invoiceId,
          cursor,
        );
      }
    };
    return {
      controller,
      invoices,
      permissions,
      request,
      context,
      guard,
      invoke,
    };
  }

  it('registers GET history under the existing authenticated finance guard chain', () => {
    expect(Reflect.getMetadata(PATH_METADATA, FinanceController)).toBe(
      'api/v1/finance',
    );
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        FinanceController.prototype.listInvoiceHistory,
      ),
    ).toBe('invoices/:id/history');
    expect(
      Reflect.getMetadata(
        METHOD_METADATA,
        FinanceController.prototype.listInvoiceHistory,
      ),
    ).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata(GUARDS_METADATA, FinanceController)).toEqual([
      SessionGuard,
      ModuleGuard,
      TenancyGuard,
      PermissionGuard,
    ]);
  });

  it('denies history with 403 when financeArRead is refused', async () => {
    const { invoke, permissions, invoices } = build(false);
    await expect(invoke()).rejects.toMatchObject({ status: 403 });
    expect(permissions.evaluate).toHaveBeenCalledWith(
      actorUserId,
      PERMISSION_KEYS.financeArRead,
      { companyId, siteId: undefined },
    );
    expect(invoices.listHistory).not.toHaveBeenCalled();
  });

  it('denies history without an authenticated actor', async () => {
    const { invoke, permissions, invoices } = build(true, false);
    await expect(invoke()).rejects.toMatchObject({ status: 403 });
    expect(permissions.evaluate).not.toHaveBeenCalled();
    expect(invoices.listHistory).not.toHaveBeenCalled();
  });

  it('allows financeArRead and forwards the tenancy, invoice and cursor', async () => {
    const { invoke, invoices, permissions } = build(true);
    await expect(invoke()).resolves.toEqual({ items: [], nextCursor: null });
    expect(permissions.evaluate).toHaveBeenCalledWith(
      actorUserId,
      PERMISSION_KEYS.financeArRead,
      { companyId, siteId: undefined },
    );
    expect(invoices.listHistory).toHaveBeenCalledWith(
      companyId,
      invoiceId,
      cursor,
    );
  });

  it('validates the route UUID and optional cursor using the actual declared pipes', async () => {
    const args = Object.values<{
      index: number;
      pipes: Array<ParseUUIDPipe | typeof ParseUUIDPipe>;
    }>(
      Reflect.getMetadata(
        ROUTE_ARGS_METADATA,
        FinanceController,
        'listInvoiceHistory',
      ),
    );
    const pipeAt = (index: number) => {
      const declared = args.find((arg) => arg.index === index)!.pipes[0];
      return typeof declared === 'function' ? new declared() : declared;
    };
    const idPipe = pipeAt(1);
    const cursorPipe = pipeAt(2);
    await expect(idPipe.transform(invoiceId, { type: 'param' })).resolves.toBe(
      invoiceId,
    );
    await expect(
      idPipe.transform('not-uuid', { type: 'param' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      cursorPipe.transform(undefined as never, { type: 'query' }),
    ).resolves.toBeUndefined();
    await expect(cursorPipe.transform(cursor, { type: 'query' })).resolves.toBe(
      cursor,
    );
    for (const value of ['', 'not-uuid', [cursor, cursor]]) {
      await expect(
        cursorPipe.transform(value as never, { type: 'query' }),
      ).rejects.toMatchObject({ status: 400 });
    }
  });

  it('takes PATCH actor from CurrentUser and still requires financeArWrite', async () => {
    const { controller, invoices, request, guard, permissions } = build(true);
    const context = new ExecutionContextHost(
      [request],
      FinanceController,
      controller.updateInvoice,
    );
    context.setType('http');
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(permissions.evaluate).toHaveBeenCalledWith(
      actorUserId,
      PERMISSION_KEYS.financeArWrite,
      { companyId, siteId: undefined },
    );
    const args = Object.values<{
      index: number;
      factory?: (data: unknown, ctx: ExecutionContextHost) => unknown;
    }>(
      Reflect.getMetadata(
        ROUTE_ARGS_METADATA,
        FinanceController,
        'updateInvoice',
      ),
    );
    const actor = args.find((arg) => arg.index === 3)!.factory!(
      undefined,
      context,
    );
    const dto = { version: 4, label: 'Après' };
    void controller.updateInvoice(
      request.tenancy,
      invoiceId,
      dto,
      actor as never,
    );
    expect(invoices.update).toHaveBeenCalledWith(
      companyId,
      invoiceId,
      dto,
      actorUserId,
    );
  });
});

describe('InvoiceService listHistory', () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const invoiceId = '22222222-2222-4222-8222-222222222222';
  const actorUserId = '33333333-3333-4333-8333-333333333333';
  const unknownActor = '44444444-4444-4444-8444-444444444444';
  const eventId = (n: number) =>
    `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
  const scope = {
    companyId,
    entityId: invoiceId,
    entityType: 'fin_invoice',
    action: 'finance.invoice.updated',
  };
  function event(n: number) {
    return {
      ...scope,
      id: eventId(n),
      occurredAt: new Date('2026-10-26T12:00:00Z'),
      actorUserId: n === 25 ? null : n === 24 ? unknownActor : actorUserId,
      beforeJson: { label: 'Avant', version: '4', 'lines.1.qty': '2.5' },
      afterJson: { label: 'Après', version: '5', 'lines.1.qty': '3.125' },
    };
  }

  function build() {
    const events = Array.from({ length: 25 }, (_, i) => event(i + 1));
    // Timestamp order must win over UUID order; identical timestamps use the UUID tie-breaker.
    events[24].occurredAt = new Date('2026-10-25T12:00:00Z');
    const foreignEvents = [
      { ...event(101), companyId: 'other-company' },
      { ...event(102), entityId: 'other-invoice' },
      { ...event(103), entityType: 'sal_order' },
      { ...event(104), action: 'finance.invoice.issued' },
    ];
    events.push(...foreignEvents);
    const matches = (
      row: ReturnType<typeof event>,
      where: Record<string, unknown>,
    ) =>
      Object.entries(where).every(
        ([key, value]) => row[key as keyof typeof row] === value,
      );
    const prisma = {
      finInvoice: { findFirst: jest.fn().mockResolvedValue({ id: invoiceId }) },
      audEvent: {
        findFirst: jest.fn(
          async ({ where }: { where: Record<string, unknown> }) =>
            events.find((row) => matches(row, where)) ?? null,
        ),
        findMany: jest.fn(
          async (query: {
            where: Record<string, unknown>;
            cursor?: { id: string };
            skip?: number;
            take: number;
          }) => {
            const sorted = events
              .filter((row) => matches(row, query.where))
              .sort(
                (a, b) =>
                  b.occurredAt.getTime() - a.occurredAt.getTime() ||
                  b.id.localeCompare(a.id),
              );
            const start = query.cursor
              ? sorted.findIndex((row) => row.id === query.cursor!.id) +
                (query.skip ?? 0)
              : 0;
            return sorted.slice(start, start + query.take);
          },
        ),
      },
      iamUser: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: actorUserId, displayName: 'Amel' }]),
      },
    };
    const service = new InvoiceService(
      prisma as never,
      {} as never,
      {} as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    return { service, prisma, events, foreignEvents };
  }

  it('scopes events, paginates 20 with a stable timestamp/UUID keyset and fetches actor names once per page', async () => {
    const { service, prisma, events } = build();
    const first = await service.listHistory(companyId, invoiceId);
    expect(prisma.finInvoice.findFirst).toHaveBeenCalledWith({
      where: { id: invoiceId, companyId, deletedAt: null },
      select: { id: true },
    });
    expect(prisma.audEvent.findMany).toHaveBeenCalledWith({
      where: scope,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: 21,
      select: {
        id: true,
        occurredAt: true,
        actorUserId: true,
        beforeJson: true,
        afterJson: true,
      },
    });
    expect(first.items.map((row) => row.id)).toEqual(
      Array.from({ length: 20 }, (_, i) => eventId(24 - i)),
    );
    expect(first.nextCursor).toBe(eventId(5));
    expect(first.items[0]).toEqual({
      id: eventId(24),
      occurredAt: '2026-10-26T12:00:00.000Z',
      actorUserId: unknownActor,
      actorName: null,
      before: event(24).beforeJson,
      after: event(24).afterJson,
    });
    expect(first.items[1].actorName).toBe('Amel');
    expect(prisma.iamUser.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.iamUser.findMany).toHaveBeenCalledWith({
      where: { id: { in: [unknownActor, actorUserId] } },
      select: { id: true, displayName: true },
    });

    events.push(event(30)); // Newer event between pages must not shift the continuation.
    const second = await service.listHistory(
      companyId,
      invoiceId,
      first.nextCursor!,
    );
    expect(prisma.audEvent.findFirst).toHaveBeenCalledWith({
      where: { ...scope, id: first.nextCursor },
      select: { id: true },
    });
    expect(prisma.audEvent.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: scope,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        cursor: { id: first.nextCursor },
        skip: 1,
        take: 21,
      }),
    );
    expect(second.items.map((row) => row.id)).toEqual(
      [4, 3, 2, 1, 25].map(eventId),
    );
    expect(second.nextCursor).toBeNull();
    expect(second.items[4]).toMatchObject({
      actorUserId: null,
      actorName: null,
    });
    expect(
      new Set([...first.items, ...second.items].map((row) => row.id)).size,
    ).toBe(25);
  });

  it.each([101, 102, 103, 104, 999])(
    'rejects a foreign or unknown cursor %s without reading a page',
    async (n) => {
      const { service, prisma } = build();
      await expect(
        service.listHistory(companyId, invoiceId, eventId(n)),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.audEvent.findMany).not.toHaveBeenCalled();
      expect(prisma.iamUser.findMany).not.toHaveBeenCalled();
    },
  );

  it('does not expose history for a missing, deleted or other-company invoice', async () => {
    const { service, prisma } = build();
    prisma.finInvoice.findFirst.mockResolvedValue(null);
    await expect(
      service.listHistory(companyId, invoiceId, eventId(1)),
    ).rejects.toMatchObject({ code: 'FIN.INVOICE_NOT_FOUND' });
    expect(prisma.audEvent.findFirst).not.toHaveBeenCalled();
    expect(prisma.audEvent.findMany).not.toHaveBeenCalled();
    expect(prisma.iamUser.findMany).not.toHaveBeenCalled();
  });

  it('returns an empty journal without inventing past events or loading users', async () => {
    const { service, prisma, events } = build();
    events.splice(0);
    expect(await service.listHistory(companyId, invoiceId)).toEqual({
      items: [],
      nextCursor: null,
    });
    expect(prisma.iamUser.findMany).not.toHaveBeenCalled();
  });

  it('returns only allowlisted string/null snapshots, including null optional line values', async () => {
    const { service, prisma } = build();
    prisma.audEvent.findMany.mockResolvedValue([
      {
        ...event(1),
        actorUserId: null,
        beforeJson: null,
        afterJson: {
          label: 'Après',
          notes: null,
          'lines.1.qty': '2.5',
          'lines.1.uom': null,
          'lines.1.discountPct': null,
          passwordHash: 'secret',
          'lines.1.id': 'technical-id',
          'lines.1.token': 'secret',
          'lines.1.product': { password: 'secret' },
          amountHt: 12,
          version: { invalid: true },
        },
      },
    ] as never);
    expect(await service.listHistory(companyId, invoiceId)).toEqual({
      items: [
        {
          id: eventId(1),
          occurredAt: '2026-10-26T12:00:00.000Z',
          actorUserId: null,
          actorName: null,
          before: {},
          after: {
            label: 'Après',
            notes: null,
            'lines.1.qty': '2.5',
            'lines.1.uom': null,
            'lines.1.discountPct': null,
          },
        },
      ],
      nextCursor: null,
    });
    expect(prisma.iamUser.findMany).not.toHaveBeenCalled();
  });

  it('does not produce another cursor when exactly 20 events remain', async () => {
    const { service, events } = build();
    events.splice(20);
    const page = await service.listHistory(companyId, invoiceId);
    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).toBeNull();
  });
});

describe('InvoiceService update audit', () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const invoiceId = '22222222-2222-4222-8222-222222222222';
  const actorUserId = '33333333-3333-4333-8333-333333333333';
  const taxCodeId = '44444444-4444-4444-8444-444444444444';
  const productId = '55555555-5555-4555-8555-555555555555';
  const decimal = (value: string) => new Prisma.Decimal(value);

  function build(status: FinInvoiceStatus = 'DRAFT') {
    const existing = {
      id: invoiceId,
      companyId,
      customerId: 'customer',
      number: 'INV-2026-0042',
      status,
      currency: 'TND',
      fulfillmentDoc: 'DELIVERY_NOTE',
      label: 'Avant',
      notes: 'Note initiale',
      dueDate: new Date('2026-11-01T00:00:00Z'),
      amountHt: decimal('90'),
      amountTax: decimal('17.1'),
      amountFodec: decimal('0'),
      amountTimbre: decimal('0'),
      amountTotal: decimal('107.1'),
      version: 4,
      salesOrderId: null,
      shipmentId: null,
      issuedAt: null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      openItems: [],
      pdfDocumentId: 'private-document',
      passwordHash: 'must-not-be-copied',
      lines: [
        {
          id: 'technical-old-line',
          lineNo: 3,
          lineType: 'PRODUCT',
          description: 'Fromage',
          qty: decimal('2.500'),
          unitPriceHt: decimal('40.000'),
          taxCodeId,
          productId,
          uom: 'kg',
          lot: 'LOT-A',
          discountPct: decimal('10.00'),
          amountHt: decimal('90'),
          amountTax: decimal('17.1'),
          amountTtc: decimal('107.1'),
          invoiceId,
          companyId,
          internalSecret: 'excluded',
        },
      ],
    };
    const persisted = {
      ...existing,
      version: 5,
      currency: 'EUR',
      fulfillmentDoc: 'INVOICE',
      label: 'Après',
      notes: null,
      dueDate: null,
    };
    const tx = {
      finInvoice: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirstOrThrow: jest.fn().mockResolvedValue(persisted),
      },
      finInvoiceLine: { deleteMany: jest.fn(), createMany: jest.fn() },
      audEvent: { create: jest.fn().mockResolvedValue({ id: 'audit-event' }) },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ seq: 0n, hash: '' }]),
    };
    const committed = jest.fn();
    const prisma = {
      finInvoice: { findFirst: jest.fn().mockResolvedValue(existing) },
      audEvent: { create: jest.fn() },
      prdProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: productId, uom: 'kg' }),
      },
      cusCustomer: { findMany: jest.fn().mockResolvedValue([]) },
      accJournalEntry: { findMany: jest.fn().mockResolvedValue([]) },
      taxWithholding: { findFirst: jest.fn().mockResolvedValue(null) },
      taxCode: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(
        async (fn: (client: typeof tx) => Promise<unknown>) => {
          const result = await fn(tx);
          committed();
          return result;
        },
      ),
    };
    const audit = new AuditService(prisma as never);
    const append = jest.spyOn(audit, 'append');
    const outbox = { enqueue: jest.fn() };
    const service = new InvoiceService(
      prisma as never,
      outbox as never,
      {
        calculate: jest.fn().mockResolvedValue({
          decisions: [
            {
              kind: 'VAT',
              applicable: true,
              calculatedAmount: 6.597,
              ruleId: taxCodeId,
            },
          ],
        }),
      } as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {
        getFodec: jest.fn().mockResolvedValue(null),
        getTimbre: jest.fn().mockResolvedValue(null),
      } as never,
      {} as never,
      {} as never,
      audit,
    );
    return {
      service,
      prisma,
      tx,
      append,
      committed,
      existing,
      persisted,
      outbox,
    };
  }

  it('audits metadata from the persisted row, with actor, whitelist and unchanged decimal lines in the same transaction', async () => {
    const { service, prisma, tx, append, committed, outbox } = build();
    const result = await service.update(
      companyId,
      invoiceId,
      {
        version: 4,
        currency: ' eur ',
        fulfillmentDoc: 'INVOICE',
        label: ' Après ',
        notes: '  ',
        dueDate: null,
      },
      actorUserId,
    );

    expect(result.version).toBe(5);
    expect(prisma.finInvoice.findFirst).toHaveBeenCalledWith({
      where: { id: invoiceId, companyId, deletedAt: null },
      include: { lines: { orderBy: { lineNo: 'asc' } } },
    });
    expect(tx.finInvoice.updateMany).toHaveBeenCalledWith({
      where: {
        id: invoiceId,
        companyId,
        deletedAt: null,
        version: 4,
        status: 'DRAFT',
      },
      data: expect.objectContaining({
        currency: 'EUR',
        label: 'Après',
        notes: null,
        dueDate: null,
        version: { increment: 1 },
      }),
    });
    const before = {
      number: 'INV-2026-0042',
      status: 'DRAFT',
      currency: 'TND',
      fulfillmentDoc: 'DELIVERY_NOTE',
      label: 'Avant',
      notes: 'Note initiale',
      dueDate: '2026-11-01T00:00:00.000Z',
      amountHt: '90',
      amountTax: '17.1',
      amountFodec: '0',
      amountTimbre: '0',
      amountTotal: '107.1',
      version: '4',
      'lines.3.description': 'Fromage',
      'lines.3.qty': '2.5',
      'lines.3.weighedQty': null,
      'lines.3.weighedAt': null,
      'lines.3.weighedByUserId': null,
      'lines.3.unitPriceHt': '40',
      'lines.3.taxCodeId': taxCodeId,
      'lines.3.productId': productId,
      'lines.3.uom': 'kg',
      'lines.3.lot': 'LOT-A',
      'lines.3.discountPct': '10',
      'lines.3.amountHt': '90',
      'lines.3.amountTax': '17.1',
      'lines.3.amountTtc': '107.1',
      'lines.3.lineType': 'PRODUCT',
    };
    const after = {
      ...before,
      currency: 'EUR',
      fulfillmentDoc: 'INVOICE',
      label: 'Après',
      notes: null,
      dueDate: null,
      version: '5',
    };
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith(tx, {
      companyId,
      actorUserId,
      action: 'finance.invoice.updated',
      entityType: 'fin_invoice',
      entityId: invoiceId,
      beforeJson: before,
      afterJson: after,
    });
    expect(tx.audEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        beforeJson: before,
        afterJson: after,
        actorUserId,
      }),
      select: { id: true },
    });
    expect(
      tx.finInvoice.findFirstOrThrow.mock.invocationCallOrder[0],
    ).toBeLessThan(append.mock.invocationCallOrder[0]);
    expect(append.mock.invocationCallOrder[0]).toBeLessThan(
      committed.mock.invocationCallOrder[0],
    );
    expect(tx.finInvoiceLine.deleteMany).not.toHaveBeenCalled();
    expect(prisma.audEvent.create).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('captures replaced and removed lines, persisted decimals, units and line types, never technical line IDs', async () => {
    const { service, tx, append, existing, persisted } = build();
    existing.lines.push({
      ...existing.lines[0],
      id: 'old-tax',
      lineNo: 7,
      lineType: 'TAX',
    });
    const replacement = {
      ...existing.lines[0],
      id: 'new-technical-id',
      lineNo: 1,
      description: 'Pesée',
      qty: decimal('3.125'),
      unitPriceHt: decimal('12.346'),
      uom: 'KG',
      lot: 'LOT-B',
      discountPct: decimal('10'),
      amountHt: decimal('34.722'),
      amountTax: decimal('6.597'),
      amountTtc: decimal('41.319'),
    };
    tx.finInvoice.findFirstOrThrow.mockResolvedValue({
      ...persisted,
      lines: [replacement],
      amountHt: decimal('34.722'),
      amountTax: decimal('6.597'),
      amountTotal: decimal('41.319'),
      dueDate: new Date('2026-12-01T00:00:00Z'),
    });
    await service.update(
      companyId,
      invoiceId,
      {
        version: 4,
        dueDate: '2026-12-01',
        lines: [
          {
            description: ' Pesée ',
            qty: 3.125,
            unitPriceHt: 12.34567,
            taxCodeId,
            productId,
            uom: ' KG ',
            lot: ' LOT-B ',
            discountPct: 10,
          },
        ],
      },
      actorUserId,
    );

    expect(tx.finInvoiceLine.deleteMany).toHaveBeenCalledWith({
      where: { invoiceId, companyId },
    });
    expect(tx.finInvoiceLine.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          invoiceId,
          companyId,
          lineNo: 1,
          qty: 3.125,
          unitPriceHt: 12.346,
          description: 'Pesée',
          uom: 'KG',
          lot: 'LOT-B',
          discountPct: 10,
          amountHt: 34.722,
          amountTax: 6.597,
          amountTtc: 41.319,
        }),
      ],
    });
    const input = append.mock.calls[0][1];
    expect(input.beforeJson).toMatchObject({
      'lines.3.qty': '2.5',
      'lines.7.lineType': 'TAX',
    });
    expect(input.afterJson).toMatchObject({
      'lines.1.qty': '3.125',
      'lines.1.unitPriceHt': '12.346',
      'lines.1.uom': 'KG',
      'lines.1.lot': 'LOT-B',
      'lines.1.discountPct': '10',
      'lines.1.lineType': 'PRODUCT',
      amountHt: '34.722',
      amountTax: '6.597',
      amountTotal: '41.319',
      dueDate: '2026-12-01T00:00:00.000Z',
    });
    for (const key of ['lines.3.qty', 'lines.7.lineType', 'lines.1.id']) {
      expect(input.afterJson).not.toHaveProperty(key);
      expect(Object.keys(input.afterJson!)).not.toContain(key);
    }
    expect(JSON.stringify(input)).not.toContain('technical');
    expect(JSON.stringify(input)).not.toContain('internalSecret');
    expect(
      tx.finInvoiceLine.createMany.mock.invocationCallOrder[0],
    ).toBeLessThan(tx.finInvoice.findFirstOrThrow.mock.invocationCallOrder[0]);
  });

  it('journals every successful PATCH, even with no business-field change', async () => {
    const { service, tx, append, existing } = build();
    tx.finInvoice.findFirstOrThrow.mockResolvedValue({
      ...existing,
      version: 5,
    });
    await service.update(companyId, invoiceId, { version: 4 }, actorUserId);
    expect(append).toHaveBeenCalledTimes(1);
    const { beforeJson, afterJson } = append.mock.calls[0][1];
    expect(afterJson).toEqual({ ...(beforeJson as object), version: '5' });
  });

  it.each(['ISSUED', 'CANCELLED'] as const)(
    'does not audit a refused %s invoice',
    async (status) => {
      const { service, prisma, append } = build(status);
      await expect(
        service.update(companyId, invoiceId, { version: 4 }, actorUserId),
      ).rejects.toMatchObject({ code: 'FIN.INVALID_STATUS' });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(append).not.toHaveBeenCalled();
    },
  );

  it('does not audit a stale version', async () => {
    const { service, prisma, append } = build();
    await expect(
      service.update(companyId, invoiceId, { version: 3 }, actorUserId),
    ).rejects.toMatchObject({ code: 'FIN.VERSION_CONFLICT' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it('does not audit a missing, deleted or other-company invoice', async () => {
    const { service, prisma, append } = build();
    prisma.finInvoice.findFirst.mockResolvedValue(null);
    await expect(
      service.update(companyId, invoiceId, { version: 4 }, actorUserId),
    ).rejects.toMatchObject({ code: 'FIN.INVOICE_NOT_FOUND' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

  it('does not replace lines or audit when the conditional update loses a race', async () => {
    const { service, tx, append, committed } = build();
    tx.finInvoice.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.update(
        companyId,
        invoiceId,
        {
          version: 4,
          lines: [
            {
              description: 'Pesée',
              qty: 1,
              unitPriceHt: 10,
              taxCodeId,
            },
          ],
        },
        actorUserId,
      ),
    ).rejects.toMatchObject({ code: 'FIN.VERSION_CONFLICT' });
    expect(tx.finInvoiceLine.deleteMany).not.toHaveBeenCalled();
    expect(tx.finInvoiceLine.createMany).not.toHaveBeenCalled();
    expect(tx.finInvoice.findFirstOrThrow).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
    expect(committed).not.toHaveBeenCalled();
  });

  it('propagates audit storage errors out of the invoice transaction', async () => {
    const { service, prisma, tx, append, committed } = build();
    const failure = new Error('audit unavailable');
    tx.audEvent.create.mockRejectedValue(failure);
    await expect(
      service.update(
        companyId,
        invoiceId,
        {
          version: 4,
          lines: [
            {
              description: 'Pesée',
              qty: 1,
              unitPriceHt: 10,
              taxCodeId,
            },
          ],
        },
        actorUserId,
      ),
    ).rejects.toBe(failure);
    expect(tx.finInvoice.updateMany).toHaveBeenCalled();
    expect(tx.finInvoiceLine.createMany).toHaveBeenCalled();
    expect(append).toHaveBeenCalledTimes(1);
    await expect(prisma.$transaction.mock.results[0].value).rejects.toBe(
      failure,
    );
    expect(committed).not.toHaveBeenCalled();
    expect(prisma.cusCustomer.findMany).not.toHaveBeenCalled();
  });
});

describe('InvoiceService create — shipment tenancy', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';
  const shipmentId = '33333333-3333-4333-8333-333333333333';

  function build(shipment: unknown) {
    const prisma: Record<string, unknown> = {
      cusCustomer: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: customerId, fulfillmentDoc: 'INVOICE' }),
      },
      dlvShipment: { findFirst: jest.fn().mockResolvedValue(shipment) },
      $transaction: jest.fn(),
    };
    const service = new InvoiceService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { freezeDocumentLines: jest.fn() } as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      { createFromArInvoice: jest.fn() } as never,
      financeGlStub as never,
      { append: jest.fn() } as never,
    );
    return { prisma, service };
  }

  it('rejette une facture liée à un BL absent ou hors société', async () => {
    const { prisma, service } = build(null);

    await expect(
      service.create(companyId, { customerId, shipmentId }),
    ).rejects.toMatchObject({
      status: 404,
      response: expect.objectContaining({
        code: 'FIN.SHIPMENT_NOT_FOUND',
      }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejette un BL rattaché à un autre client', async () => {
    const { prisma, service } = build({
      customerId: '99999999-9999-4999-8999-999999999999',
      orderId: '88888888-8888-4888-8888-888888888888',
    });

    await expect(
      service.create(companyId, { customerId, shipmentId }),
    ).rejects.toMatchObject({
      status: 404,
      response: expect.objectContaining({
        code: 'FIN.SHIPMENT_NOT_FOUND',
      }),
    });
    expect(
      (prisma.dlvShipment as { findFirst: jest.Mock }).findFirst,
    ).toHaveBeenCalledWith({
      where: { id: shipmentId, companyId, deletedAt: null },
      select: { customerId: true, orderId: true },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('InvoiceService — anti double facturation', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';
  const salesOrderId = '33333333-3333-4333-8333-333333333333';
  const shipmentId = '44444444-4444-4444-8444-444444444444';

  function build() {
    const prisma: Record<string, unknown> = {
      cusCustomer: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: customerId, fulfillmentDoc: 'INVOICE' }),
      },
      salOrder: {
        findFirst: jest.fn().mockResolvedValue({ id: salesOrderId }),
      },
      finInvoice: { findFirst: jest.fn() },
      $transaction: jest.fn(),
    };
    const service = new InvoiceService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { freezeDocumentLines: jest.fn() } as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      { createFromArInvoice: jest.fn() } as never,
      financeGlStub as never,
      { append: jest.fn() } as never,
    );
    return { prisma, service };
  }

  it('refuse une facture globale quand la commande est déjà facturée par BL', async () => {
    const { prisma, service } = build();
    (prisma.finInvoice as { findFirst: jest.Mock }).findFirst.mockResolvedValue(
      {
        number: 'INV-2026-0007',
      },
    );

    await expect(
      service.create(companyId, { customerId, salesOrderId }),
    ).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({ code: 'FIN.INVALID_STATUS' }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('livraison: réutilise la facture globale de commande au lieu d’en créer une', async () => {
    const { prisma, service } = build();
    const finInvoice = prisma.finInvoice as { findFirst: jest.Mock };
    finInvoice.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'inv-global',
      status: 'ISSUED',
      number: 'INV-2026-0007',
    });
    const createSpy = jest
      .spyOn(service, 'create')
      .mockRejectedValue(new Error('must not create'));
    jest.spyOn(service, 'get').mockResolvedValue({ id: 'inv-global' } as never);

    const result = await service.ensureIssuedForSalesOrder(companyId, {
      customerId,
      salesOrderId,
      amountTotal: 50,
      shipmentId,
    });

    expect(result.outcome).toBe('existing');
    expect(createSpy).not.toHaveBeenCalled();
  });
});

describe('InvoiceService — remplacement après annulation', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';
  const salesOrderId = '33333333-3333-4333-8333-333333333333';

  function build() {
    const prisma: Record<string, unknown> = {
      cusCustomer: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: customerId, fulfillmentDoc: 'INVOICE' }),
      },
      salOrder: {
        findFirst: jest.fn().mockResolvedValue({ id: salesOrderId }),
      },
      finInvoice: { findFirst: jest.fn() },
      finOpenItem: { findFirst: jest.fn() },
      $transaction: jest.fn(),
    };
    const service = new InvoiceService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { freezeDocumentLines: jest.fn() } as never,
      { resolveForInvoice: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      { createFromArInvoice: jest.fn() } as never,
      financeGlStub as never,
      { append: jest.fn() } as never,
    );
    return { prisma, service };
  }

  it('réémet une facture quand la créance restante pointe une facture annulée', async () => {
    const { prisma, service } = build();
    (
      prisma.finOpenItem as { findFirst: jest.Mock }
    ).findFirst.mockResolvedValue({
      id: 'oi-1',
      invoiceId: 'inv-old',
      status: 'CLOSED',
      amountOpen: 0,
      amountTotal: 119,
    });
    (prisma.finInvoice as { findFirst: jest.Mock }).findFirst
      .mockResolvedValueOnce({ status: 'CANCELLED' }) // CRÉANCE porteuse annulée
      .mockResolvedValueOnce(null); // aucune facture vivante sur la commande
    const replacement = {
      id: 'inv-new',
      number: 'INV-2026-0011',
      status: 'ISSUED',
    };
    const createSpy = jest
      .spyOn(service, 'create')
      .mockResolvedValue(replacement as never);

    const result = await service.ensureIssuedForSalesOrder(companyId, {
      customerId,
      salesOrderId,
      amountTotal: 119,
    });

    expect(result.outcome).toBe('created');
    expect(result.invoice.id).toBe('inv-new');
    expect(createSpy).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({ salesOrderId, issue: true }),
    );
  });

  it('réutilise la facture vivante portée par la créance', async () => {
    const { prisma, service } = build();
    (
      prisma.finOpenItem as { findFirst: jest.Mock }
    ).findFirst.mockResolvedValue({
      id: 'oi-1',
      invoiceId: 'inv-live',
      status: 'OPEN',
      amountOpen: 119,
      amountTotal: 119,
    });
    (prisma.finInvoice as { findFirst: jest.Mock }).findFirst.mockResolvedValue(
      {
        status: 'ISSUED',
      },
    );
    const createSpy = jest
      .spyOn(service, 'create')
      .mockRejectedValue(new Error('must not create'));
    jest.spyOn(service, 'get').mockResolvedValue({ id: 'inv-live' } as never);

    const result = await service.ensureIssuedForSalesOrder(companyId, {
      customerId,
      salesOrderId,
      amountTotal: 119,
    });

    expect(result.outcome).toBe('existing');
    expect(result.invoice.id).toBe('inv-live');
    expect(createSpy).not.toHaveBeenCalled();
  });
});
