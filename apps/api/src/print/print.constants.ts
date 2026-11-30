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
/** A failed job is retried with backoff this many times before it stays FAILED. */
export const PRINT_MAX_ATTEMPTS = 3;
export const PRINT_RETRY_BASE_MS = 30_000;
export const PRINT_RETRY_MAX_MS = 15 * 60_000;
export const PRINT_MAX_COPIES = 20;
/** Order lines print one label per kg/L — a 120 kg line is legitimate. */
export const PRINT_MAX_ORDER_COPIES = 500;

/** Delay before re-queueing a failed job whose claim attempt count is `attempts`. */
export function printRetryDelayMs(attempts: number): number {
  const n = Math.max(1, Math.trunc(attempts));
  return Math.min(PRINT_RETRY_BASE_MS * 2 ** (n - 1), PRINT_RETRY_MAX_MS);
}

export function printShouldRetry(attempts: number): boolean {
  return attempts < PRINT_MAX_ATTEMPTS;
}

export type PrintAgentRoute = { templateId: string; printerName: string };

export function parseAgentRoutes(value: unknown): PrintAgentRoute[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const row = entry as Record<string, unknown>;
    const templateId =
      typeof row.templateId === 'string' ? row.templateId.trim() : '';
    const printerName =
      typeof row.printerName === 'string' ? row.printerName.trim() : '';
    return templateId && printerName ? [{ templateId, printerName }] : [];
  });
}

/** Explicit job printer wins, then the template route, then the agent default. */
export function resolveAgentPrinter(input: {
  jobPrinterName: string | null | undefined;
  templateId: string;
  routes: PrintAgentRoute[];
  defaultPrinter: string | null | undefined;
}): string | null {
  if (input.jobPrinterName?.trim()) return input.jobPrinterName.trim();
  const route = input.routes.find((r) => r.templateId === input.templateId);
  if (route) return route.printerName;
  return input.defaultPrinter?.trim() || null;
}
