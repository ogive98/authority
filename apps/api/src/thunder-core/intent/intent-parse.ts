export type IntentCurrency = 'TND';

export type IntentOperation =
  | 'fuel_fill'
  | 'customer_statement'
  | 'purchase'
  | 'sale'
  | 'supplier_payment'
  | 'customer_receipt'
  | 'salary_payment'
  | 'transfer'
  | 'expense'
  | 'journal'
  | 'unknown';

export type IntentParsed = {
  raw: string;
  personToken: string | null;
  amount: number | null;
  currency: IntentCurrency | null;
  confidence: number;
  quantity: string | null;
  uom: string | null;
  productToken: string | null;
  operation: IntentOperation;
  amountDecimal: string | null;
  issues: string[];
  unitPrice?: number | null;
  unitPriceDecimal?: string | null;
  computed?: boolean;
};

const payment =
  '(?:payer|paye[rz]?|paie[rz]?|paiement|r[éeè]gler|r[éeè]gle[rz]?|r[éeè]glement|verse[rz]?|versement)';
const article = '(?:(?:le|la|les|un|une|des|au|aux)\\s+)?';
const actions: [IntentOperation, string][] = [
  [
    'fuel_fill',
    '(?:plein(?:\\s+(?:de\\s+|du\\s+)?(?:carburants?|gasoil|gazole|essence))?)',
  ],
  [
    'customer_statement',
    '(?:mouvements?|rel[eèé]v[eé]s?|historiques?|situation)(?:\\s+(?:du|de\\s+la|des)\\s+compte)?',
  ],
  ['salary_payment', '(?:avances?|acomptes?)(?:\\s+(?:sur|de)\\s+salaires?)?'],
  ['salary_payment', `(?:${payment}\\s+${article}salaires?|salaires?)`],
  ['supplier_payment', `${payment}\\s+${article}fournisseurs?`],
  [
    'customer_receipt',
    `(?:(?:encaisser|encaisse[rz]?|encaissement)(?:\\s+${article}(?:clients?|caisse))?|remise\\s+(?:de\\s+)?caisse)`,
  ],
  [
    'purchase',
    '(?:(?:re[cç]u(?:e|es|s)?|recevoir|r[eé]ception(?:ner)?)\\s+(?:(?:de|des|la|une)\\s+)?(?:livraisons?|marchandises?)|livraisons?\\s+re[cç]ue?s?)',
  ],
  [
    'purchase',
    '(?:achats?|acheter|ach[eè]te[rz]?|achet[eé]|r[eé]ception(?:ner)?)',
  ],
  ['sale', '(?:ventes?|vendre|vends?|vendu(?:e|es|s)?|vendez)'],
  [
    'transfer',
    '(?:virements?|virer|vire[rz]?|transferts?|transf[eé]rer|transf[eè]re[rz]?)',
  ],
  ['expense', '(?:d[eé]penses?|d[eé]penser|d[eé]pense[rz]?)'],
  ['journal', '(?:comptabiliser|comptabilise[rz]?|[eé]critures?)'],
  [
    'unknown',
    `(?:${payment}|envoie[rz]?|envoyer|donne[rz]?|donner|re[cç]u(?:e|es|s)?|recevoir)`,
  ],
];

const units: Record<string, string> = {
  l: 'L',
  litre: 'L',
  litres: 'L',
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogramme: 'kg',
  kilogrammes: 'kg',
  g: 'g',
  gramme: 'g',
  grammes: 'g',
  u: 'unité',
  unite: 'unité',
  unites: 'unité',
  piece: 'unité',
  pieces: 'unité',
};
const currencies = ['dt', 'tnd', 'dinar', 'dinars'];
const unsupportedUnits =
  /^(?:ml|cl|dl|mg|t|tonnes?|ton|m[23²³]?|cm[23²³]?|mm|metres?|liters?|lbs?|oz|sacs?|cartons?|bidons?|boites?|bouteilles?|packs?|palettes?|heures?|%)$/;
const unsupportedCurrencies = /^(?:eur|euros?|usd|dollars?|gbp|€|\$|£)$/;
const prepositions = ['a', 'au', 'aux', 'pour', 'de', 'du', 'des'];
const stopwords = new Set([
  'a',
  'au',
  'aux',
  'pour',
  'de',
  'du',
  'des',
  'le',
  'la',
  'les',
  'un',
  'une',
  'l',
  'd',
  'j',
  'qu',
  'je',
  'veux',
  'voudrais',
  'aimerais',
  'souhaite',
  'merci',
  'stp',
  'svp',
  'please',
  'bonjour',
  'salut',
  'tu',
  'peux',
  'peut',
  'pourrais',
  'on',
  'nous',
  'moi',
  'chez',
  'avec',
  'sur',
  'dans',
  'et',
  'puis',
  'fournisseur',
  'fournisseurs',
  'client',
  'clients',
  'par',
  'per',
  'chaque',
  'prix',
  'unitaire',
  'tarif',
  'pu',
  'x',
  '@',
  '×',
  ...Object.keys(units),
]);

const priceBeforeWeakCue = /(?:^|[\s(])(?:à|a)\s*$/iu;
const priceBeforeStrongCue =
  /(?:^|[\s(])(?:@|x|×|\*|au\s+prix\s+de|prix(?:\s+unitaire)?|tarif|pu|chaque|par)\s*$/iu;
const priceAfterCue =
  /^\s*(?:\/|par\s+|le\s+|la\s+|l['’]|du\s+|de\s+la\s+|chaque\s+|per\s+)(?:litres?|l|kg|kilos?|kilogrammes?|grammes?|g|unités?|unites?|unit[eé]s?|pi[eè]ces?|pieces?|u)\b/iu;

/** Multiplies two decimal strings and rounds half-up to three decimals. */
export function multiplyDecimals(a: string, b: string): string {
  const [aWhole, aFrac = ''] = a.split('.');
  const [bWhole, bFrac = ''] = b.split('.');
  const scale = aFrac.length + bFrac.length;
  const product = BigInt(aWhole + aFrac) * BigInt(bWhole + bFrac);
  if (scale === 0) return product.toString();
  const digits = product.toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const frac = digits.slice(digits.length - scale);
  const kept = frac.slice(0, 3).padEnd(3, '0');
  const dropped = frac.slice(3);
  let rounded = BigInt(whole + kept);
  if (dropped && dropped[0] >= '5') rounded += 1n;
  const padded = rounded.toString().padStart(4, '0');
  const resultWhole = padded.slice(0, -3).replace(/^0+(?=\d)/, '');
  const resultFrac = padded.slice(-3).replace(/0+$/, '');
  return resultFrac ? `${resultWhole}.${resultFrac}` : resultWhole;
}

/** Divides two decimal strings and rounds half-up to three decimals. */
export function divideDecimalsToThree(
  amount: string,
  quantity: string,
): string | null {
  if (
    !/^\d+(?:\.\d+)?$/.test(amount) ||
    !/^\d+(?:\.\d+)?$/.test(quantity)
  ) {
    return null;
  }
  const [aWhole, aFrac = ''] = amount.split('.');
  const [qWhole, qFrac = ''] = quantity.split('.');
  const numerator =
    BigInt(aWhole + aFrac) * 10n ** BigInt(qFrac.length) * 1000n;
  const denominator = BigInt(qWhole + qFrac) * 10n ** BigInt(aFrac.length);
  if (denominator === 0n) return null;
  let result = numerator / denominator;
  if ((numerator % denominator) * 2n >= denominator) result += 1n;
  const padded = result.toString().padStart(4, '0');
  const whole = padded.slice(0, -3).replace(/^0+(?=\d)/, '');
  const frac = padded.slice(-3).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
}

function safeAmount(value: string): number | null {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  if (!Number.isSafeInteger(Number(value.replace('.', '')))) return null;
  return decimal(String(numeric)) === value ? numeric : null;
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function decimal(value: string): string | null {
  if (!/^(?:\d+|\d{1,3}(?: \d{3})+)(?:[.,]\d{1,3})?$/.test(value)) {
    return null;
  }
  const [integral, fractional = ''] = value
    .replace(/ /g, '')
    .replace(',', '.')
    .split('.');
  const whole = integral.replace(/^0+(?=\d)/, '');
  const fraction = fractional.replace(/0+$/, '');
  if (whole.length > 15 || (whole === '0' && !fraction)) return null;
  return fraction ? `${whole}.${fraction}` : whole;
}

type NumericToken = {
  kind: 'amount' | 'quantity' | 'bare' | 'unsupported' | 'price';
  value: string | null;
  uom: string | null;
  priceCue?: boolean;
  priceCueStrong?: boolean;
};

function scanNumbers(
  working: string,
  parsed: IntentParsed,
  issue: (code: string) => void,
) {
  // Consume malformed runs whole so an exponent or extra separator cannot become another amount.
  const numbers =
    /(?:(?<![\p{L}\p{M}\p{N}_])(dt|tnd|dinars?)\s*)?((?:[+−-]\s*)?[.,]?\d[\d.,]*(?:[eE](?:[+−-]\s*)?[\d.,]*|[/'’_:+−-][\d.,]+| +\d[\d.,]*)*)/giu;
  const tokens: NumericToken[] = [];
  const residual: string[] = [];
  let previousEnd = 0;
  let match: RegExpExecArray | null;
  while ((match = numbers.exec(working))) {
    const value = decimal(match[2]);
    if (value === null) issue('invalid_number');
    const before = working.slice(0, match.index);
    let kind: NumericToken['kind'] = match[1] ? 'amount' : 'bare';
    let uom: string | null = null;
    if (match[1]) parsed.currency = 'TND';
    const suffix = working
      .slice(numbers.lastIndex)
      .match(
        /^(\s*)([\p{L}\p{M}][\p{L}\p{M}\d²³]*(?:\s*[/·*]\s*[\p{L}\p{M}][\p{L}\p{M}\d²³]*)*|[€$£%])/u,
      );
    if (suffix) {
      const word = fold(suffix[2]);
      const perUnit = /^(?:dt|tnd|dinars?)\s*[/·]\s*(.+)$/.exec(word);
      const perUnitKey = perUnit?.[1].trim();
      let consume = true;
      if (perUnitKey && Object.prototype.hasOwnProperty.call(units, perUnitKey)) {
        kind = 'price';
        uom = units[perUnitKey];
      } else if (currencies.includes(word)) {
        parsed.currency = 'TND';
        kind = 'amount';
      } else if (Object.prototype.hasOwnProperty.call(units, word)) {
        uom = units[word];
        if (match[1]) issue('conflicting_unit');
        kind = 'quantity';
      } else if (unsupportedCurrencies.test(word)) {
        kind = 'unsupported';
        issue('unsupported_currency');
      } else if (
        !suffix[1] ||
        unsupportedUnits.test(word) ||
        /[/·*]/.test(word) ||
        (!prepositions.includes(word) &&
          [...Object.keys(units), ...currencies].some((unit) =>
            unit.startsWith(word),
          ))
      ) {
        kind = 'unsupported';
        issue('unsupported_unit');
      } else {
        consume = false;
      }
      if (consume) numbers.lastIndex += suffix[0].length;
    }
    const after = working.slice(numbers.lastIndex, numbers.lastIndex + 32);
    const candidatePrice =
      (kind === 'amount' || kind === 'bare') && value !== null;
    const strongCue =
      candidatePrice &&
      (priceBeforeStrongCue.test(before.slice(-32)) ||
        priceAfterCue.test(after));
    const priceCue =
      candidatePrice &&
      (strongCue || priceBeforeWeakCue.test(before.slice(-32)));
    tokens.push({ kind, value, uom, priceCue, priceCueStrong: strongCue });
    residual.push(working.slice(previousEnd, match.index), ' ');
    previousEnd = numbers.lastIndex;
  }
  residual.push(working.slice(previousEnd));
  return { tokens, residual: residual.join('') };
}

export function parseIntentCommand(rawInput: string): IntentParsed {
  const raw = rawInput.trim().replace(/\s+/g, ' ');
  const parsed: IntentParsed = {
    raw,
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
  };
  if (!raw) return parsed;

  const issue = (code: string) => {
    if (!parsed.issues.includes(code)) parsed.issues.push(code);
  };
  let working = raw;
  let action: string | null = null;
  for (const [operation, phrase] of actions) {
    const match = working.match(
      new RegExp(
        `^(?:(?:effectuer?|faire)\\s+${article})?${phrase}(?=$|[\\s\\d+−.,:—-])[: ]*`,
        'iu',
      ),
    );
    if (!match) continue;
    action = match[0];
    parsed.operation = operation;
    working = working.slice(match[0].length);
    break;
  }
  // Scattered input: the action verb may sit anywhere ("lait 1000 l achat Ahmed").
  if (action === null) {
    for (const [operation, phrase] of actions) {
      const match = working.match(
        new RegExp(
          `(?<![\\p{L}\\p{M}\\p{N}_])(?:(?:effectuer?|faire)\\s+${article})?${phrase}(?=$|[\\s\\d+−.,:—-])[\\s:]*`,
          'iu',
        ),
      );
      if (!match) continue;
      action = match[0];
      parsed.operation = operation;
      working = `${working.slice(0, match.index)} ${working.slice(
        match.index! + match[0].length,
      )}`;
      break;
    }
  }
  // "fournisseur Ahmed payer 500 dt": a lone payment verb with a supplier noun
  // anywhere is a supplier settlement, never an ambiguous unknown payment.
  if (parsed.operation === 'unknown') {
    const noun = working.match(
      /(?<![\p{L}\p{M}\p{N}_])(?:(?:le|la|les|un|une|des|au|aux)\s+)?fournisseurs?(?![\p{L}\p{M}\p{N}_])/iu,
    );
    if (noun) {
      parsed.operation = 'supplier_payment';
      action = action ?? 'fournisseur';
      working = `${working.slice(0, noun.index)} ${working.slice(
        noun.index! + noun[0].length,
      )}`;
    }
  }

  // A plate/code at the start is a single vehicle token, never an amount.
  // All-digit codes only qualify when a litre quantity follows, so a leading
  // "50 l" or "120 dt" stays a quantity/amount.
  const platePattern =
    /(\d{1,3}\s*[-.]?\s*(?:tun|tunisie)\s*[-.]?\s*\d{3,4}|[A-Za-z]{1,4}[-.]?\d{2,6}|\d{2,10}(?!\s*(?:l|litres?|liters?|dt|tnd|dinars?)\b)(?=\s.*?\b\d+(?:[.,]\d+)?\s*(?:l|litres?|liters?)\b))\b/iu;
  const plateLead =
    parsed.operation === 'fuel_fill'
      ? working.match(new RegExp(`^\\s*${platePattern.source}`, 'iu'))
      : null;
  let vehicleToken = plateLead?.[1] ?? null;
  if (plateLead) working = working.slice(plateLead[0].length);
  else if (parsed.operation === 'fuel_fill') {
    const plateAnywhere = working.match(
      new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])${platePattern.source}`, 'iu'),
    );
    if (plateAnywhere) {
      vehicleToken = plateAnywhere[1];
      working = `${working.slice(0, plateAnywhere.index)} ${working.slice(
        plateAnywhere.index! + plateAnywhere[0].length,
      )}`;
    }
  }
  if (parsed.operation === 'customer_statement') {
    working = working.replace(
      /^\s*(?:(?:du|de\s+la|des|le|la|les)\s+)?clients?\b\s*/iu,
      ' ',
    );
  }

  // A structured code (E2-406080, VH-001, SO/2026/0012) is one entity token,
  // never an amount: remove it before the numeric scan and reuse it as token.
  let codeToken: string | null = null;
  if (!vehicleToken) {
    const code = working.match(
      /(?<![\p{L}\p{M}\p{N}_])([A-Za-z][A-Za-z0-9]*(?:[-._/][A-Za-z0-9]+)+)(?![\p{L}\p{M}\p{N}_])/u,
    );
    if (code && /\d/.test(code[1])) {
      codeToken = code[1];
      working = `${working.slice(0, code.index)} ${working.slice(
        code.index! + code[0].length,
      )}`;
    }
  }

  const scanned = scanNumbers(working, parsed, issue);
  const tokens = scanned.tokens;
  working = scanned.residual;
  working = working.replace(
    /(?<![\p{L}\p{M}\p{N}_])(?:dt|tnd|dinars?)(?![\p{L}\p{M}\p{N}_])/giu,
    () => {
      parsed.currency = 'TND';
      issue('missing_amount');
      return ' ';
    },
  );
  working = working.replace(
    /(?<![\p{L}\p{M}\p{N}_])(?:eur|euros?|usd|dollars?|gbp)(?![\p{L}\p{M}\p{N}_])|[€$£]/giu,
    () => {
      issue('unsupported_currency');
      return ' ';
    },
  );

  const quantities = tokens.filter((token) => token.kind === 'quantity');
  const amounts = tokens.filter((token) => token.kind === 'amount');
  const bare = tokens.filter((token) => token.kind === 'bare');
  const priceTokens = tokens.filter((token) => token.kind === 'price');
  let unitPriceToken: NumericToken | null = null;
  if (priceTokens.length) {
    const candidate = priceTokens[0];
    if (
      priceTokens.length === 1 &&
      quantities.length === 1 &&
      amounts.length === 0 &&
      bare.length === 0 &&
      candidate.value !== null &&
      candidate.uom !== null &&
      quantities[0].uom === candidate.uom &&
      !parsed.issues.length
    ) {
      unitPriceToken = candidate;
    } else {
      issue('unsupported_unit');
    }
  }
  let cuedPrice: NumericToken | null = null;
  if (
    !unitPriceToken &&
    !priceTokens.length &&
    quantities.length === 1 &&
    amounts.length + bare.length === 1 &&
    !parsed.issues.length
  ) {
    const candidate = amounts[0] ?? bare[0];
    const cueAccepted =
      candidate.priceCue === true &&
      (parsed.operation !== 'fuel_fill' || candidate.priceCueStrong === true);
    if (cueAccepted && candidate.value !== null) cuedPrice = candidate;
  }
  if (quantities.length > 1) issue('multiple_quantities');
  if (amounts.length + bare.length > 1) issue('multiple_amounts');
  if (bare.length && tokens.length > 1 && !cuedPrice)
    issue('ambiguous_number');

  if (!parsed.issues.length) {
    if (quantities.length === 1) {
      parsed.quantity = quantities[0].value;
      parsed.uom = quantities[0].uom;
    }
    const priceSource = unitPriceToken ?? cuedPrice;
    const quantityValue = quantities[0]?.value ?? null;
    if (
      priceSource &&
      quantities.length === 1 &&
      quantityValue !== null &&
      priceSource.value !== null
    ) {
      const total = multiplyDecimals(quantityValue, priceSource.value);
      parsed.currency = parsed.currency ?? 'TND';
      parsed.unitPriceDecimal = priceSource.value;
      const unitPriceNumber = safeAmount(priceSource.value);
      if (unitPriceNumber !== null) parsed.unitPrice = unitPriceNumber;
      parsed.computed = true;
      parsed.amountDecimal = total;
      const totalNumber = safeAmount(total);
      if (totalNumber !== null) parsed.amount = totalNumber;
      else issue('unsafe_amount');
    } else {
      parsed.amountDecimal = amounts[0]?.value ?? bare[0]?.value ?? null;
      if (parsed.amountDecimal !== null) {
        const amount = Number(parsed.amountDecimal);
        // Safe scaled integers and a decimal round-trip guard the input's significant precision.
        if (
          Number.isSafeInteger(Number(parsed.amountDecimal.replace('.', ''))) &&
          decimal(String(amount)) === parsed.amountDecimal
        ) {
          parsed.amount = amount;
        } else {
          issue('unsafe_amount');
        }
      }
    }
  }

  const received =
    action !== null && /^(?:re[cç]u(?:e|es|s)?|recevoir)\s*$/iu.test(action);
  if (parsed.quantity !== null && (action === null || received)) {
    parsed.operation = 'purchase';
  }
  const residualWords = working
    .replace(
      /(?<![\p{L}\p{M}\p{N}_])(?:l|d|j|qu)['’](?=[\p{L}\p{M}])/giu,
      '',
    )
    .split(/\s+/)
    .filter((word) => word);
  const nameParticles = new Set(['de', 'du', 'des', 'la', 'le', 'les']);
  const kept = residualWords.filter(
    (word) =>
      !stopwords.has(fold(word)) || nameParticles.has(fold(word)),
  );
  while (kept.length && nameParticles.has(fold(kept[0]))) kept.shift();
  while (kept.length && nameParticles.has(fold(kept[kept.length - 1])))
    kept.pop();
  working = kept.join(' ');
  const token =
    vehicleToken ?? codeToken ?? (working.length >= 2 ? working : null);
  if (
    action !== null &&
    (parsed.operation === 'purchase' || parsed.operation === 'sale')
  ) {
    parsed.productToken = token;
  } else {
    parsed.personToken = token;
  }

  parsed.confidence = Math.min(
    parsed.issues.length ? 0.25 : 1,
    0.2 +
      (token ? 0.25 : 0) +
      (parsed.quantity ? 0.2 : 0) +
      (parsed.amountDecimal ? 0.2 : 0) +
      (parsed.currency && parsed.amountDecimal ? 0.1 : 0) +
      (parsed.operation !== 'unknown' ? 0.1 : 0),
  );
  return parsed;
}
