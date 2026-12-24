import { multiplyDecimals, parseIntentCommand } from './intent-parse';
import { routeForIntentAction } from './intent-action-map';

describe('parseIntentCommand', () => {
  it('parses Ahmed 1000 DT', () => {
    const p = parseIntentCommand('Ahmed 1000 DT');
    expect(p.personToken).toBe('Ahmed');
    expect(p.amount).toBe(1000);
    expect(p.currency).toBe('TND');
  });

  it('parses spaced thousands', () => {
    const p = parseIntentCommand('1 000 dinars');
    expect(p.amount).toBe(1000);
    expect(p.personToken).toBeNull();
  });

  it('returns the complete contract for empty input', () => {
    expect(parseIntentCommand(' \n ')).toEqual({
      raw: '',
      personToken: null,
      amount: null,
      currency: null,
      confidence: 0,
      quantity: null,
      uom: null,
      productToken: null,
      operation: 'unknown',
      amountDecimal: null,
      issues: [],
    });
  });

  it.each(['ahmed 2500 litre', 'ahmed2500litre'])(
    'does not turn litres into money: %s',
    (input) => {
      expect(parseIntentCommand(input)).toMatchObject({
        quantity: '2500',
        uom: 'L',
        amount: null,
        amountDecimal: null,
        currency: null,
        operation: 'purchase',
        personToken: 'ahmed',
        productToken: null,
        issues: [],
      });
    },
  );

  it.each(['achat plastique1700dt', 'achat plastique 1700 dt'])(
    'separates purchase action and product: %s',
    (input) => {
      expect(parseIntentCommand(input)).toMatchObject({
        amount: 1700,
        amountDecimal: '1700',
        currency: 'TND',
        operation: 'purchase',
        productToken: 'plastique',
        personToken: null,
        quantity: null,
        uom: null,
        issues: [],
      });
    },
  );

  it.each(['achat2500l de lait', 'achat 2500 l de lait'])(
    'keeps a quantity purchase distinct from money: %s',
    (input) => {
      expect(parseIntentCommand(input)).toMatchObject({
        productToken: 'lait',
        personToken: null,
        operation: 'purchase',
        quantity: '2500',
        uom: 'L',
        amount: null,
        amountDecimal: null,
        currency: null,
        issues: [],
      });
    },
  );

  it.each(['achat lait2500l pour3500dt', 'achat lait 2500 l pour 3500 dt'])(
    'parses quantity and amount independently: %s',
    (input) => {
      expect(parseIntentCommand(input)).toMatchObject({
        productToken: 'lait',
        personToken: null,
        operation: 'purchase',
        quantity: '2500',
        uom: 'L',
        amount: 3500,
        amountDecimal: '3500',
        currency: 'TND',
        issues: [],
      });
    },
  );

  it('accepts money before a decimal quantity', () => {
    expect(
      parseIntentCommand('achat 3 500,125dt pour 2,500l de lait'),
    ).toMatchObject({
      productToken: 'lait',
      personToken: null,
      operation: 'purchase',
      quantity: '2.5',
      uom: 'L',
      amount: 3500.125,
      amountDecimal: '3500.125',
      currency: 'TND',
      issues: [],
    });
  });

  it('leaves an unprefixed quantity residual for catalogue and party resolution', () => {
    expect(parseIntentCommand('lait Ahmed 2500l pour 3500dt')).toMatchObject({
      personToken: 'lait Ahmed',
      productToken: null,
      operation: 'purchase',
      quantity: '2500',
      amountDecimal: '3500',
      issues: [],
    });
  });

  it('keeps a purchase residual intact for wordwise resolution', () => {
    expect(parseIntentCommand('achat lait ahmed 2500l')).toMatchObject({
      personToken: null,
      productToken: 'lait ahmed',
      operation: 'purchase',
      quantity: '2500',
      currency: null,
      issues: [],
    });
  });

  it.each([
    ['l', 'L'],
    ['L', 'L'],
    ['litre', 'L'],
    ['litres', 'L'],
    ['kg', 'kg'],
    ['kilo', 'kg'],
    ['kilos', 'kg'],
    ['kilogramme', 'kg'],
    ['kilogrammes', 'kg'],
    ['g', 'g'],
    ['gramme', 'g'],
    ['grammes', 'g'],
    ['u', 'unité'],
    ['unité', 'unité'],
    ['unités', 'unité'],
    ['unite', 'unité'],
    ['pièce', 'unité'],
    ['pièces', 'unité'],
    ['pieces', 'unité'],
  ])('canonicalizes explicit unit %s', (unit, uom) => {
    expect(parseIntentCommand(`Ahmed 2,500 ${unit}`)).toMatchObject({
      personToken: 'Ahmed',
      quantity: '2.5',
      uom,
      currency: null,
      amount: null,
      amountDecimal: null,
      issues: [],
    });
  });

  it.each([
    ['1.700', '1.7', 1.7],
    ['1,700', '1.7', 1.7],
    ['1 700', '1700', 1700],
    ['1\u00a0700,125', '1700.125', 1700.125],
    ['1\u202f700.125', '1700.125', 1700.125],
    ['00017,050', '17.05', 17.05],
    ['0,001', '0.001', 0.001],
    ['123456789012345', '123456789012345', 123456789012345],
  ])(
    'normalizes decimal %s without rounding',
    (value, amountDecimal, amount) => {
      expect(parseIntentCommand(`Ahmed ${value} dt`)).toMatchObject({
        amountDecimal,
        amount,
        currency: 'TND',
        quantity: null,
        issues: [],
      });
    },
  );

  it('retains full quantity precision without converting it to a number', () => {
    expect(parseIntentCommand('achat lait999999999999999,999l')).toMatchObject({
      quantity: '999999999999999.999',
      uom: 'L',
      amount: null,
      amountDecimal: null,
      currency: null,
      issues: [],
    });
  });

  it.each(['999999999999999.999', '999999999999999.9', '9007199254740.992'])(
    'preserves authoritative decimals when the legacy number is unsafe: %s',
    (value) => {
      const parsed = parseIntentCommand(`Ahmed ${value} dt`);
      expect(parsed).toMatchObject({
        amountDecimal: value,
        amount: null,
        currency: 'TND',
        issues: ['unsafe_amount'],
      });
      expect(parsed.confidence).toBeLessThanOrEqual(0.25);
    },
  );

  it.each(['Ahmed1000', 'Ahmed 1000'])(
    'allows one bare number without assuming currency or operation: %s',
    (input) => {
      expect(parseIntentCommand(input)).toMatchObject({
        personToken: 'Ahmed',
        amount: 1000,
        amountDecimal: '1000',
        currency: null,
        operation: 'unknown',
        quantity: null,
        issues: [],
      });
    },
  );

  it.each([
    'Ahmed1000dt',
    'Ahmed 1000 DT',
    'Ahmed TND 1000',
    'Ahmed 1000 dinars',
  ])(
    'does not decide client sale versus receipt from money alone: %s',
    (input) => {
      expect(parseIntentCommand(input)).toMatchObject({
        personToken: 'Ahmed',
        amount: 1000,
        amountDecimal: '1000',
        currency: 'TND',
        operation: 'unknown',
        issues: [],
      });
    },
  );
});

describe('intent operations and residuals', () => {
  it.each([
    ['acheter lait 10l', 'purchase', 'lait'],
    ['reçu livraison lait 10l', 'purchase', 'lait'],
    ['livraison reçue lait 10l', 'purchase', 'lait'],
    ['réception de marchandise lait 10l', 'purchase', 'lait'],
    ['reçu 10l de lait', 'purchase', 'lait'],
    ['vente lait 10l', 'sale', 'lait'],
    ['vendre lait 10l', 'sale', 'lait'],
  ])('detects product operation: %s', (input, operation, productToken) => {
    expect(parseIntentCommand(input)).toMatchObject({
      operation,
      productToken,
      personToken: null,
      quantity: '10',
      amount: null,
      currency: null,
      issues: [],
    });
  });

  it.each([
    ['payer fournisseur Ahmed 1000dt', 'supplier_payment', 'Ahmed'],
    ['payer le fournisseur à Ahmed 1000dt', 'supplier_payment', 'Ahmed'],
    ['paiement fournisseur Ahmed 1000dt', 'supplier_payment', 'Ahmed'],
    ['encaisser client Ahmed 1000dt', 'customer_receipt', 'Ahmed'],
    ['encaissement client Ahmed 1000dt', 'customer_receipt', 'Ahmed'],
    ['encaisser Ahmed 1000dt', 'customer_receipt', 'Ahmed'],
    ['payer salaire Leïla 1000dt', 'salary_payment', 'Leïla'],
    ['payer le salaire à Leïla 1000dt', 'salary_payment', 'Leïla'],
    ['salaire Leïla 1000dt', 'salary_payment', 'Leïla'],
    ['avance Leïla 1000dt', 'salary_payment', 'Leïla'],
    ['avance sur salaire Leïla 1000dt', 'salary_payment', 'Leïla'],
    ['acompte Leïla 1000dt', 'salary_payment', 'Leïla'],
    ['virement BIAT 1000dt', 'transfer', 'BIAT'],
    ['effectuer un virement BIAT 1000dt', 'transfer', 'BIAT'],
    ['dépense carburant 1000dt', 'expense', 'carburant'],
    ['comptabiliser loyer 1000dt', 'journal', 'loyer'],
    ['écriture loyer 1000dt', 'journal', 'loyer'],
    ['payer Ahmed 1000dt', 'unknown', 'Ahmed'],
    ['verser Ahmed 1000dt', 'unknown', 'Ahmed'],
  ])('detects party operation: %s', (input, operation, personToken) => {
    expect(parseIntentCommand(input)).toMatchObject({
      operation,
      personToken,
      productToken: null,
      amount: 1000,
      amountDecimal: '1000',
      currency: 'TND',
      issues: [],
    });
  });

  it.each(['encaissement caisse 500dt', 'remise de caisse 500dt'])(
    'treats an explicit till remittance as a customer receipt without a party: %s',
    (input) => {
      expect(parseIntentCommand(input)).toMatchObject({
        operation: 'customer_receipt',
        personToken: null,
        productToken: null,
        amountDecimal: '500',
        currency: 'TND',
        issues: [],
      });
    },
  );

  it('does not use a quantity to override bare payer', () => {
    expect(parseIntentCommand('payer Ahmed 10l')).toMatchObject({
      operation: 'unknown',
      personToken: 'Ahmed',
      quantity: '10',
      amount: null,
      currency: null,
      issues: [],
    });
  });

  it('does not interpret an unqualified money receipt as a delivery', () => {
    expect(parseIntentCommand('reçu Ahmed 1000dt')).toMatchObject({
      operation: 'unknown',
      personToken: 'Ahmed',
      productToken: null,
      amountDecimal: '1000',
      issues: [],
    });
  });

  it('preserves names and diacritics while stripping bounded prepositions', () => {
    expect(
      parseIntentCommand('  payer à Aïcha Daoud Pourtier Ben Ali 1700dt  '),
    ).toMatchObject({
      raw: 'payer à Aïcha Daoud Pourtier Ben Ali 1700dt',
      personToken: 'Aïcha Daoud Pourtier Ben Ali',
      operation: 'unknown',
      issues: [],
    });
  });

  it.each(['Achatou', 'Salaireson', 'Encaissementier', 'Dépenseroux'])(
    'does not strip an action prefix from a name: %s',
    (name) => {
      expect(parseIntentCommand(`${name} 1000dt`)).toMatchObject({
        personToken: name,
        operation: 'unknown',
        issues: [],
      });
    },
  );

  it.each([
    'a',
    'ach',
    'achat',
    'payer',
    'payer salaire',
    'encaissement client',
    'Ahmed',
  ])('handles partial typing without inventing values: %s', (input) => {
    const parsed = parseIntentCommand(input);
    expect(parsed).toMatchObject({
      amount: null,
      amountDecimal: null,
      quantity: null,
      currency: null,
      issues: [],
    });
    expect(parsed.confidence).toBeGreaterThanOrEqual(0);
    expect(parsed.confidence).toBeLessThanOrEqual(1);
  });
});

describe('intent numeric validation', () => {
  it.each([
    '0',
    '0.000',
    '-5',
    '−5',
    '- 5',
    '+5',
    '1e3',
    '1E-3',
    '1e+3',
    '1e',
    '.5',
    '1.',
    '1,',
    '1..5',
    '1,2,3',
    '1.700.000',
    '1,700.125',
    '1.2345',
    '1 70',
    '1700 000',
    "1'700",
    '1_700',
    '1/2',
    '1-2',
    '1000000000000000',
    '12/10/2026',
  ])(
    'rejects an invalid decimal without consuming valid fragments: %s',
    (value) => {
      const parsed = parseIntentCommand(`Ahmed ${value} dt`);
      expect(parsed).toMatchObject({
        amount: null,
        amountDecimal: null,
        quantity: null,
        uom: null,
        personToken: 'Ahmed',
      });
      expect(parsed.issues).toContain('invalid_number');
    },
  );

  it.each(['0', '-2', '1e3', '1.2345', '1000000000000000'])(
    'validates quantity strings as strictly as amounts: %s',
    (value) => {
      const parsed = parseIntentCommand(`achat lait ${value} l pour 10 dt`);
      expect(parsed).toMatchObject({
        quantity: null,
        uom: null,
        amount: null,
        amountDecimal: null,
      });
      expect(parsed.issues).toContain('invalid_number');
    },
  );

  it.each([
    '10ml',
    '10 ml',
    '10 tonnes',
    '10m3',
    '10 cartons',
    '10furlongs',
    '10 li',
    '10 d',
    '10%',
    '10 %',
    '10kg/l',
    '10 kg / l',
    '10dt/kg',
    '10 dt / kg',
  ])(
    'does not turn unsupported or incomplete units into money: %s',
    (value) => {
      const parsed = parseIntentCommand(`Ahmed ${value}`);
      expect(parsed).toMatchObject({
        amount: null,
        amountDecimal: null,
        quantity: null,
        currency: null,
      });
      expect(parsed.issues).toContain('unsupported_unit');
    },
  );

  it.each(['10 EUR', '10€', '$10', 'USD 10'])(
    'does not invent TND for unsupported currency: %s',
    (value) => {
      const parsed = parseIntentCommand(`Ahmed ${value}`);
      expect(parsed).toMatchObject({
        amount: null,
        amountDecimal: null,
        currency: null,
      });
      expect(parsed.issues).toContain('unsupported_currency');
    },
  );

  it.each([
    ['achat lait 10l et 20l', 'multiple_quantities'],
    ['achat lait 10l et 20kg pour 100dt', 'multiple_quantities'],
    ['Ahmed 100dt et 200dt', 'multiple_amounts'],
    ['Ahmed 100 et 200', 'multiple_amounts'],
    ['Ahmed 100dt et 200', 'multiple_amounts'],
    ['achat lait 10l pour 100', 'ambiguous_number'],
    ['achat lait 10 pour 100dt', 'multiple_amounts'],
    ['Ahmed DT', 'missing_amount'],
    ['Ahmed DT10L', 'conflicting_unit'],
  ])('rejects conflicting or multiple values: %s', (input, issue) => {
    const parsed = parseIntentCommand(input);
    expect(parsed).toMatchObject({
      amount: null,
      amountDecimal: null,
      quantity: null,
      uom: null,
    });
    expect(parsed.issues).toContain(issue);
    expect(new Set(parsed.issues).size).toBe(parsed.issues.length);
  });
});

describe('routeForIntentAction', () => {
  it('opens customer fiche with uuid only', () => {
    expect(
      routeForIntentAction(
        'open_entity',
        'customer',
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      ),
    ).toBe('/customers/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
    expect(routeForIntentAction('open_entity', 'customer', 'abc')).toBe(
      '/customers',
    );
  });

  it('routes the new operations to their screens', () => {
    expect(
      routeForIntentAction(
        'fuel_fill',
        'vehicle',
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        { quantity: '50', amount: 120 },
      ),
    ).toBe(
      '/fleet/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee?source=authority_x&create=1&log=FUEL&fuelFillType=FULL&liters=50&amount=120',
    );
    expect(
      routeForIntentAction(
        'customer_statement',
        'customer',
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      ),
    ).toBe(
      '/customers/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee?source=authority_x&tab=history',
    );
  });

  it('opens supplier payments without creating an unrelated invoice', () => {
    expect(
      routeForIntentAction(
        'ap_payment',
        'supplier',
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        {
          amount: 1000,
          label: 'Ahmed',
        },
      ),
    ).toBe(
      '/finance/banking?source=authority_x&create=1&amount=1000&vendorName=Ahmed',
    );
    expect(
      routeForIntentAction(
        'ap_payment',
        'supplier',
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      ),
    ).not.toContain('/finance/ap-bills');
  });
});

describe('fuel fill and customer statement', () => {
  it('reads a fuel fill with plate, litres and amount', () => {
    const parsed = parseIntentCommand('plein 123 TUN 4567 50l 120dt');
    expect(parsed.operation).toBe('fuel_fill');
    expect(parsed.personToken).toBe('123 TUN 4567');
    expect(parsed.quantity).toBe('50');
    expect(parsed.uom).toBe('L');
    expect(parsed.amountDecimal).toBe('120');
    expect(parsed.issues).toEqual([]);
  });

  it('reads a fuel fill on a vehicle code', () => {
    const parsed = parseIntentCommand(
      'faire le plein VH-001 45 litres 98,5 dt',
    );
    expect(parsed.operation).toBe('fuel_fill');
    expect(parsed.personToken).toBe('VH-001');
    expect(parsed.quantity).toBe('45');
    expect(parsed.amountDecimal).toBe('98.5');
    expect(parsed.issues).toEqual([]);
  });

  it('reads a fuel fill on an all-digit vehicle code or plate', () => {
    const code = parseIntentCommand('plein 554 50l 120dt');
    expect(code.operation).toBe('fuel_fill');
    expect(code.personToken).toBe('554');
    expect(code.quantity).toBe('50');
    expect(code.amountDecimal).toBe('120');
    expect(code.issues).toEqual([]);

    const plate = parseIntentCommand('plein 25135413 50 litres 120 dt');
    expect(plate.personToken).toBe('25135413');
    expect(plate.quantity).toBe('50');
    expect(plate.amountDecimal).toBe('120');
    expect(plate.issues).toEqual([]);
  });

  it('keeps a leading litres or amount when no vehicle is given', () => {
    const litresFirst = parseIntentCommand('plein 50 l 120 dt');
    expect(litresFirst.personToken).toBeNull();
    expect(litresFirst.quantity).toBe('50');
    expect(litresFirst.amountDecimal).toBe('120');

    const amountFirst = parseIntentCommand('plein 120 dt 50 l');
    expect(amountFirst.personToken).toBeNull();
    expect(amountFirst.quantity).toBe('50');
    expect(amountFirst.amountDecimal).toBe('120');
  });

  it('keeps a supplier code with digits out of the amount scan', () => {
    const parsed = parseIntentCommand('payer fournisseur E2-406080 1000dt');
    expect(parsed.operation).toBe('supplier_payment');
    expect(parsed.personToken).toBe('E2-406080');
    expect(parsed.amountDecimal).toBe('1000');
    expect(parsed.issues).toEqual([]);
  });

  it('reads a customer statement request', () => {
    const parsed = parseIntentCommand('mouvements du client Ahmed Trabelsi');
    expect(parsed.operation).toBe('customer_statement');
    expect(parsed.personToken).toBe('Ahmed Trabelsi');
  });

  it('memorizes the vehicle plate wherever it appears in a fuel fill', () => {
    const parsed = parseIntentCommand('40 litres 120 dt 123 TUN 4567 plein');
    expect(parsed.operation).toBe('fuel_fill');
    expect(parsed.personToken).toBe('123 TUN 4567');
    expect(parsed.quantity).toBe('40');
    expect(parsed.amountDecimal).toBe('120');
    expect(parsed.issues).toEqual([]);
  });
});

describe('scattered wording and automatic calculation', () => {
  it.each([
    ['1000 l lait à 1,2 dt achat Ahmed', 'lait Ahmed'],
    ['achat 1000 l lait à 1,2 dt Ahmed', 'lait Ahmed'],
  ])(
    'computes a purchase total from a unit price: %s',
    (input, productToken) => {
      expect(parseIntentCommand(input)).toMatchObject({
        operation: 'purchase',
        productToken,
        quantity: '1000',
        uom: 'L',
        unitPriceDecimal: '1.2',
        unitPrice: 1.2,
        amountDecimal: '1200',
        amount: 1200,
        currency: 'TND',
        computed: true,
        issues: [],
      });
    },
  );

  it('computed a sale total from a scattered sentence', () => {
    expect(parseIntentCommand('10 u lait à 5 dt vente Ahmed')).toMatchObject({
      operation: 'sale',
      productToken: 'lait Ahmed',
      quantity: '10',
      uom: 'unité',
      unitPriceDecimal: '5',
      amountDecimal: '50',
      amount: 50,
      currency: 'TND',
      computed: true,
      issues: [],
    });
  });

  it.each([
    'fournisseur Ahmed payer 500 dt',
    '500 dt fournisseur paiement Ahmed',
  ])('understands reversed supplier payment wording: %s', (input) => {
    expect(parseIntentCommand(input)).toMatchObject({
      operation: 'supplier_payment',
      personToken: 'Ahmed',
      amount: 500,
      amountDecimal: '500',
      currency: 'TND',
      issues: [],
    });
  });

  it('ignores conversational filler words around a purchase', () => {
    expect(
      parseIntentCommand('je veux acheter 1000 l de lait chez Ahmed'),
    ).toMatchObject({
      operation: 'purchase',
      productToken: 'lait Ahmed',
      quantity: '1000',
      uom: 'L',
      issues: [],
    });
  });

  it.each([
    'lait 1000 l 1,2 dt/l achats',
    'lait 1000 l 1,2 dt par litre achat',
    'achat lait 1000 l à 1,2 dt le litre',
  ])('computes a total from a per-unit price: %s', (input) => {
    expect(parseIntentCommand(input)).toMatchObject({
      operation: 'purchase',
      quantity: '1000',
      uom: 'L',
      unitPriceDecimal: '1.2',
      amountDecimal: '1200',
      amount: 1200,
      currency: 'TND',
      computed: true,
      issues: [],
    });
  });

  it('keeps prices without a quantity invalid', () => {
    const parsed = parseIntentCommand('Ahmed 1,2 dt/l');
    expect(parsed).toMatchObject({
      amount: null,
      amountDecimal: null,
      quantity: null,
      currency: null,
    });
    expect(parsed.issues).toContain('unsupported_unit');
  });

  it.each([
    ['2.5', '1.235', '3.088'],
    ['1000', '1.2', '1200'],
    ['3', '0.333', '0.999'],
    ['0.001', '0.5', '0.001'],
    ['10', '1.250', '12.5'],
  ])('multiplies %s × %s to %s with half-up rounding', (a, b, expected) => {
    expect(multiplyDecimals(a, b)).toBe(expected);
  });
});

describe('price cue strength, name particles and fuel totals', () => {
  it('keeps a fuel total after à as an amount, not a unit price', () => {
    expect(parseIntentCommand('plein 50 l à 120 dt')).toMatchObject({
      operation: 'fuel_fill',
      quantity: '50',
      uom: 'L',
      amountDecimal: '120',
      amount: 120,
      issues: [],
    });
    expect(parseIntentCommand('plein 50 l à 120 dt').computed).toBeUndefined();
  });

  it('still computes a fuel total from an explicit per-litre cue', () => {
    expect(parseIntentCommand('plein 40 l à 2,5 dt le litre')).toMatchObject({
      operation: 'fuel_fill',
      quantity: '40',
      uom: 'L',
      unitPriceDecimal: '2.5',
      amountDecimal: '100',
      amount: 100,
      computed: true,
      issues: [],
    });
  });

  it('preserves name particles inside a party name', () => {
    expect(parseIntentCommand('payer 500 dt à Ahmed De La Vega')).toMatchObject(
      {
        personToken: 'Ahmed De La Vega',
        amountDecimal: '500',
        issues: [],
      },
    );
    expect(parseIntentCommand('Vega Ahmed 500 dt')).toMatchObject({
      personToken: 'Vega Ahmed',
      amountDecimal: '500',
      issues: [],
    });
  });

  it('strips leading and trailing party particles around product names', () => {
    expect(parseIntentCommand('achat 1000 l de lait')).toMatchObject({
      productToken: 'lait',
      quantity: '1000',
      issues: [],
    });
    expect(
      parseIntentCommand('achat 1000 l de lait de la Laiterie'),
    ).toMatchObject({
      productToken: 'lait de la Laiterie',
      quantity: '1000',
      issues: [],
    });
  });
});
