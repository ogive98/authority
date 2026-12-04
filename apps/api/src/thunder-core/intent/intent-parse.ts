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
  kind: 'amount' | 'quantity' | 'bare' | 'unsupported';
  value: string | null;
  uom: string | null;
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
      let consume = true;
      if (currencies.includes(word)) {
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
    tokens.push({ kind, value, uom });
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

  // A plate/code at the start is a single vehicle token, never an amount.
  // All-digit codes only qualify when a litre quantity follows, so a leading
  // "50 l" or "120 dt" stays a quantity/amount.
  const plateLead =
    parsed.operation === 'fuel_fill'
      ? working.match(
          /^\s*(\d{1,3}\s*[-.]?\s*(?:tun|tunisie)\s*[-.]?\s*\d{3,4}|[A-Za-z]{1,4}[-.]?\d{2,6}|\d{2,10}(?!\s*(?:l|litres?|liters?|dt|tnd|dinars?)\b)(?=\s.*?\b\d+(?:[.,]\d+)?\s*(?:l|litres?|liters?)\b))\b/iu,
        )
      : null;
  const vehicleToken = plateLead?.[1] ?? null;
  if (plateLead) working = working.slice(plateLead[0].length);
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
  if (quantities.length > 1) issue('multiple_quantities');
  if (amounts.length + bare.length > 1) issue('multiple_amounts');
  if (bare.length && tokens.length > 1) issue('ambiguous_number');

  if (!parsed.issues.length) {
    if (quantities.length === 1) {
      parsed.quantity = quantities[0].value;
      parsed.uom = quantities[0].uom;
    }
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

  const received =
    action !== null && /^(?:re[cç]u(?:e|es|s)?|recevoir)\s*$/iu.test(action);
  if (parsed.quantity !== null && (action === null || received)) {
    parsed.operation = 'purchase';
  }
  working = working
    .replace(/(?:^|\s)(?:à|a|au|aux|pour|de|du|des)(?=\s|$)/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
