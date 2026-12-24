import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import {
  executeIntent,
  isAbortError,
  type BridgeResult,
  type IntentExecuteResult,
  type XPaymentMethod,
} from "./engine/bridge";
import type { PreparedCommand, ResolvedEntity } from "./engine/types";

export const EXECUTABLE_ACTIONS = new Set([
  "ap_payment",
  "ar_payment",
  "fuel_fill",
  "salary_advance",
  "purchase",
  "sale",
]);

export type ConfirmContext = {
  raw: string;
  suggestion: BridgeResult["suggestions"][number];
  parsed: PreparedCommand;
  pickedEntity: ResolvedEntity | null;
};

const METHOD_LABELS: Array<{ value: XPaymentMethod; label: string }> = [
  { value: "transfer", label: "Virement" },
  { value: "cash", label: "Espèces" },
  { value: "cheque", label: "Chèque" },
];

export function IntentConfirmDialog({
  context,
  defaultMethod,
  onClose,
  onOpenScreen,
  onExecuted,
}: {
  context: ConfirmContext;
  defaultMethod: XPaymentMethod | null;
  onClose: () => void;
  onOpenScreen: (route: string) => void;
  onExecuted: (result: IntentExecuteResult) => void;
}) {
  const { raw, suggestion, parsed, pickedEntity } = context;
  const actionId = suggestion.actionId;
  const executable = EXECUTABLE_ACTIONS.has(actionId);
  const needsMethod =
    actionId === "ap_payment" ||
    actionId === "ar_payment" ||
    actionId === "salary_advance";
  const [method, setMethod] = useState<XPaymentMethod>(defaultMethod ?? "transfer");
  const [odometer, setOdometer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState<string | null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onClose]);

  const amountLabel =
    parsed.amountDecimal ??
    (suggestion.amount != null ? String(suggestion.amount) : null);
  const computedFromCatalogue =
    parsed.amount == null &&
    suggestion.amount != null &&
    !parsed.computed &&
    suggestion.product?.price != null &&
    parsed.quantity != null;
  const calculation =
    parsed.computed && parsed.unitPriceDecimal && parsed.amountDecimal
      ? `${parsed.quantity ?? ""} ${parsed.uom ?? suggestion.product?.uom ?? ""} × ${parsed.unitPriceDecimal} TND = ${parsed.amountDecimal} TND`
      : computedFromCatalogue
        ? `${parsed.quantity} ${parsed.uom ?? suggestion.product?.uom ?? ""} × ${suggestion.product?.price?.unitPrice} TND = ${suggestion.amount} TND ${suggestion.product?.price?.priceBasis ?? ""}`.trim()
        : null;

  const missing = useMemo(() => {
    if (!executable) return [];
    const list: string[] = [];
    const effectiveAmount = parsed.amount ?? suggestion.amount;
    if (actionId === "ap_payment" || actionId === "ar_payment" || actionId === "salary_advance") {
      if (!effectiveAmount || effectiveAmount <= 0) list.push("Montant à préciser dans la saisie.");
      if (actionId !== "salary_advance" && !suggestion.entity) list.push("Contact introuvable.");
      if (actionId === "ar_payment" && method === "cheque") {
        list.push("Le chèque exige les détails de l’instrument : ouvrez l’écran pré-rempli.");
      }
    }
    if (actionId === "fuel_fill") {
      if (!parsed.quantity || Number(parsed.quantity) <= 0) list.push("Volume en litres manquant (ex. « plein 40 litres 120 TND »).");
      if (!effectiveAmount || effectiveAmount <= 0) list.push("Montant du plein manquant.");
    }
    if (actionId === "purchase" || actionId === "sale") {
      if (!suggestion.product) list.push("Article non reconnu : précisez le nom du produit.");
      if (!parsed.quantity || Number(parsed.quantity) <= 0) list.push("Quantité manquante.");
      if (actionId === "sale" && !effectiveAmount) {
        list.push("Prix unitaire ou montant manquant (ex. « 10 u lait à 5 dt vente Ahmed »).");
      }
    }
    return list;
  }, [actionId, executable, method, parsed.amount, parsed.quantity, suggestion.amount, suggestion.entity, suggestion.product]);

  async function onExecute() {
    if (busyRef.current || missing.length > 0 || !mounted.current) return;
    busyRef.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    setError(null);
    setUnsupported(null);
    try {
      const entity =
        pickedEntity ??
        (suggestion.entity
          ? {
              id: suggestion.entity.id,
              kind: suggestion.entity.kind,
              label: suggestion.entity.label,
              aliases: suggestion.entity.aliases,
            }
          : null);
      const odo = odometer.trim() ? Number(odometer.replace(",", ".")) : NaN;
      const result = await executeIntent({
        raw,
        suggestionId: suggestion.id,
        entity,
        paymentMethod: needsMethod ? method : undefined,
        odometerKm:
          actionId === "fuel_fill" && Number.isFinite(odo) ? odo : undefined,
        signal: controller.signal,
      });
      if (!mounted.current || controller.signal.aborted) return;
      if (result.status === "unsupported") {
        setUnsupported(result.message);
        return;
      }
      onExecuted(result);
    } catch (err) {
      if (
        !mounted.current ||
        controller.signal.aborted ||
        isAbortError(err)
      ) {
        return;
      }
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const entityLabel = suggestion.entity?.label ?? pickedEntity?.label ?? null;
  const productLabel = suggestion.product
    ? `${suggestion.product.sku} — ${suggestion.product.name}`
    : null;

  return (
    <div
      className="axx-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Confirmer : ${suggestion.title}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="axx-modal-card">
        <div className="axx-modal-head">
          <div className="min-w-0">
            <p className="axx-eyebrow">Confirmation</p>
            <h2 className="axx-modal-title">{suggestion.title}</h2>
          </div>
          <button
            type="button"
            className="axx-icon-btn"
            aria-label="Fermer la confirmation"
            onClick={onClose}
            disabled={busy}
          >
            ×
          </button>
        </div>

        <div className="axx-recap">
          <div className="axx-recap-row">
            <span>Saisie</span>
            <strong>{raw}</strong>
          </div>
          {entityLabel ? (
            <div className="axx-recap-row">
              <span>Contact</span>
              <strong>{entityLabel}</strong>
            </div>
          ) : null}
          {productLabel ? (
            <div className="axx-recap-row">
              <span>Article</span>
              <strong>
                {productLabel}
                {parsed.quantity
                  ? ` · ${parsed.quantity} ${parsed.uom ?? suggestion.product?.uom ?? ""}`
                  : ""}
              </strong>
            </div>
          ) : null}
          {calculation ? (
            <div className="axx-recap-row">
              <span>Calcul automatique</span>
              <strong>{calculation}</strong>
            </div>
          ) : null}
          {amountLabel != null ? (
            <div className="axx-recap-row">
              <span>
                {parsed.computed || computedFromCatalogue
                  ? "Montant calculé"
                  : "Montant"}
              </span>
              <strong>{amountLabel} TND</strong>
            </div>
          ) : null}
        </div>

        {needsMethod ? (
          <label className="axx-field">
            <span>Mode de règlement</span>
            <select
              value={method}
              onChange={(event) =>
                setMethod(event.target.value as XPaymentMethod)
              }
              disabled={busy}
            >
              {METHOD_LABELS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {actionId === "fuel_fill" ? (
          <label className="axx-field">
            <span>Kilométrage (optionnel — dernier relevé sinon)</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              value={odometer}
              onChange={(event) => setOdometer(event.target.value)}
              placeholder="ex. 125400"
              disabled={busy}
            />
          </label>
        ) : null}

        {suggestion.requirements.length > 0 ? (
          <ul className="axx-requirements">
            {suggestion.requirements.slice(0, 4).map((req) => (
              <li key={req}>{req}</li>
            ))}
          </ul>
        ) : null}

        {!executable ? (
          <div className="axx-note">
            <AlertTriangle size={14} aria-hidden />
            <span>
              Aucune opération enregistrée : ouverture de l’écran AUTHORITY uniquement.
            </span>
          </div>
        ) : null}
        {missing.length > 0 ? (
          <div className="axx-note axx-note-warn">
            <AlertTriangle size={14} aria-hidden />
            <span>{missing.join(" ")}</span>
          </div>
        ) : null}
        {unsupported ? (
          <div className="axx-note axx-note-warn">
            <AlertTriangle size={14} aria-hidden />
            <span>{unsupported}</span>
          </div>
        ) : null}
        {error ? (
          <div className="axx-note axx-note-danger" role="alert">
            <AlertTriangle size={14} aria-hidden />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="axx-modal-actions">
          <button
            type="button"
            className="axx-btn axx-btn-ghost"
            onClick={onClose}
            disabled={busy}
          >
            Annuler
          </button>
          <button
            type="button"
            className="axx-btn axx-btn-secondary"
            onClick={() => onOpenScreen(suggestion.route)}
            disabled={busy}
          >
            <ArrowUpRight size={14} aria-hidden />
            Ouvrir l’écran pré-rempli
          </button>
          {executable ? (
            <button
              type="button"
              className="axx-btn axx-btn-primary"
              onClick={() => void onExecute()}
              disabled={busy || missing.length > 0}
            >
              {busy ? (
                <Loader2 size={14} className="axx-spin" aria-hidden />
              ) : (
                <ShieldCheck size={14} aria-hidden />
              )}
              {busy ? "Exécution…" : "Confirmer et exécuter"}
            </button>
          ) : (
            <button
              type="button"
              className="axx-btn axx-btn-primary"
              onClick={() => onOpenScreen(suggestion.route)}
              disabled={busy}
            >
              <CheckCircle2 size={14} aria-hidden />
              Ouvrir dans AUTHORITY
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
