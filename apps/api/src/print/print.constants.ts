export const PRINT_ERROR_CODES = {
  TEMPLATE_NOT_FOUND: 'PRI.TEMPLATE_NOT_FOUND',
  TEMPLATE_KIND: 'PRI.TEMPLATE_KIND',
  TEMPLATE_PLACEHOLDER: 'PRI.TEMPLATE_PLACEHOLDER',
  TEMPLATE_DUPLICATE: 'PRI.TEMPLATE_DUPLICATE',
  LOT_NOT_FOUND: 'PRI.LOT_NOT_FOUND',
  LOT_PRODUCT_MISMATCH: 'PRI.LOT_PRODUCT_MISMATCH',
  MISSING_DATA: 'PRI.MISSING_DATA',
  INVALID_DATE: 'PRI.INVALID_DATE',
  IDEMPOTENCY_KEY_REQUIRED: 'PRI.IDEMPOTENCY',
  JOB_NOT_FOUND: 'PRI.JOB_NOT_FOUND',
  JOB_STATE: 'PRI.JOB_STATE',
  AGENT_REQUIRED: 'PRI.AGENT_REQUIRED',
} as const;

export const PRINT_TEMPLATE_KINDS = ['ZPL', 'HTML'] as const;
export type PrintTemplateKind = (typeof PRINT_TEMPLATE_KINDS)[number];

export const LABEL_PLACEHOLDERS = [
  'today',
  'productionDate',
  'packDate',
  'dlc',
  'lotCode',
  'productName',
  'productSku',
  'netWeight',
  'customerName',
] as const;

export type LabelPlaceholder = (typeof LABEL_PLACEHOLDERS)[number];

export const PRINT_AGENT_STALE_MS = 90_000;
export const PRINT_JOB_CLAIM_TIMEOUT_MS = 5 * 60_000;
export const PRINT_MAX_COPIES = 20;
/** Order lines print one label per kg/L — a 120 kg line is legitimate. */
export const PRINT_MAX_ORDER_COPIES = 500;
