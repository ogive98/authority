/** AUTHORITY X — preparation contracts; no business writes. */

export type CurrencyCode = "TND";

export type EntityKind =
  | "supplier"
  | "customer"
  | "employee"
  | "contact"
  | "vehicle";

export type ResolvedEntity = {
  id: string;
  kind: EntityKind;
  label: string;
  aliases: string[];
};

export type CommandOperation =
  | "purchase"
  | "sale"
  | "supplier_payment"
  | "customer_receipt"
  | "fuel_fill"
  | "customer_statement"
  | "salary_payment"
  | "transfer"
  | "expense"
  | "journal"
  | "unknown";

export type ParsedCommand = {
  raw: string;
  personToken: string | null;
  amount: number | null;
  currency: CurrencyCode | null;
  confidence: number;
  /** Optional only for the legacy local parser used by selftests. */
  quantity?: string | null;
  uom?: string | null;
  operation?: CommandOperation;
  productToken?: string | null;
  amountDecimal?: string | null;
  issues?: string[];
  unitPrice?: number | null;
  unitPriceDecimal?: string | null;
  computed?: boolean;
};

export type PreparedCommand = ParsedCommand & {
  quantity: string | null;
  uom: string | null;
  operation: CommandOperation;
  productToken: string | null;
  amountDecimal: string | null;
  issues: string[];
};

export type ActionId =
  | "fuel_fill"
  | "customer_statement"
  | "purchase"
  | "sale"
  | "salary_payment"
  | "salary_advance"
  | "transfer"
  | "ap_payment"
  | "ar_payment"
  | "cash_collection"
  | "expense"
  | "journal"
  | "open_entity";

export type ActionDef = {
  id: ActionId;
  icon: string;
  title: string;
  module: string;
  route: string;
  /** Preferred entity kinds for ranking */
  entityKinds: EntityKind[];
};

export type SuggestionProduct = {
  id: string;
  sku: string;
  name: string;
  uom: string;
  supplierProductId?: string;
  catalogueVersion?: number;
  price: {
    id: string;
    unitPrice: string;
    priceBasis: "HT" | "TTC";
    uom: string;
    validFrom: string;
    taxCodeId: string | null;
    revision: number;
  } | null;
};

export type ScoredSuggestion = {
  id: string;
  actionId: ActionId;
  icon: string;
  title: string;
  description: string;
  route: string;
  score: number;
  relevance?: "high";
  entity: ResolvedEntity | null;
  amount: number | null;
  currency: CurrencyCode | null;
  /** Always supplied by the API bridge; optional for local ranking selftests. */
  product?: SuggestionProduct | null;
  requirements?: string[];
};

export type SuggestResult = {
  parsed: ParsedCommand;
  entities: ResolvedEntity[];
  ambiguous: boolean;
  suggestions: ScoredSuggestion[];
};

export const X_OPERATIONS = ["purchase", "sale", "ap_payment", "ar_payment", "salary_payment", "transfer", "expense", "journal"] as const;
export type XOperation = typeof X_OPERATIONS[number];
export const X_ACTIONS = ["receive_purchase", "record_sale", "record_payment", "post_accounting", "transfer_order", "withholding_attestation", "export_pdf", "export_excel", "print_preview"] as const;
export type XAction = typeof X_ACTIONS[number];
export type XPaymentMethod = "transfer" | "cheque" | "cash";

export type IntentActionsPreviewInput = {
  raw: string;
  suggestionId: string;
  /** Only an entity explicitly chosen during disambiguation, never a suggestion's supplier. */
  entity?: ResolvedEntity | null;
  /** Explicitly selected real posted purchase line; the server re-reads it. */
  recentPurchaseId?: string;
  at?: string;
  actions?: XAction[];
  paymentMethod?: XPaymentMethod;
  signal?: AbortSignal;
};

export type IntentActionsPreview = {
  mode: "preview";
  operation: XOperation;
  suggestion: Omit<ScoredSuggestion, "entity" | "product" | "requirements"> & {
    entity: (Pick<ResolvedEntity, "id" | "kind" | "label"> & { source: "api" }) | null;
    product: SuggestionProduct | null;
    requirements: string[];
    prefill: Record<string, string>;
  };
  parsed: PreparedCommand;
  at: string;
  actions: Array<{
    id: XAction;
    label: string;
    dependencies: XAction[];
    requiresAny: XAction[];
    available: boolean;
    unavailableReason: string | null;
  }>;
  selectedActions: XAction[];
  paymentMethod: XPaymentMethod | null;
  issues: string[];
  requirements: string[];
  profileVersion: number;
  notice: string;
};

export type IntentActionProfile = {
  operation: XOperation;
  actions: XAction[];
  version: number;
};
