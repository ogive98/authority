import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  CUSTOMER_INVOICE_PRINT_FIELDS,
  readCustomerInvoicePrintSettings,
} from './customers.constants';
import {
  CreateCustomerDto,
  CustomerInvoicePrintSettingsDto,
  UpdateCustomerDto,
} from './customers.dto';

describe('readCustomerInvoicePrintSettings', () => {
  it('uses exactly the ten print-only keys', () => {
    expect(CUSTOMER_INVOICE_PRINT_FIELDS).toEqual([
      'bank',
      'packagingContribution',
      'transportFees',
      'totalFees',
      'transportBy',
      'productAppearance',
      'transportReason',
      'packageCount',
      'weightKg',
      'transportMode',
    ]);
  });

  it('trims each allowed string and drops all other keys without mutating input', () => {
    const value = Object.freeze({
      ...Object.fromEntries(
        CUSTOMER_INVOICE_PRINT_FIELDS.map((field) => [field, `  ${field} \n`]),
      ),
      amountTotal: '999',
      vatRate: '20',
      creditLimit: '999',
      bankAccountId: 'foreign',
    });
    expect(readCustomerInvoicePrintSettings(value)).toEqual(
      Object.fromEntries(
        CUSTOMER_INVOICE_PRINT_FIELDS.map((field) => [field, field]),
      ),
    );
    expect(value.amountTotal).toBe('999');
  });

  it.each(CUSTOMER_INVOICE_PRINT_FIELDS)(
    'drops empty and non-string values for %s',
    (field) => {
      for (const value of [
        '',
        ' \t\n ',
        null,
        undefined,
        0,
        12.5,
        false,
        [],
        {},
        { text: 'x' },
      ]) {
        expect(readCustomerInvoicePrintSettings({ [field]: value })).toEqual(
          {},
        );
      }
      expect(readCustomerInvoicePrintSettings({ [field]: ' 0 ' })).toEqual({
        [field]: '0',
      });
    },
  );

  it.each([null, undefined, 'bank', 42, false, [], [{ bank: 'x' }]])(
    'returns an empty object for invalid root %j',
    (value) => {
      expect(readCustomerInvoicePrintSettings(value)).toEqual({});
    },
  );

  it('ignores inherited and prototype keys', () => {
    const value: object = Object.create({ bank: 'Inherited' });
    expect(readCustomerInvoicePrintSettings(value)).toEqual({});
    expect(
      readCustomerInvoicePrintSettings(
        JSON.parse(
          '{"bank":" Banque ","__proto__":{"polluted":true},"constructor":"x"}',
        ),
      ),
    ).toEqual({ bank: 'Banque' });
  });
});

describe.each([
  {
    name: 'create',
    metatype: CreateCustomerDto,
    base: { code: 'C-001', legalName: 'Client' },
  },
  { name: 'update', metatype: UpdateCustomerDto, base: { version: 0 } },
])('$name customer invoicePrintSettings validation', ({ metatype, base }) => {
  // Same whitelist/transform policy as the API's global ValidationPipe.
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  async function parse(
    value: unknown,
  ): Promise<CreateCustomerDto | UpdateCustomerDto> {
    return pipe.transform(value, { type: 'body', metatype });
  }

  it('accepts an omitted root without adding defaults', async () => {
    expect((await parse({ ...base })).invoicePrintSettings).toBeUndefined();
  });

  it.each([null, undefined])('accepts root %j unchanged', async (value) => {
    expect(
      (await parse({ ...base, invoicePrintSettings: value }))
        .invoicePrintSettings,
    ).toBe(value);
  });

  it('transforms the nested object and accepts all ten strings at max length', async () => {
    const settings = Object.fromEntries(
      CUSTOMER_INVOICE_PRINT_FIELDS.map((field) => [field, 'x'.repeat(160)]),
    );
    const result = await parse({ ...base, invoicePrintSettings: settings });
    expect(result.invoicePrintSettings).toBeInstanceOf(
      CustomerInvoicePrintSettingsDto,
    );
    expect(result.invoicePrintSettings).toMatchObject(settings);
    expect(
      readCustomerInvoicePrintSettings(result.invoicePrintSettings),
    ).toEqual(settings);
  });

  it('accepts empty objects and nullable/empty fields for clearing', async () => {
    const empty = await parse({ ...base, invoicePrintSettings: {} });
    expect(
      readCustomerInvoicePrintSettings(empty.invoicePrintSettings),
    ).toEqual({});
    for (const value of [null, '', '   ']) {
      const settings = Object.fromEntries(
        CUSTOMER_INVOICE_PRINT_FIELDS.map((field) => [field, value]),
      );
      const result = await parse({ ...base, invoicePrintSettings: settings });
      expect(
        readCustomerInvoicePrintSettings(result.invoicePrintSettings),
      ).toEqual({});
    }
  });

  it('normalizes trimmed strings after validation', async () => {
    const result = await parse({
      ...base,
      invoicePrintSettings: { bank: '  Banque client  ', weightKg: '  12,5  ' },
    });
    expect(
      readCustomerInvoicePrintSettings(result.invoicePrintSettings),
    ).toEqual({ bank: 'Banque client', weightKg: '12,5' });
  });

  it.each(CUSTOMER_INVOICE_PRINT_FIELDS)(
    'rejects more than 160 characters for %s',
    async (field) => {
      await expect(
        parse({ ...base, invoicePrintSettings: { [field]: 'x'.repeat(161) } }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each(CUSTOMER_INVOICE_PRINT_FIELDS)(
    'rejects non-string field %s without coercion',
    async (field) => {
      for (const value of [0, 12.5, true, ['x'], { text: 'x' }]) {
        await expect(
          parse({ ...base, invoicePrintSettings: { [field]: value } }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    },
  );

  it.each(['x', 42, false, [], [{ bank: 'x' }]])(
    'rejects non-object root %j',
    async (value) => {
      await expect(
        parse({ ...base, invoicePrintSettings: value }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each([
    'amountTotal',
    'vatRate',
    'creditLimit',
    'bankAccountId',
    'unknown',
  ])('rejects non-whitelisted nested key %s', async (field) => {
    await expect(
      parse({
        ...base,
        invoicePrintSettings: { bank: 'Banque', [field]: 'x' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('preserves the existing root whitelist', async () => {
    await expect(
      parse({ ...base, invoicePrintSettings: {}, unknown: 'x' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('UpdateCustomerDto paymentTerms', () => {
  it('accepts null to clear existing payment terms', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const result: UpdateCustomerDto = await pipe.transform(
      { version: 0, paymentTerms: null },
      { type: 'body', metatype: UpdateCustomerDto },
    );
    expect(result.paymentTerms).toBeNull();
  });
});
