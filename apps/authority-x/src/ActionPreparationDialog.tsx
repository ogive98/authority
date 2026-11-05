import { useEffect, useRef, useState } from "react";
import { isAbortError, previewIntentActions, saveIntentActionProfile } from "./engine/bridge";
import { applyActionDefaults } from "./engine/preferences";
import type { IntentActionsPreview, ResolvedEntity, ScoredSuggestion, XAction, XPaymentMethod } from "./engine/types";

type Draft = { actions?: XAction[]; at?: string; paymentMethod?: XPaymentMethod };
type Props = {
  raw: string;
  suggestion: ScoredSuggestion;
  pickedEntity: ResolvedEntity | null;
  isCurrent: () => boolean;
  onBack: () => void;
  recentPurchaseId?: string;
  initialActions?: XAction[];
  initialPaymentMethod?: XPaymentMethod;
  autoActions?: XAction[];
  defaultPaymentMethod?: XPaymentMethod | null;
  onChoices?: (actions: XAction[]) => void;
  onOpen: () => void;
};

/** Native modal, API-only checks and personal preferences; never executes actions. */
export function ActionPreparationDialog({ raw, suggestion, pickedEntity, isCurrent, onBack, onOpen, recentPurchaseId, initialActions, initialPaymentMethod, autoActions, defaultPaymentMethod, onChoices }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const alive = useRef(true);
  const opening = useRef(false);
  const epoch = useRef(0);
  const checking = useRef<AbortController | null>(null);
  const saving = useRef<AbortController | null>(null);
  const reloadNeeded = useRef(false);
  const draftRef = useRef<Draft>({ actions: initialActions, paymentMethod: initialPaymentMethod });
  const fresh = useRef<{ epoch: number; value: IntentActionsPreview } | null>(null);
  const [draft, setDraft] = useState<Draft>(draftRef.current);
  const [catalogue, setCatalogue] = useState<IntentActionsPreview | null>(null);
  const [preview, setPreview] = useState<IntentActionsPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [mustReload, setMustReload] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const renderedEpoch = epoch.current;

  const current = (generation: number) => alive.current && isCurrent() && epoch.current === generation;
  function requireReload() {
    reloadNeeded.current = true;
    setMustReload(true);
  }
  function invalidate() {
    ++epoch.current;
    checking.current?.abort();
    checking.current = null;
    if (saving.current) {
      // Aborting transport cannot undo a possibly accepted preference write.
      saving.current.abort();
      saving.current = null;
      requireReload();
    }
    fresh.current = null;
    setPreview(null);
    setBusy(false);
    setSaveBusy(false);
    setError(null);
    setSaved(false);
  }
  function edit(update: Partial<Draft>) {
    if (!current(renderedEpoch)) return;
    invalidate();
    draftRef.current = { ...draftRef.current, ...update };
    setDraft(draftRef.current);
  }

  async function refresh(mode: "checks" | "version" | "profile" = "checks", expectedEpoch = renderedEpoch) {
    if (!current(expectedEpoch) || saving.current) return;
    invalidate();
    const generation = epoch.current;
    const snapshot = { ...draftRef.current };
    if (snapshot.at !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.at)) {
      setError("Renseignez une date avant d’actualiser les contrôles.");
      return;
    }
    const ac = new AbortController();
    checking.current = ac;
    setBusy(true);
    try {
      const result = await previewIntentActions({
        raw, suggestionId: suggestion.id, entity: pickedEntity, recentPurchaseId,
        ...snapshot, actions: mode === "profile" ? undefined : snapshot.actions,
        signal: ac.signal,
      });
      if (!current(generation) || ac.signal.aborted) return;
      // Only the initial load applies personal pre-checks; explicit profile reload replaces them.
      const defaults = snapshot.actions === undefined
        ? applyActionDefaults(result, { autoActions, defaultPaymentMethod })
        : null;
      draftRef.current = {
        ...snapshot, at: result.at,
        actions: mode === "profile" ? result.selectedActions : (defaults?.actions ?? snapshot.actions ?? result.selectedActions),
        paymentMethod: snapshot.paymentMethod ?? defaults?.paymentMethod,
      };
      setDraft(draftRef.current);
      setCatalogue(result);
      setPreview(result);
      fresh.current = { epoch: generation, value: result };
      if (mode !== "checks") {
        reloadNeeded.current = false;
        setMustReload(false);
      }
    } catch (cause) {
      if (!current(generation) || ac.signal.aborted) return;
      setError(isAbortError(cause) ? "Contrôles annulés. Actualisez pour réessayer." : cause instanceof Error ? cause.message : "Contrôles indisponibles. Actualisez ou revenez à la saisie.");
    } finally {
      if (current(generation) && checking.current === ac) {
        checking.current = null;
        setBusy(false);
      }
    }
  }

  async function saveProfile() {
    const checked = fresh.current;
    if (!current(renderedEpoch) || !checked || checked.epoch !== epoch.current ||
        reloadNeeded.current || saving.current || checking.current || checked.value.issues.length) return;
    const generation = epoch.current;
    const ac = new AbortController();
    saving.current = ac;
    setSaveBusy(true);
    setSaved(false);
    setError(null);
    try {
      const result = await saveIntentActionProfile({
        operation: checked.value.operation, actions: [...(draftRef.current.actions ?? [])],
        version: checked.value.profileVersion, signal: ac.signal,
      });
      if (!current(generation) || ac.signal.aborted) return;
      const next = { ...checked.value, profileVersion: result.version };
      fresh.current = { epoch: generation, value: next };
      setPreview(next);
      setSaved(true);
      onChoices?.([...(draftRef.current.actions ?? [])]);
    } catch (cause) {
      if (!current(generation) || ac.signal.aborted) return;
      requireReload();
      fresh.current = null;
      setPreview(null);
      setError(cause instanceof Error ? cause.message : "Enregistrement du profil incertain.");
    } finally {
      if (current(generation) && saving.current === ac) {
        saving.current = null;
        setSaveBusy(false);
      }
    }
  }

  function back() {
    if (!alive.current || !isCurrent()) return;
    alive.current = false;
    ++epoch.current;
    fresh.current = null;
    checking.current?.abort();
    saving.current?.abort();
    // Remove native inertness before App restores focus to its input.
    if (dialogRef.current?.open) dialogRef.current.close();
    onBack();
  }

  function openPrepared() {
    if (!alive.current || !isCurrent()) return;
    // The open button is disabled while a profile save is in flight, so no
    // uncertain write can be dropped by this teardown.
    opening.current = true;
    alive.current = false;
    ++epoch.current;
    fresh.current = null;
    checking.current?.abort();
    checking.current = null;
    if (dialogRef.current?.open) dialogRef.current.close();
    onOpen();
  }

  useEffect(() => {
    alive.current = true;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    void refresh("checks", epoch.current);
    return () => {
      alive.current = false;
      ++epoch.current;
      fresh.current = null;
      checking.current?.abort();
      saving.current?.abort();
      if (dialog?.open) dialog.close();
    };
  }, []);

  const selected = draft.actions ?? [];
  const paymentVisible = selected.includes("record_payment") || selected.includes("transfer_order");
  const labelFor = (id: XAction) => catalogue?.actions.find((action) => action.id === id)?.label ?? id;

  return (
    <dialog
      ref={dialogRef}
      className="ax-action-dialog"
      aria-labelledby="ax-action-title"
      aria-describedby="ax-action-notice"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => { event.preventDefault(); back(); }}
      onClose={() => { if (!dialogRef.current?.open && !opening.current) back(); }}
    >
      <header className="ax-action-header">
        <h1 id="ax-action-title">Configurer les actions</h1>
        <p id="ax-action-notice">Préparation uniquement. L’exécution automatique n’est pas encore connectée. Aucune opération métier n’est enregistrée ici.</p>
      </header>
      <div className="ax-action-content" aria-busy={busy}>
        <h2>{preview?.suggestion.title ?? suggestion.title}</h2>
        <p className="ax-action-raw">{raw}</p>
        <label className="ax-action-field">
          Date de l’opération
          <input type="date" value={draft.at ?? ""} disabled={draft.actions === undefined}
            onChange={(event) => edit({ at: event.target.value })} />
        </label>
        {draft.at === undefined ? <p>La date sera fournie par les contrôles API à jour.</p> : null}
        {preview ? (
          <section aria-label="Données préparées à jour">
            {preview.suggestion.entity ? <p>{preview.suggestion.entity.label}</p> : null}
            <p>Montant identifié : {preview.parsed.amountDecimal === null ? "non renseigné" : `${preview.parsed.amountDecimal} ${preview.parsed.currency ?? ""}`}</p>
            {preview.parsed.quantity ? <p>Quantité : {preview.parsed.quantity} {preview.parsed.uom}</p> : null}
            {preview.suggestion.product ? (
              <p>{preview.suggestion.product.name} · {preview.suggestion.product.sku} · {preview.suggestion.product.uom}<br />
                {preview.suggestion.product.price
                  ? `Prix catalogue : ${preview.suggestion.product.price.unitPrice} ${preview.suggestion.product.price.priceBasis} / ${preview.suggestion.product.price.uom}`
                  : "Prix catalogue non disponible"}
              </p>
            ) : null}
          </section>
        ) : null}
        {catalogue ? (
          <fieldset className="ax-action-choices">
            <legend>Mon profil d’actions</legend>
            {catalogue.actions.map((action) => {
              const checked = selected.includes(action.id);
              return (
                <div key={action.id} className="ax-action-choice">
                  <label>
                    <input type="checkbox" checked={checked} disabled={!action.available && !checked}
                      aria-describedby={`ax-action-help-${action.id}`}
                      onChange={(event) => {
                        if (event.target.checked && !action.available) return;
                        edit({ actions: event.target.checked ? [...selected, action.id] : selected.filter((id) => id !== action.id) });
                      }} />
                    <span>{action.label}</span>
                  </label>
                  <div id={`ax-action-help-${action.id}`} className="ax-action-help">
                    {action.dependencies.length ? <p>Nécessite : {action.dependencies.map(labelFor).join(", ")}</p> : null}
                    {action.requiresAny.length ? <p>Au moins une : {action.requiresAny.map(labelFor).join(", ")}</p> : null}
                    {!action.available ? <p>{action.unavailableReason ?? "Droits ou module indisponibles."}{checked ? " Vous pouvez décocher ce choix." : ""}</p> : null}
                  </div>
                </div>
              );
            })}
          </fieldset>
        ) : null}
        {paymentVisible ? (
          <label className="ax-action-field">Mode de règlement
            <select value={draft.paymentMethod ?? ""} onChange={(event) => edit({ paymentMethod: (event.target.value || undefined) as XPaymentMethod | undefined })}>
              <option value="">Choisir un mode</option>
              <option value="transfer">Virement</option>
              <option value="cheque">Chèque</option>
              <option value="cash">Espèces</option>
            </select>
          </label>
        ) : null}
        <div role="status" aria-live="polite">
          {busy ? "Actualisation des contrôles…" : !preview ? "Contrôles à actualiser avant d’enregistrer le profil." : "Contrôles de préparation à jour — aucune exécution."}
          {saved ? <p>Seuls vos choix d’actions ont été enregistrés dans votre profil personnel. Aucune opération métier effectuée.</p> : null}
        </div>
        {preview ? (
          <>
            <p>{preview.notice}</p>
            {preview.issues.length ? <section aria-label="Choix à corriger"><h3>Choix à corriger</h3><ul>{preview.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul></section> : null}
            {preview.parsed.issues.length ? <section aria-label="Saisie à vérifier"><h3>Saisie à vérifier</h3><ul>{preview.parsed.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul></section> : null}
            {preview.requirements.length ? <section aria-label="Préparation à compléter"><h3>Préparation à compléter</h3><ul>{preview.requirements.map((item, i) => <li key={i}>{item}</li>)}</ul></section> : null}
          </>
        ) : null}
        {error ? <p className="ax-open-error" role="alert">{error}</p> : null}
        {mustReload ? (
          <div className="ax-action-reload" role="alert">
            <p>Version du profil à recharger explicitement avant tout nouvel enregistrement. Vos cases restent conservées.</p>
            <button type="button" className="ax-btn-quiet" disabled={busy || saveBusy} onClick={() => void refresh("version")}>Recharger la version du profil</button>
          </div>
        ) : null}
        <p>Le profil mémorise uniquement les cases, pour vous et la société active. La date et le mode de règlement ne sont pas enregistrés.</p>
        {catalogue ? <button type="button" className="ax-btn-quiet" disabled={busy || saveBusy} onClick={() => void refresh("profile")}>Recharger mes choix enregistrés</button> : null}
      </div>
      <footer className="ax-action-footer">
        <button type="button" className="ax-btn-primary" disabled={saveBusy} onClick={openPrepared}>
          Ouvrir l’écran pré-rempli
        </button>
        <button type="button" className="ax-btn-quiet" disabled={!preview || busy || saveBusy || mustReload || preview.issues.length > 0} onClick={() => void saveProfile()}>
          {saveBusy ? "Enregistrement du profil…" : "Enregistrer mon profil"}
        </button>
        <button type="button" className="ax-btn-quiet" disabled={busy || saveBusy} onClick={() => void refresh()}>Actualiser les contrôles</button>
        <button type="button" className="ax-btn-quiet" autoFocus onClick={back}>Retour à la saisie</button>
      </footer>
    </dialog>
  );
}
