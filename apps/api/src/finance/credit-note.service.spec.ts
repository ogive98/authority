import { HttpStatus } from '@nestjs/common';
import { Prisma, TaxKind } from '@prisma/client';
import { CreditNoteService } from './credit-note.service';
import { FINANCE_ERROR_CODES } from './finance.constants';
import { FinanceException } from './finance.exception';

describe('CreditNoteService.assertAmountCap', () => {
  it('allows CN within remaining invoice TTC', () => {
    expect(() => CreditNoteService.assertAmountCap(119, 50, 69)).not.toThrow();
  });

  it('allows exact full remaining', () => {
    expect(() => CreditNoteService.assertAmountCap(100, 40, 60)).not.toThrow();
  });

  it('rejects when issued sum + this CN exceeds invoice TTC', () => {
    try {
      CreditNoteService.assertAmountCap(100, 60, 50);
      fail('expected FinanceException');
    } catch (error) {
      expect(error).toBeInstanceOf(FinanceException);
      const ex = error as FinanceException;
      expect(ex.code).toBe(FINANCE_ERROR_CODES.CREDIT_NOTE_OVER_CAP);
      expect(ex.getStatus()).toBe(HttpStatus.CONFLICT);
    }
  });
});

describe('CreditNoteService.copyFull (remise)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';

  type ResolvedLine = {
    unitPriceHt: number;
    amountHt: number;
  };

  function build() {
    const tax = {
      calculate: jest.fn().mockResolvedValue({
        decisions: [
          {
            kind: TaxKind.VAT,
            applicable: true,
            calculatedAmount: 19,
            ruleId: 'vat-19',
          },
        ],
      }),
    };
    const service = new CreditNoteService(
      {} as never,
      {} as never,
      tax as never,
      {} as never,
      {} as never,
    );
    return { service };
  }

  function resolve(
    service: CreditNoteService,
    unitPriceHt: number,
    discountPct: number | null,
  ) {
    const invoice = {
      id: 'inv-1',
      customerId,
      amountTotal: new Prisma.Decimal(unitPriceHt),
      lines: [
        {
          description: 'Brie',
          qty: new Prisma.Decimal(1),
          unitPriceHt: new Prisma.Decimal(unitPriceHt),
          taxCodeId: 'vat-19',
          productId: null,
          discountPct:
            discountPct == null ? null : new Prisma.Decimal(discountPct),
        },
      ],
    };
    return (
      service as unknown as {
        resolveLines: (
          c: string,
          i: typeof invoice,
          d: { copyFull: boolean },
        ) => Promise<{ amountHt: number; lines: ResolvedLine[] }>;
      }
    ).resolveLines(companyId, invoice, { copyFull: true });
  }

  it('copie le prix NET (remise 10 %) au lieu du prix brut', async () => {
    const { service } = build();
    const resolved = await resolve(service, 100, 10);
    expect(resolved.lines[0]?.unitPriceHt).toBe(90);
    expect(resolved.amountHt).toBe(90);
  });

  it('conserve le prix brut sans remise', async () => {
    const { service } = build();
    const resolved = await resolve(service, 100, null);
    expect(resolved.lines[0]?.unitPriceHt).toBe(100);
    expect(resolved.amountHt).toBe(100);
  });
});
