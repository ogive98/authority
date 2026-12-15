/** API-only preparation bridge. Never manufactures entities or suggestions. */

import type {
  PreparedCommand,
  ResolvedEntity,
  SuggestResult,
  ScoredSuggestion,
  SuggestionProduct,
  IntentActionsPreviewInput,
  IntentActionsPreview,
  IntentActionProfile,
  XAction,
  XOperation,
  XPaymentMethod,
} from "./types";
import { X_ACTIONS, X_OPERATIONS } from "./types";
export type { XPaymentMethod } from "./types";
import { deviceAuthHeaders } from "../device-auth";
import { xLocaleHeaders } from "../lib/i18n/locale";

const API_BASE =
  (import.meta as { env?: { VITE_AUTHORITY_API?: string } }).env
    ?.VITE_AUTHORITY_API ?? "http://127.0.0.1:3001";

export type BridgeMeta = {
  source: "api";
  correlationId?: string;
  online: boolean;
};

export type BridgeResult = SuggestResult & {
  parsed: PreparedCommand;
  suggestions: Array<
    ScoredSuggestion & {
      product: SuggestionProduct | null;
      requirements: string[];
    }
  >;
  notices: string[];
  bridge: BridgeMeta;
  openWorkflow: { href: string; prefill: Record<string, string> } | null;
};

type ThunderPrepareResponse = {
  correlationId: string;
  /** Transport service label; entity provenance below is exclusively API. */
  source: "thunder";
  parsed: PreparedCommand;
  entities: Array<{
    id: string;
    kind: ResolvedEntity["kind"];
    label: string;
    score: number;
    source: "api";
  }>;
  ambiguous: boolean;
  notices: string[];
  suggestions: Array<{
    id: string;
    actionId: ScoredSuggestion["actionId"];
    icon: string;
    title: string;
    description: string;
    route: string;
    score: number;
    relevance?: "high";
    prefill: Record<string, string>;
    entity: {
      id: string;
      kind: ResolvedEntity["kind"];
      label: string;
      source: "api";
    } | null;
    amount: number | null;
    currency: string | null;
    product: SuggestionProduct | null;
    requirements: string[];
  }>;
  openWorkflow: { href: string; prefill: Record<string, string> } | null;
};

function mapThunder(res: ThunderPrepareResponse): BridgeResult {
  const isTextList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((item) => typeof item === "string");
  if (
    !res.parsed ||
    !isTextList(res.parsed.issues) ||
    !isTextList(res.notices) ||
    !Array.isArray(res.entities) ||
    !Array.isArray(res.suggestions) ||
    res.entities.some((e) => e.source !== "api") ||
    res.suggestions.some(
      (s) =>
        (s.entity && s.entity.source !== "api") ||
        !isTextList(s.requirements) ||
        !("product" in s),
    )
  ) {
    throw new Error("Invalid API preparation contract");
  }
  return {
    parsed: res.parsed,
    entities: res.entities.map((e) => ({
      id: e.id,
      kind: e.kind,
      label: e.label,
      aliases: [e.label],
    })),
    ambiguous: res.ambiguous,
    suggestions: res.suggestions.map((s) => ({
      id: s.id,
      actionId: s.actionId,
      icon: s.icon,
      title: s.title,
      description: s.description,
      route: s.route,
      score: s.score,
      relevance: s.relevance,
      entity: s.entity
        ? {
            id: s.entity.id,
            kind: s.entity.kind,
            label: s.entity.label,
            aliases: [s.entity.label],
          }
        : null,
      amount: s.amount,
      currency: (s.currency as ScoredSuggestion["currency"]) ?? null,
      product: s.product,
      requirements: s.requirements,
    })),
    notices: res.notices,
    openWorkflow: res.openWorkflow,
    bridge: {
      source: "api",
      correlationId: res.correlationId,
      online: true,
    },
  };
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  );
}

export async function prepareIntent(input: {
  raw: string;
  entity?: ResolvedEntity | null;
  recentPurchaseId?: string;
  signal?: AbortSignal;
}): Promise<BridgeResult> {
  input.signal?.throwIfAborted();
  const raw = input.raw.trim();
  if (!raw && !input.recentPurchaseId) {
    return {
      parsed: {
        raw: "",
        personToken: null,
        amount: null,
        currency: null,
        confidence: 0,
        quantity: null,
        uom: null,
        operation: "unknown",
        productToken: null,
        amountDecimal: null,
        issues: [],
      },
      entities: [],
      ambiguous: false,
      suggestions: [],
      notices: [],
      openWorkflow: null,
      bridge: { source: "api", online: false },
    };
  }

  const body: Record<string, unknown> = { raw };
  if (input.entity) {
    body.entityId = input.entity.id;
    body.entityKind = input.entity.kind;
  }
  if (input.recentPurchaseId) body.recentPurchaseId = input.recentPurchaseId;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/thunder/intents/prepare`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...deviceAuthHeaders(),
        ...xLocaleHeaders(),
      },
      body: JSON.stringify(body),
      signal: input.signal,
    });
  } catch (error) {
    input.signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new Error(
      "API AUTHORITY injoignable. Vérifiez votre connexion et que AUTHORITY est démarré, puis réessayez.",
    );
  }

  input.signal?.throwIfAborted();
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error(
        "Authentification requise (401). Reconnectez-vous à AUTHORITY ou appairez à nouveau ce poste, puis réessayez.",
      );
    }
    if (res.status === 403) {
      throw new Error(
        "Accès refusé (403). Vérifiez la société active et vos droits auprès de votre administrateur, puis réessayez.",
      );
    }
    throw new Error(
      `API AUTHORITY indisponible (HTTP ${res.status}). Vérifiez votre saisie et réessayez ; si le problème persiste, contactez votre administrateur.`,
    );
  }

  try {
    const json = (await res.json()) as ThunderPrepareResponse;
    input.signal?.throwIfAborted();
    return mapThunder(json);
  } catch (error) {
    input.signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new Error(
      "Réponse AUTHORITY invalide. Réessayez ; si le problème persiste, contactez votre administrateur.",
    );
  }
}

export class IntentActionError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "IntentActionError";
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const textList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");
const actionList = (value: unknown): value is XAction[] =>
  textList(value) && new Set(value).size === value.length &&
  value.every((id) => (X_ACTIONS as readonly string[]).includes(id));
const versionNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647;
const nullableText = (value: unknown) => value === null || typeof value === "string";
const decimal = (value: unknown) => value === null || (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value));
const sameActions = (a: XAction[], b: XAction[]) => a.length === b.length && a.every((id) => b.includes(id));

function isActionsPreview(value: unknown): value is IntentActionsPreview {
  if (!record(value) || value.mode !== "preview" ||
      !(X_OPERATIONS as readonly unknown[]).includes(value.operation) ||
      typeof value.at !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.at) ||
      !versionNumber(value.profileVersion) || typeof value.notice !== "string" ||
      !textList(value.issues) || !textList(value.requirements) ||
      !actionList(value.selectedActions) || !Array.isArray(value.actions) ||
      ![null, "transfer", "cheque", "cash"].includes(value.paymentMethod as string | null)) return false;
  const { parsed, suggestion } = value;
  if (!record(parsed) || !decimal(parsed.amountDecimal) || !textList(parsed.issues) ||
      !nullableText(parsed.quantity) || !nullableText(parsed.uom) || !nullableText(parsed.currency) ||
      !record(suggestion) || typeof suggestion.id !== "string" || suggestion.actionId !== value.operation ||
      typeof suggestion.title !== "string" || typeof suggestion.description !== "string" ||
      typeof suggestion.route !== "string" || !suggestion.route.startsWith("/") ||
      !record(suggestion.prefill) || suggestion.prefill.at !== value.at ||
      !textList(suggestion.requirements)) return false;
  const entity = suggestion.entity;
  if (entity !== null && (!record(entity) || entity.source !== "api" || typeof entity.id !== "string" ||
      typeof entity.label !== "string" || !["supplier", "customer", "employee", "contact", "vehicle"].includes(entity.kind as string))) return false;
  const product = suggestion.product;
  if (product !== null) {
    if (!record(product) || typeof product.id !== "string" || typeof product.name !== "string" ||
        typeof product.sku !== "string" || typeof product.uom !== "string") return false;
    if (product.price !== null && (!record(product.price) || typeof product.price.unitPrice !== "string" ||
        !decimal(product.price.unitPrice) || !["HT", "TTC"].includes(product.price.priceBasis as string) ||
        typeof product.price.uom !== "string")) return false;
  }
  const ids = value.actions.map((action: unknown) => record(action) ? action.id : null);
  if (!actionList(ids) || !value.selectedActions.every((id) => ids.includes(id))) return false;
  return value.actions.every((action: unknown) => record(action) && typeof action.label === "string" &&
    typeof action.available === "boolean" && nullableText(action.unavailableReason) &&
    actionList(action.dependencies) && action.dependencies.every((id) => ids.includes(id)) &&
    actionList(action.requiresAny) && action.requiresAny.every((id) => ids.includes(id)));
}

async function actionRequest<T>(
  path: "actions/preview" | "action-profile" | "preferences",
  method: "POST" | "PUT",
  body: object,
  signal: AbortSignal | undefined,
  valid: (value: unknown) => value is T,
): Promise<T> {
  signal?.throwIfAborted();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/thunder/intents/${path}`, {
      method, credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...deviceAuthHeaders(), ...xLocaleHeaders() },
      body: JSON.stringify(body), signal,
    });
  } catch (error) {
    signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new IntentActionError("API AUTHORITY injoignable. Vérifiez votre connexion. Si un profil était en cours d’enregistrement, rechargez sa version avant tout nouvel essai.");
  }
  signal?.throwIfAborted();
  if (!res.ok) {
    let detail = "";
    try {
      const data: unknown = await res.json();
      if (record(data)) detail = typeof data.message === "string" ? data.message : textList(data.message) ? data.message.join(" · ") : "";
    } catch (error) {
      signal?.throwIfAborted();
      if (isAbortError(error)) throw error;
    }
    signal?.throwIfAborted();
    const message = res.status === 401
      ? "Authentification requise (401). Reconnectez-vous à AUTHORITY ou appairez à nouveau ce poste."
      : res.status === 403
        ? "Accès refusé (403). Vérifiez la société active et vos droits."
        : res.status === 409
          ? "Le profil a changé (409). Rechargez explicitement sa version avant de l’enregistrer à nouveau."
          : `API AUTHORITY (HTTP ${res.status}). Actualisez les contrôles ou revenez à la saisie.`;
    throw new IntentActionError(`${message}${detail ? ` ${detail}` : ""}`, res.status);
  }
  try {
    const value: unknown = await res.json();
    signal?.throwIfAborted();
    if (!valid(value)) throw new Error("Invalid action contract");
    return value;
  } catch (error) {
    signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new IntentActionError("Réponse AUTHORITY invalide. Actualisez les contrôles ; pour un enregistrement de profil incertain, rechargez sa version.");
  }
}

export function previewIntentActions(input: IntentActionsPreviewInput): Promise<IntentActionsPreview> {
  return actionRequest("actions/preview", "POST", {
    raw: input.raw.trim(), suggestionId: input.suggestionId,
    ...(input.entity ? { entityId: input.entity.id, entityKind: input.entity.kind } : {}),
    ...(input.recentPurchaseId ? { recentPurchaseId: input.recentPurchaseId } : {}),
    ...(input.at !== undefined ? { at: input.at } : {}),
    ...(input.actions !== undefined ? { actions: input.actions } : {}),
    ...(input.paymentMethod !== undefined ? { paymentMethod: input.paymentMethod } : {}),
  }, input.signal, (value): value is IntentActionsPreview =>
    isActionsPreview(value) && value.suggestion.id === input.suggestionId &&
    (input.at === undefined || value.at === input.at) &&
    value.paymentMethod === (input.paymentMethod ?? null) &&
    (input.actions === undefined || sameActions(value.selectedActions, input.actions)));
}

export type IntentAliasEntry = { alias: string; raw: string };
export type IntentAliasList = { aliases: IntentAliasEntry[]; version: number };

const aliasEntry = (value: unknown): value is IntentAliasEntry =>
  record(value) &&
  typeof value.alias === "string" &&
  typeof value.raw === "string";
const aliasList = (value: unknown): value is IntentAliasList =>
  record(value) &&
  Array.isArray(value.aliases) &&
  value.aliases.every(aliasEntry) &&
  versionNumber(value.version);

async function aliasRequest<T>(
  method: "GET" | "PUT",
  body: object | undefined,
  signal: AbortSignal | undefined,
  valid: (value: unknown) => value is T,
): Promise<T> {
  signal?.throwIfAborted();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/thunder/intents/aliases`, {
      method,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...deviceAuthHeaders(),
        ...xLocaleHeaders(),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal,
    });
  } catch (error) {
    signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new IntentActionError(
      "Raccourcis indisponibles : API AUTHORITY injoignable. Vérifiez votre connexion.",
    );
  }
  signal?.throwIfAborted();
  if (!res.ok) {
    let detail = "";
    try {
      const data: unknown = await res.json();
      if (record(data))
        detail =
          typeof data.message === "string"
            ? data.message
            : textList(data.message)
              ? data.message.join(" · ")
              : "";
    } catch (error) {
      signal?.throwIfAborted();
      if (isAbortError(error)) throw error;
    }
    const message =
      res.status === 401
        ? "Authentification requise (401). Reconnectez-vous à AUTHORITY ou appairez ce poste."
        : res.status === 403
          ? "Accès refusé (403). Vérifiez vos droits."
          : res.status === 409
            ? "Les raccourcis ont changé (409). Rechargez-les avant de réessayer."
            : `API AUTHORITY (HTTP ${res.status}). Réessayez.`;
    throw new IntentActionError(
      `${message}${detail ? ` ${detail}` : ""}`,
      res.status,
    );
  }
  try {
    const value: unknown = await res.json();
    signal?.throwIfAborted();
    if (!valid(value)) throw new Error("Invalid alias contract");
    return value;
  } catch (error) {
    signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new IntentActionError("Réponse AUTHORITY invalide. Réessayez.");
  }
}

export function listIntentAliases(signal?: AbortSignal): Promise<IntentAliasList> {
  return aliasRequest("GET", undefined, signal, aliasList);
}

export function saveIntentAliases(input: {
  aliases: IntentAliasEntry[];
  version: number;
  signal?: AbortSignal;
}): Promise<IntentAliasList> {
  return aliasRequest(
    "PUT",
    { aliases: input.aliases, version: input.version },
    input.signal,
    (value): value is IntentAliasList =>
      aliasList(value) && value.version === input.version + 1,
  );
}

export type RecentPurchase = {
  id: string;
  supplier: { id: string; code: string; label: string };
  product: { id: string; sku: string; name: string; uom: string };
  quantity: string;
  unitPrice: string;
  amount: string;
  currency: string;
  lastAt: string;
  receiptNumber: string;
  poNumber: string;
  occurrences: number;
  raw: string;
};

export type RecentPurchases = {
  purchases: RecentPurchase[];
  restricted: boolean;
  truncated: boolean;
};

const recentPurchaseEntry = (value: unknown): value is RecentPurchase =>
  record(value) &&
  typeof value.id === "string" &&
  record(value.supplier) &&
  typeof value.supplier.id === "string" &&
  typeof value.supplier.code === "string" &&
  typeof value.supplier.label === "string" &&
  record(value.product) &&
  typeof value.product.id === "string" &&
  typeof value.product.sku === "string" &&
  typeof value.product.name === "string" &&
  typeof value.product.uom === "string" &&
  typeof value.quantity === "string" &&
  /^\d+(?:\.\d{1,3})?$/.test(value.quantity) &&
  typeof value.unitPrice === "string" &&
  /^\d+\.\d{3}$/.test(value.unitPrice) &&
  typeof value.amount === "string" &&
  /^\d+\.\d{3}$/.test(value.amount) &&
  typeof value.currency === "string" &&
  typeof value.lastAt === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value.lastAt) &&
  typeof value.receiptNumber === "string" &&
  typeof value.poNumber === "string" &&
  typeof value.occurrences === "number" &&
  Number.isInteger(value.occurrences) &&
  value.occurrences >= 1 &&
  typeof value.raw === "string";

const recentPurchases = (value: unknown): value is RecentPurchases =>
  record(value) &&
  Array.isArray(value.purchases) &&
  value.purchases.every(recentPurchaseEntry) &&
  typeof value.restricted === "boolean" &&
  typeof value.truncated === "boolean";

export function listRecentPurchases(
  input: { limit?: number; days?: number; signal?: AbortSignal } = {},
): Promise<RecentPurchases> {
  const params: string[] = [];
  if (input.limit !== undefined) params.push(`limit=${input.limit}`);
  if (input.days !== undefined) params.push(`days=${input.days}`);
  const suffix = params.length ? `?${params.join("&")}` : "";
  return (async () => {
    input.signal?.throwIfAborted();
    let res: Response;
    try {
      res = await fetch(
        `${API_BASE}/api/v1/thunder/intents/recent-purchases${suffix}`,
        {
          method: "GET",
          credentials: "include",
          headers: {
            Accept: "application/json",
            ...deviceAuthHeaders(),
            ...xLocaleHeaders(),
          },
          signal: input.signal,
        },
      );
    } catch (error) {
      input.signal?.throwIfAborted();
      if (isAbortError(error)) throw error;
      throw new IntentActionError(
        "Achats récents indisponibles : API AUTHORITY injoignable.",
      );
    }
    input.signal?.throwIfAborted();
    if (!res.ok) {
      input.signal?.throwIfAborted();
      const message =
        res.status === 401
          ? "Authentification requise (401). Reconnectez-vous à AUTHORITY ou appairez ce poste."
          : res.status === 403
            ? "Accès refusé (403). Vérifiez vos droits."
            : `Achats récents indisponibles (HTTP ${res.status}). Réessayez.`;
      throw new IntentActionError(message, res.status);
    }
    try {
      const value: unknown = await res.json();
      input.signal?.throwIfAborted();
      if (!recentPurchases(value))
        throw new Error("Invalid recent purchases contract");
      return value;
    } catch (error) {
      input.signal?.throwIfAborted();
      if (isAbortError(error)) throw error;
      throw new IntentActionError("Réponse AUTHORITY invalide. Réessayez.");
    }
  })();
}

export type ActionProfile = {
  operation: XOperation;
  actions: Array<{
    id: XAction;
    label: string;
    dependencies: XAction[];
    requiresAny: XAction[];
  }>;
  selectedActions: XAction[];
  version: number;
};

export type ActionProfiles = { profiles: ActionProfile[] };

export type XPreferences = {
  defaultPaymentMethod: XPaymentMethod | null;
  autoActions: XAction[];
  version: number;
};

const actionGraphEntry = (
  value: unknown,
): value is ActionProfile["actions"][number] =>
  record(value) &&
  typeof value.id === "string" &&
  (X_ACTIONS as readonly string[]).includes(value.id) &&
  typeof value.label === "string" &&
  actionList(value.dependencies) &&
  actionList(value.requiresAny);

const actionProfile = (value: unknown): value is ActionProfile => {
  if (
    !record(value) ||
    typeof value.operation !== "string" ||
    !(X_OPERATIONS as readonly string[]).includes(value.operation) ||
    !versionNumber(value.version) ||
    !Array.isArray(value.actions) ||
    !actionList(value.selectedActions)
  )
    return false;
  const actions = value.actions as ActionProfile["actions"];
  const ids = actions.map((action) => action.id);
  return (
    actions.every(actionGraphEntry) &&
    new Set(ids).size === ids.length &&
    value.selectedActions.every((id) => ids.includes(id)) &&
    actions.every(
      (action) =>
        action.dependencies.every((id) => ids.includes(id)) &&
        action.requiresAny.every((id) => ids.includes(id)),
    )
  );
};

const actionProfiles = (value: unknown): value is ActionProfiles =>
  record(value) &&
  Array.isArray(value.profiles) &&
  value.profiles.every(actionProfile) &&
  new Set((value.profiles as ActionProfile[]).map((p) => p.operation)).size ===
    value.profiles.length;

const xPreferences = (value: unknown): value is XPreferences =>
  record(value) &&
  actionList(value.autoActions) &&
  (value.defaultPaymentMethod === null ||
    ["transfer", "cheque", "cash"].includes(
      value.defaultPaymentMethod as string,
    )) &&
  versionNumber(value.version);

async function readPreferencesRequest<T>(
  path: "action-profiles" | "preferences",
  signal: AbortSignal | undefined,
  valid: (value: unknown) => value is T,
  labels: { offline: string; invalid: string; unavailable: string },
): Promise<T> {
  signal?.throwIfAborted();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/thunder/intents/${path}`, {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...deviceAuthHeaders(),
        ...xLocaleHeaders(),
      },
      signal,
    });
  } catch (error) {
    signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new IntentActionError(labels.offline);
  }
  signal?.throwIfAborted();
  if (!res.ok) {
    const message =
      res.status === 401
        ? "Authentification requise (401). Reconnectez-vous à AUTHORITY ou appairez ce poste."
        : res.status === 403
          ? "Accès refusé (403). Vérifiez vos droits."
          : `${labels.unavailable} (HTTP ${res.status}). Réessayez.`;
    throw new IntentActionError(message, res.status);
  }
  try {
    const value: unknown = await res.json();
    signal?.throwIfAborted();
    if (!valid(value)) throw new Error("Invalid settings contract");
    return value;
  } catch (error) {
    signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new IntentActionError(labels.invalid);
  }
}

export function listActionProfiles(
  input: { signal?: AbortSignal } = {},
): Promise<ActionProfiles> {
  return readPreferencesRequest("action-profiles", input.signal, actionProfiles, {
    offline: "Paramétrage indisponible : API AUTHORITY injoignable.",
    invalid: "Réponse AUTHORITY invalide. Réessayez.",
    unavailable: "Paramétrage indisponible",
  });
}

export function getXPreferences(
  input: { signal?: AbortSignal } = {},
): Promise<XPreferences> {
  return readPreferencesRequest("preferences", input.signal, xPreferences, {
    offline: "Préférences indisponibles : API AUTHORITY injoignable.",
    invalid: "Réponse AUTHORITY invalide. Réessayez.",
    unavailable: "Préférences indisponibles",
  });
}

export function saveXPreferences(input: {
  defaultPaymentMethod: XPaymentMethod | null;
  autoActions: XAction[];
  version: number;
  signal?: AbortSignal;
}): Promise<XPreferences> {
  return actionRequest(
    "preferences",
    "PUT",
    {
      defaultPaymentMethod: input.defaultPaymentMethod,
      autoActions: input.autoActions,
      version: input.version,
    },
    input.signal,
    (value): value is XPreferences =>
      xPreferences(value) &&
      value.defaultPaymentMethod === input.defaultPaymentMethod &&
      sameActions(value.autoActions, input.autoActions) &&
      value.version === input.version + 1,
  );
}

export function saveIntentActionProfile(input: IntentActionProfile & { signal?: AbortSignal }): Promise<IntentActionProfile> {
  return actionRequest("action-profile", "PUT", {
    operation: input.operation, actions: input.actions, version: input.version,
  }, input.signal, (value): value is IntentActionProfile =>
    record(value) && value.operation === input.operation && actionList(value.actions) &&
    sameActions(value.actions, input.actions) && versionNumber(value.version) && value.version === input.version + 1);
}


export type ExecutedDocument = {
  kind: string;
  id: string;
  number: string | null;
  label: string;
};

export type IntentExecuteResult = {
  status: "executed" | "unsupported";
  actionId: string;
  operation: string;
  message: string;
  documents: ExecutedDocument[];
  route: string | null;
  warnings: string[];
};

export type ExecuteIntentInput = {
  raw: string;
  suggestionId: string;
  entity?: ResolvedEntity | null;
  paymentMethod?: XPaymentMethod;
  odometerKm?: number;
  signal?: AbortSignal;
};

const executeResult = (value: unknown): value is IntentExecuteResult =>
  record(value) &&
  (value.status === "executed" || value.status === "unsupported") &&
  typeof value.actionId === "string" &&
  typeof value.operation === "string" &&
  typeof value.message === "string" &&
  nullableText(value.route) &&
  textList(value.warnings) &&
  Array.isArray(value.documents) &&
  value.documents.every(
    (doc) =>
      record(doc) &&
      typeof doc.kind === "string" &&
      typeof doc.id === "string" &&
      nullableText(doc.number) &&
      typeof doc.label === "string",
  );

/** Executes the prepared operation after explicit operator confirmation. */
export async function executeIntent(
  input: ExecuteIntentInput,
): Promise<IntentExecuteResult> {
  input.signal?.throwIfAborted();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/thunder/intents/execute`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...deviceAuthHeaders(),
        ...xLocaleHeaders(),
      },
      body: JSON.stringify({
        raw: input.raw.trim(),
        suggestionId: input.suggestionId,
        confirmed: true,
        ...(input.entity
          ? { entityId: input.entity.id, entityKind: input.entity.kind }
          : {}),
        ...(input.paymentMethod ? { paymentMethod: input.paymentMethod } : {}),
        ...(input.odometerKm !== undefined ? { odometerKm: input.odometerKm } : {}),
      }),
      signal: input.signal,
    });
  } catch (error) {
    input.signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new IntentActionError(
      "API AUTHORITY injoignable. Vérifiez que AUTHORITY est démarré, puis réessayez.",
    );
  }
  input.signal?.throwIfAborted();
  if (!res.ok) {
    let detail = "";
    try {
      const data: unknown = await res.json();
      if (record(data)) {
        detail =
          typeof data.message === "string"
            ? data.message
            : textList(data.message)
              ? data.message.join(" · ")
              : "";
      }
    } catch {
      /* ignore malformed error body */
    }
    const base =
      res.status === 401
        ? "Authentification requise (401). Reconnectez-vous à AUTHORITY."
        : res.status === 403
          ? "Exécution refusée (403)."
          : res.status === 422 || res.status === 400
            ? "Opération refusée."
            : res.status === 409
              ? "Conflit d’état : l’opération n’a pas pu être exécutée."
              : `API AUTHORITY (HTTP ${res.status}).`;
    throw new IntentActionError(
      `${base}${detail ? ` ${detail}` : ""}`,
      res.status,
    );
  }
  try {
    const value: unknown = await res.json();
    input.signal?.throwIfAborted();
    if (!executeResult(value)) throw new Error("Invalid execute contract");
    return value;
  } catch (error) {
    input.signal?.throwIfAborted();
    if (isAbortError(error)) throw error;
    throw new IntentActionError(
      "Réponse AUTHORITY invalide après exécution. Vérifiez l’opération dans AUTHORITY avant de réessayer.",
    );
  }
}
