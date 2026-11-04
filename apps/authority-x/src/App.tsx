/**
 * AUTHORITY X — Floating Command UI
 * API preparation, personal action profiles and navigation; no business execution.
 */

import { useEffect, useRef, useState } from "react";
import { ActionPreparationDialog } from "./ActionPreparationDialog";
import { entityKindLabel } from "./engine/entities";
import { listHistory, pushHistory } from "./engine/history";
import {
  IntentActionError,
  isAbortError,
  listIntentAliases,
  listRecentPurchases,
  prepareIntent,
  previewIntentActions,
  saveIntentAliases,
  type IntentAliasEntry,
  type RecentPurchase,
} from "./engine/bridge";
import type {
  IntentActionsPreview,
  ResolvedEntity,
  ScoredSuggestion,
  XAction,
  XPaymentMethod,
} from "./engine/types";
import {
  claimPairCode,
  clearDeviceAuth,
  getCachedDeviceAuth,
  loadDeviceAuth,
  verifyDeviceAuth,
} from "./device-auth";
import { ItalianOverlay } from "./lib/i18n/italian-overlay";
import { useXLocale } from "./lib/i18n/locale";

type Phase = "idle" | "input" | "suggestions" | "ambiguous" | "selection";
type WorkflowMode = "human" | "auto";
type SearchState = "idle" | "searching" | "ready" | "error";

const AUTHORITY_URL =
  (import.meta as { env?: { VITE_AUTHORITY_URL?: string } }).env
    ?.VITE_AUTHORITY_URL ?? "http://127.0.0.1:3000";

/** Suggestions that only open a screen (pre-filled route), never a preparation dialog. */
const NAVIGATION_ONLY: ReadonlySet<string> = new Set([
  "open_entity",
  "fuel_fill",
  "customer_statement",
]);

/** Framed inside the AUTHORITY shell overlay (?embed=1) — no native window. */
const IS_EMBED =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("embed");

const aliasKey = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase();

const PURCHASE_WORDS =
  /\b(achat|achats|acheter|achete|reception|receptionner|livraison|livraisons)\b/;

/** Typed purchase intent, including a personal alias that expands to one. */
function isPurchaseQuery(raw: string, aliases: IntentAliasEntry[]): boolean {
  const text = aliasKey(raw);
  if (!text) return false;
  const expanded =
    aliases.find((entry) => aliasKey(entry.alias) === text)?.raw ?? raw;
  return PURCHASE_WORDS.test(aliasKey(expanded));
}

export function App() {
  const { locale, toggle: toggleLocale } = useXLocale();
  const [phase, setPhase] = useState<Phase>("idle");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>("human");
  const [pickedEntity, setPickedEntity] = useState<ResolvedEntity | null>(null);
  const [selected, setSelected] = useState<ScoredSuggestion | null>(null);
  const [suggestions, setSuggestions] = useState<ScoredSuggestion[]>([]);
  const [ambiguousEntities, setAmbiguousEntities] = useState<ResolvedEntity[]>(
    [],
  );
  const [ambiguous, setAmbiguous] = useState(false);
  const [searchState, setSearchState] = useState<SearchState>("idle");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [requestVersion, setRequestVersion] = useState(0);
  const [pairedName, setPairedName] = useState<string | null>(null);
  const [pairCode, setPairCode] = useState("");
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  const [pairPanelOpen, setPairPanelOpen] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [isPreview, setIsPreview] = useState(true);
  const [appeared, setAppeared] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [recent, setRecent] = useState(() => listHistory());
  const [aliases, setAliases] = useState<IntentAliasEntry[]>([]);
  const [aliasesVersion, setAliasesVersion] = useState(0);
  const [aliasBusy, setAliasBusy] = useState(false);
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [aliasesError, setAliasesError] = useState<string | null>(null);
  const [aliasFormOpen, setAliasFormOpen] = useState(false);
  const [aliasName, setAliasName] = useState("");
  const [aliasRaw, setAliasRaw] = useState("");
  const [recentPurchases, setRecentPurchases] = useState<RecentPurchase[]>([]);
  const [recentPurchasesState, setRecentPurchasesState] =
    useState<SearchState>("idle");
  const [recentPurchasesError, setRecentPurchasesError] = useState<
    string | null
  >(null);
  const [recentPurchasesRestricted, setRecentPurchasesRestricted] =
    useState(false);
  const [recentPurchase, setRecentPurchase] = useState<RecentPurchase | null>(
    null,
  );
  const [cascadeSuggestion, setCascadeSuggestion] =
    useState<ScoredSuggestion | null>(null);
  const [cascadePreview, setCascadePreview] =
    useState<IntentActionsPreview | null>(null);
  const [cascadeActions, setCascadeActions] = useState<XAction[]>([]);
  const [cascadePayment, setCascadePayment] = useState<
    XPaymentMethod | undefined
  >(undefined);
  const [cascadeError, setCascadeError] = useState<string | null>(null);
  const [cascadeBusy, setCascadeBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const unitRef = useRef<HTMLDivElement>(null);
  const spinTimer = useRef<number | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const queryEpoch = useRef(0);
  const resultEpoch = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const authEpoch = useRef(0);

  // Capture the rendered generation as well as checking live refs on clicks.
  const displayedEpoch = resultEpoch.current;
  const selectionEpoch = queryEpoch.current;
  const open = phase !== "idle";
  const isPacked = Boolean(window.authorityX?.pack);
  const searchingView = open && phase !== "selection";
  const purchaseQuery = isPurchaseQuery(query, aliases);
  const showSuggestions =
    searchingView && !ambiguous && !recentPurchase && suggestions.length > 0;
  const showAmbiguous = searchingView && !recentPurchase && ambiguous;
  const showRecentPurchases =
    searchingView && purchaseQuery && !recentPurchase;
  const showCascade = searchingView && Boolean(recentPurchase);
  const showRecent = searchingView && !query.trim() && recent.length > 0;
  const showAliases = searchingView && !query.trim() && aliases.length > 0;
  const showAliasAdd = searchingView && !query.trim() && !aliasFormOpen;
  const showSelection = phase === "selection" && selected !== null;
  const navigationOnly =
    selected !== null && NAVIGATION_ONLY.has(selected.actionId);
  const showActionDialog = showSelection && !navigationOnly;
  const showPair =
    searchingView &&
    !IS_EMBED &&
    !pairedName &&
    !query.trim() &&
    (!isPacked || pairPanelOpen);
  const showPairPrompt =
    searchingView &&
    isPacked &&
    !IS_EMBED &&
    !pairedName &&
    !query.trim() &&
    !pairPanelOpen;
  const showPairedStatus =
    searchingView && !IS_EMBED && Boolean(pairedName) && !query.trim();
  const showSearchStatus = searchingView && searchState !== "idle";
  const hasDrop =
    showRecent ||
    showAliases ||
    showAliasAdd ||
    Boolean(aliasesError) ||
    aliasFormOpen ||
    showRecentPurchases ||
    showCascade ||
    showAmbiguous ||
    showSuggestions ||
    showSelection ||
    showPair ||
    showPairPrompt ||
    showPairedStatus ||
    showSearchStatus ||
    (open && Boolean(openError || pairError));

  useEffect(() => {
    mountedRef.current = true;
    const t = window.setTimeout(() => setAppeared(true), 40);
    return () => {
      mountedRef.current = false;
      ++queryEpoch.current;
      ++authEpoch.current;
      requestRef.current?.abort();
      window.clearTimeout(t);
      if (spinTimer.current !== null) window.clearTimeout(spinTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!IS_EMBED) return;
    setAppeared(true);
    expandFromOrb();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let disposed = false;
    void fetchAliases()
      .then((res) => {
        if (disposed) return;
        setAliases(res.aliases);
        setAliasesVersion(res.version);
        setAliasesError(null);
      })
      .catch((err) => {
        if (disposed) return;
        setAliasesError(
          err instanceof Error
            ? err.message
            : "Chargement des raccourcis impossible. Réessayez.",
        );
      });
    return () => {
      disposed = true;
    };
  }, []);

  useEffect(() => {
    if (!open || recentPurchase || !isPurchaseQuery(query, aliases)) return;
    let disposed = false;
    const ac = new AbortController();
    setRecentPurchasesState("searching");
    setRecentPurchasesError(null);
    const timer = window.setTimeout(() => {
      void listRecentPurchases({ signal: ac.signal })
        .then((res) => {
          if (disposed) return;
          setRecentPurchases(res.purchases);
          setRecentPurchasesRestricted(res.restricted);
          setRecentPurchasesState("ready");
        })
        .catch((err) => {
          if (disposed || isAbortError(err)) return;
          setRecentPurchases([]);
          setRecentPurchasesRestricted(false);
          setRecentPurchasesError(
            err instanceof Error
              ? err.message
              : "Achats récents indisponibles. Réessayez.",
          );
          setRecentPurchasesState("error");
        });
    }, 200);
    return () => {
      disposed = true;
      ac.abort();
      window.clearTimeout(timer);
    };
  }, [open, query, aliases, recentPurchase, requestVersion]);

  useEffect(() => {
    let disposed = false;
    const unsubs: Array<() => void> = [];
    const epoch = authEpoch.current;
    async function boot() {
      const desktop = window.authorityX;
      if (!desktop) {
        setIsPreview(true);
        return;
      }
      setIsPreview(false);
      unsubs.push(
        desktop.onOpened(() => {
          setAppeared(true);
          expandFromOrb();
        }),
      );
      unsubs.push(desktop.onClosed(collapseToIdle));
      const ok = await verifyDeviceAuth();
      if (disposed) return;
      if (epoch === authEpoch.current) {
        setPairedName(ok ? (getCachedDeviceAuth()?.displayName ?? null) : null);
      }
      // Cover an "opened" event emitted before this page was loaded.
      const vis = await desktop.isVisible();
      if (!disposed && vis?.visible) {
        setAppeared(true);
        expandFromOrb();
      }
    }
    void boot().catch(() => {
      if (!disposed) {
        setPairError(
          "Connexion au poste impossible. Rouvrez AUTHORITY X et vérifiez l’appairage.",
        );
      }
    });
    return () => {
      disposed = true;
      unsubs.forEach((u) => u());
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    async function updateInteractive() {
      try {
        await window.authorityX?.setInteractive(open);
      } catch {
        if (!disposed)
          setOpenError(
            "Interaction avec le poste indisponible. Rouvrez AUTHORITY X.",
          );
      }
    }
    void updateInteractive();
    return () => {
      disposed = true;
    };
  }, [open]);

  useEffect(() => {
    if (!isPacked && !IS_EMBED) return;
    const el = unitRef.current;
    if (!el) return;
    let last = 0;
    const report = () => {
      // 8px of stage padding top/bottom keeps the panel shadow visible.
      const next = el.offsetHeight + (IS_EMBED ? 24 : 16);
      if (next === last) return;
      last = next;
      void window.authorityX?.resize?.(next);
      if (IS_EMBED) {
        window.parent.postMessage(
          { type: "authority-x:resize", height: next },
          "*",
        );
      }
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isPacked]);

  useEffect(() => {
    if (!open || !query.trim()) return;
    const epoch = ++queryEpoch.current;
    const ac = new AbortController();
    requestRef.current = ac;
    setSearchState("searching");
    const isCurrent = () =>
      mountedRef.current && epoch === queryEpoch.current && !ac.signal.aborted;
    const timer = window.setTimeout(() => {
      if (!isCurrent()) return;
      void (async () => {
        try {
          const res = await prepareIntent({
            raw: query,
            entity: pickedEntity,
            signal: ac.signal,
          });
          if (!isCurrent()) return;
          resultEpoch.current = epoch;
          setActive(0);
          setAmbiguous(res.ambiguous);
          setAmbiguousEntities(res.entities);
          setSuggestions(res.ambiguous ? [] : res.suggestions);
          setNotices(res.notices);
          setSearchError(null);
          setSearchState("ready");
          setPhase(
            res.ambiguous
              ? "ambiguous"
              : res.suggestions.length
                ? "suggestions"
                : "input",
          );
        } catch (error) {
          if (!isCurrent()) return;
          resultEpoch.current = null;
          setSuggestions([]);
          setAmbiguous(false);
          setAmbiguousEntities([]);
          setSelected(null);
          setNotices([]);
          setPhase("input");
          if (isAbortError(error)) {
            setSearchState("idle");
            setSearchError(null);
            return;
          }
          setSearchState("error");
          setSearchError(
            error instanceof Error
              ? error.message
              : "Recherche AUTHORITY impossible. Vérifiez votre connexion, puis réessayez.",
          );
        }
      })();
    }, 160);
    return () => {
      ac.abort();
      window.clearTimeout(timer);
      if (requestRef.current === ac) requestRef.current = null;
    };
  }, [query, pickedEntity, requestVersion, open]);

  useEffect(() => {
    if (!open) return;
    // Focus only on an explicit opening, never when API results change phase.
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  function invalidateResults() {
    // Synchronous invalidation closes the gap before React runs effect cleanup.
    ++queryEpoch.current;
    resultEpoch.current = null;
    requestRef.current?.abort();
    requestRef.current = null;
    setSuggestions([]);
    setAmbiguousEntities([]);
    setAmbiguous(false);
    setSelected(null);
    setActive(0);
    setSearchState("idle");
    setSearchError(null);
    setNotices([]);
    setOpenError(null);
    setRecentPurchase(null);
    setCascadeSuggestion(null);
    setCascadePreview(null);
    setCascadeActions([]);
    setCascadePayment(undefined);
    setCascadeError(null);
    setCascadeBusy(false);
  }

  function changeQuery(raw: string, entity: ResolvedEntity | null = null) {
    invalidateResults();
    const next = raw.slice(0, 512);
    setQuery(next);
    setPickedEntity(entity);
    setPhase("input");
    setSearchState(next.trim() ? "searching" : "idle");
    setRequestVersion((v) => v + 1);
  }

  function openAliasForm() {
    setAliasName("");
    setAliasRaw(query.trim());
    setAliasError(null);
    setAliasFormOpen(true);
  }

  async function fetchAliases() {
    // The keyring token loads asynchronously; a GET without it returns 401 and
    // leaves the CAS version at 0, which then conflicts on the first save.
    await loadDeviceAuth().catch(() => null);
    return listIntentAliases();
  }

  async function reloadAliases() {
    setAliasesError(null);
    try {
      const res = await fetchAliases();
      if (!mountedRef.current) return;
      setAliases(res.aliases);
      setAliasesVersion(res.version);
    } catch (err) {
      if (mountedRef.current) {
        setAliasesError(
          err instanceof Error
            ? err.message
            : "Rechargement des raccourcis impossible. Réessayez.",
        );
      }
    }
  }

  async function persistAliases(
    update: (current: IntentAliasEntry[]) => IntentAliasEntry[],
  ) {
    if (aliasBusy) return;
    setAliasBusy(true);
    setAliasError(null);
    try {
      let base = aliases;
      let version = aliasesVersion;
      let res;
      try {
        res = await saveIntentAliases({ aliases: update(base), version });
      } catch (err) {
        if (!(err instanceof IntentActionError) || err.status !== 409) throw err;
        // Another window or a cold keyring left this panel on a stale CAS
        // version: reload, then replay the same explicit mutation once.
        const fresh = await listIntentAliases();
        base = fresh.aliases;
        version = fresh.version;
        setAliases(fresh.aliases);
        setAliasesVersion(fresh.version);
        res = await saveIntentAliases({ aliases: update(base), version });
      }
      if (!mountedRef.current) return;
      setAliases(res.aliases);
      setAliasesVersion(res.version);
      setAliasesError(null);
      setAliasFormOpen(false);
      setAliasName("");
      setAliasRaw("");
    } catch (err) {
      if (mountedRef.current) {
        setAliasError(
          err instanceof Error
            ? err.message
            : "Enregistrement du raccourci impossible. Réessayez.",
        );
      }
    } finally {
      if (mountedRef.current) setAliasBusy(false);
    }
  }

  function spinOnce() {
    if (spinTimer.current !== null) window.clearTimeout(spinTimer.current);
    setSpinning(true);
    spinTimer.current = window.setTimeout(() => setSpinning(false), 420);
  }

  async function onClaimPair() {
    if (pairBusy || pairCode.trim().length < 8) return;
    const epoch = ++authEpoch.current;
    setPairBusy(true);
    setPairError(null);
    try {
      const auth = await claimPairCode(pairCode);
      if (!mountedRef.current || epoch !== authEpoch.current) return;
      setPairedName(auth.displayName);
      setPairCode("");
    } catch (err) {
      if (mountedRef.current && epoch === authEpoch.current) {
        setPairError(
          err instanceof Error
            ? err.message
            : "Appairage impossible. Réessayez.",
        );
      }
    } finally {
      if (mountedRef.current && epoch === authEpoch.current) setPairBusy(false);
    }
  }

  async function onUnpair() {
    const epoch = ++authEpoch.current;
    invalidateResults();
    setQuery("");
    setPickedEntity(null);
    setPairedName(null);
    setPairError(null);
    setPhase("input");
    try {
      await clearDeviceAuth();
    } catch {
      if (mountedRef.current && epoch === authEpoch.current) {
        setPairError(
          "Impossible de supprimer l’appairage du poste. Rouvrez AUTHORITY X et réessayez.",
        );
      }
    }
  }

  function expandFromOrb() {
    spinOnce();
    changeQuery("");
    setRecent(listHistory());
  }

  function closeEmbed() {
    window.parent.postMessage({ type: "authority-x:close" }, "*");
  }

  function collapseToIdle() {
    invalidateResults();
    spinOnce();
    setPhase("idle");
    setQuery("");
    setPickedEntity(null);
    setPairPanelOpen(false);
    if (IS_EMBED) {
      closeEmbed();
      return;
    }
    // Pack: X is a summonable search window — collapsing closes it entirely.
    if (isPacked) void window.authorityX?.hide();
  }

  async function closeFully() {
    collapseToIdle();
    try {
      await window.authorityX?.hide();
    } catch {
      if (mountedRef.current)
        setOpenError("Fermeture du poste impossible. Réessayez.");
    }
  }

  function onOrbClick() {
    if (phase === "idle") expandFromOrb();
    else collapseToIdle();
  }

  async function openAuthority(path = "/") {
    const epoch = queryEpoch.current;
    const isCurrent = () => mountedRef.current && epoch === queryEpoch.current;
    const url = `${AUTHORITY_URL}${path.startsWith("/") ? path : `/${path}`}`;
    setOpenError(null);
    try {
      if (window.authorityX?.openAuthority) {
        const res = await window.authorityX.openAuthority(url);
        if (!isCurrent() || res?.ok) return;
      }
    } catch {
      // A browser navigation may still be available if desktop IPC failed.
    }
    if (!isCurrent()) return;
    if (IS_EMBED) {
      try {
        window.top?.location.assign(url);
        return;
      } catch {
        // Fall through to a popup if the shell refuses top navigation.
      }
    }
    try {
      const win = window.open(url, "authority-soft-glass");
      if (win) return;
    } catch {
      // Report the actual navigation failure, not a business execution result.
    }
    if (isCurrent()) {
      setOpenError(
        "AUTHORITY ne s’ouvre pas. Vérifiez que l’application est démarrée et autorisez l’ouverture de la fenêtre, puis réessayez.",
      );
    }
  }

  function currentResults() {
    return (
      displayedEpoch !== null &&
      displayedEpoch === queryEpoch.current &&
      displayedEpoch === resultEpoch.current &&
      !requestRef.current?.signal.aborted
    );
  }

  function pickEntity(entity: ResolvedEntity) {
    if (
      !currentResults() ||
      !showAmbiguous ||
      !ambiguousEntities.includes(entity)
    )
      return;
    changeQuery(query, entity);
    inputRef.current?.focus();
  }

  function selectSuggestion(suggestion: ScoredSuggestion) {
    if (
      !currentResults() ||
      !showSuggestions ||
      !suggestions.includes(suggestion)
    )
      return;
    invalidateResults();
    setSelected(suggestion);
    setPhase("selection");
    pushHistory({
      query: query.trim(),
      actionId: suggestion.actionId,
      entityId: suggestion.entity?.id ?? null,
    });
    setRecent(listHistory());
    // Direct is navigation-only; business suggestions always open preparation.
    if (workflowMode === "auto" && NAVIGATION_ONLY.has(suggestion.actionId)) {
      void openAuthority(suggestion.route);
    }
  }

  function backToInput() {
    if (selectionEpoch !== queryEpoch.current) return;
    if (recentPurchase) {
      // Return to the inline follow-up choices without losing the selection.
      setSelected(null);
      setPhase("input");
      inputRef.current?.focus();
      return;
    }
    changeQuery(query, pickedEntity);
    inputRef.current?.focus();
  }

  function openSelectedModule() {
    if (
      !selected ||
      phase !== "selection" ||
      selectionEpoch !== queryEpoch.current
    )
      return;
    void openAuthority(selected.route);
  }

  async function chooseRecentPurchase(purchase: RecentPurchase) {
    const epoch = ++queryEpoch.current;
    resultEpoch.current = null;
    requestRef.current?.abort();
    const ac = new AbortController();
    requestRef.current = ac;
    setSuggestions([]);
    setAmbiguous(false);
    setAmbiguousEntities([]);
    setSelected(null);
    setPickedEntity(null);
    setNotices([]);
    setSearchError(null);
    setSearchState("idle");
    setOpenError(null);
    setPhase("input");
    setRecentPurchase(purchase);
    setCascadeSuggestion(null);
    setCascadePreview(null);
    setCascadeActions([]);
    setCascadePayment(undefined);
    setCascadeError(null);
    setCascadeBusy(true);
    const isCurrent = () =>
      mountedRef.current && epoch === queryEpoch.current && !ac.signal.aborted;
    try {
      const prepared = await prepareIntent({
        raw: purchase.raw,
        recentPurchaseId: purchase.id,
        signal: ac.signal,
      });
      if (!isCurrent()) return;
      const suggestion = prepared.suggestions[0] ?? null;
      if (!suggestion) {
        setCascadeError(
          prepared.notices[0] ?? "Aucune action préparable pour cet achat.",
        );
        return;
      }
      setCascadeSuggestion(suggestion);
      const preview = await previewIntentActions({
        raw: purchase.raw,
        suggestionId: suggestion.id,
        recentPurchaseId: purchase.id,
        signal: ac.signal,
      });
      if (!isCurrent()) return;
      setCascadePreview(preview);
      setCascadeActions(preview.selectedActions);
    } catch (error) {
      if (!isCurrent() || isAbortError(error)) return;
      setCascadeError(
        error instanceof Error
          ? error.message
          : "Préparation indisponible. Réessayez.",
      );
    } finally {
      if (isCurrent()) {
        setCascadeBusy(false);
        if (requestRef.current === ac) requestRef.current = null;
      }
    }
  }

  function toggleCascadeAction(id: XAction, checked: boolean) {
    setCascadeActions((current) => {
      if (checked) return current.includes(id) ? current : [...current, id];
      const removed = new Set<XAction>([id]);
      let next = current.filter((action) => action !== id);
      let changed = true;
      while (changed) {
        changed = false;
        for (const action of cascadePreview?.actions ?? []) {
          if (!next.includes(action.id)) continue;
          if (action.dependencies.some((dependency) => removed.has(dependency))) {
            next = next.filter((item) => item !== action.id);
            removed.add(action.id);
            changed = true;
          }
        }
      }
      return next;
    });
  }

  function leaveCascade() {
    setRecentPurchase(null);
    setCascadeSuggestion(null);
    setCascadePreview(null);
    setCascadeActions([]);
    setCascadePayment(undefined);
    setCascadeError(null);
    inputRef.current?.focus();
  }

  function openCascadeDialog() {
    if (!recentPurchase || !cascadeSuggestion || cascadeBusy) return;
    setSelected(cascadeSuggestion);
    setPhase("selection");
    pushHistory({
      query: recentPurchase.raw,
      actionId: cascadeSuggestion.actionId,
      entityId: cascadeSuggestion.entity?.id ?? null,
    });
    setRecent(listHistory());
  }

  function onKeyDown(e: React.KeyboardEvent) {
    // The native dialog owns Escape and focus while business choices are open.
    if (showActionDialog) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (IS_EMBED) {
        closeEmbed();
        return;
      }
      if (phase === "suggestions" || phase === "ambiguous") changeQuery("");
      else if (open) collapseToIdle();
      else void closeFully();
      return;
    }
    // Native Enter on retry, pairing and action buttons must stay native.
    if (e.target !== inputRef.current) return;
    if (showAmbiguous) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, ambiguousEntities.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" && ambiguousEntities[active]) {
        e.preventDefault();
        pickEntity(ambiguousEntities[active]);
      }
      return;
    }
    if (!showSuggestions) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && suggestions[active]) {
      e.preventDefault();
      selectSuggestion(suggestions[active]);
    }
  }

  const aliasNameTrimmed = aliasName.trim();
  const aliasFormValid =
    /^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u.test(aliasNameTrimmed) &&
    aliasNameTrimmed.length >= 2 &&
    aliasNameTrimmed.length <= 24 &&
    aliasRaw.trim().length >= 2;

  const cascadeLabel = (id: XAction) =>
    cascadePreview?.actions.find((action) => action.id === id)?.label ?? id;
  const cascadePaymentVisible =
    cascadeActions.includes("record_payment") ||
    cascadeActions.includes("transfer_order");

  const workflowToggle = (
    <div
      className="ax-modes"
      role="group"
      aria-label="Ouverture des fiches uniquement — les opérations ouvrent toujours la préparation"
    >
      <button
        type="button"
        className={`ax-mode-opt${workflowMode === "human" ? " is-on" : ""}`}
        onClick={() => setWorkflowMode("human")}
        title="Confirmer avant d’ouvrir le module"
        aria-pressed={workflowMode === "human"}
        tabIndex={open ? 0 : -1}
      >
        Confirmer
      </button>
      <button
        type="button"
        className={`ax-mode-opt${workflowMode === "auto" ? " is-on" : ""}`}
        onClick={() => setWorkflowMode("auto")}
        title="Ouvrir directement les fiches uniquement ; les opérations ouvrent toujours la préparation"
        aria-pressed={workflowMode === "auto"}
        tabIndex={open ? 0 : -1}
      >
        Direct
      </button>
    </div>
  );

  const authorityAction = (
    <button
      type="button"
      className="ax-btn-authority"
      title="Ouvrir AUTHORITY"
      tabIndex={open ? 0 : -1}
      onClick={() => void openAuthority("/")}
    >
      AUTHORITY
    </button>
  );

  return (
    <div
      className={`ax-stage${isPreview ? " is-preview" : ""}${isPacked ? " is-packed" : ""}${IS_EMBED ? " is-embed" : ""}`}
      onKeyDown={onKeyDown}
    >
      <ItalianOverlay locale={locale} />
      <div
        ref={unitRef}
        className={[
          "ax-unit",
          appeared ? "is-appeared" : "",
          spinning ? "is-spinning" : "",
          open ? "is-open" : "is-idle",
          hasDrop ? "has-drop" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="ax-bar">
          <div className="ax-rail">
            <svg
              className="ax-search"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input
              ref={inputRef}
              className="ax-input"
              value={query}
              placeholder="Commande…"
              aria-label="Commande AUTHORITY X"
              maxLength={512}
              spellCheck={false}
              readOnly={showSelection}
              tabIndex={open ? 0 : -1}
              onChange={(e) => changeQuery(e.target.value)}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showSuggestions || showAmbiguous}
              aria-controls={
                showSuggestions || showAmbiguous ? "ax-results" : undefined
              }
              aria-activedescendant={
                showAmbiguous && ambiguousEntities[active]
                  ? `ax-entity-${active}`
                  : showSuggestions && suggestions[active]
                    ? `ax-suggestion-${active}`
                    : undefined
              }
              aria-busy={searchState === "searching"}
            />
            {!isPacked && !IS_EMBED ? workflowToggle : null}
            {!isPacked && !IS_EMBED ? authorityAction : null}
            {isPacked || IS_EMBED ? (
              <span className="ax-esc" aria-hidden="true">
                ESC
              </span>
            ) : null}
            <button
              type="button"
              className="ax-locale"
              title="Lingua / Langue"
              aria-label="Lingua / Langue"
              onClick={toggleLocale}
            >
              {locale.toUpperCase()}
            </button>
          </div>
          {IS_EMBED ? null : (
            <button
              type="button"
              className="ax-orb"
              aria-label={open ? "Réduire AUTHORITY X" : "Ouvrir AUTHORITY X"}
              aria-expanded={open}
              onClick={onOrbClick}
            >
              <span className="ax-orb-x">X</span>
            </button>
          )}
        </div>

        <div className={`ax-drop${hasDrop ? " is-open" : ""}`}>
          <div className="ax-drop-inner">
            {open && openError ? (
              <div className="ax-open-error" role="alert">
                {openError}
              </div>
            ) : null}
            {open && pairError ? (
              <div className="ax-open-error" role="alert">
                {pairError}
              </div>
            ) : null}

            {showSearchStatus ? (
              <div aria-live="polite" aria-atomic="true">
                {searchState === "searching" ? (
                  <div className="ax-hint" role="status">
                    Recherche en cours…
                  </div>
                ) : null}
                {searchState === "ready" &&
                !showSuggestions &&
                !showAmbiguous &&
                !purchaseQuery ? (
                  <div className="ax-hint" role="status">
                    Aucune correspondance
                  </div>
                ) : null}
                {notices.map((notice, i) => (
                  <p className="ax-pair-help" key={i}>
                    {notice}
                  </p>
                ))}
                {searchState === "error" ? (
                  <div className="ax-pair">
                    <div className="ax-open-error" role="alert">
                      {searchError}
                    </div>
                    <button
                      type="button"
                      className="ax-btn-primary"
                      onClick={() => changeQuery(query, pickedEntity)}
                    >
                      Réessayer
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {showPairPrompt ? (
              <div className="ax-pair-status">
                <span>API · non lié</span>
                <button
                  type="button"
                  className="ax-btn-quiet"
                  onClick={() => setPairPanelOpen(true)}
                >
                  Lier ce poste
                </button>
              </div>
            ) : null}

            {showPair ? (
              <div className="ax-pair">
                <div className="ax-hint">Appairage AUTHORITY</div>
                <p className="ax-pair-help">
                  Préférences → Poste → Générer un code, puis coller ici.
                </p>
                <div className="ax-pair-row">
                  <input
                    className="ax-pair-input"
                    value={pairCode}
                    placeholder="XXXX-XXXX"
                    aria-label="Code d’appairage AUTHORITY"
                    spellCheck={false}
                    autoCapitalize="characters"
                    onChange={(e) => setPairCode(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void onClaimPair();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="ax-btn-primary"
                    disabled={pairBusy || pairCode.trim().length < 8}
                    onClick={() => void onClaimPair()}
                  >
                    {pairBusy ? "Appairage…" : "Lier"}
                  </button>
                </div>
                <button
                  type="button"
                  className="ax-btn-quiet"
                  onClick={() => void openAuthority("/settings#poste")}
                >
                  Ouvrir Préférences
                </button>
              </div>
            ) : null}

            {showPairedStatus ? (
              <div className="ax-pair-status">
                <span>API · {pairedName}</span>
                <button
                  type="button"
                  className="ax-btn-quiet"
                  onClick={() => void onUnpair()}
                >
                  Délier
                </button>
              </div>
            ) : null}

            {searchingView && !query.trim() && aliasesError ? (
              <div className="ax-pair" role="alert">
                <div className="ax-open-error">{aliasesError}</div>
                <button
                  type="button"
                  className="ax-btn-quiet"
                  disabled={aliasBusy}
                  onClick={() => void reloadAliases()}
                >
                  Recharger les raccourcis
                </button>
              </div>
            ) : null}

            {showAliases ? (
              <>
                <div className="ax-hint">Raccourcis</div>
                {aliases.map((entry) => (
                  <div key={entry.alias} className="ax-alias-row">
                    <button
                      type="button"
                      className="ax-item"
                      onClick={() => {
                        changeQuery(entry.alias);
                        inputRef.current?.focus();
                      }}
                    >
                      <span className="ax-item-icon" aria-hidden>
                        ⌘
                      </span>
                      <span className="ax-item-body">
                        <span className="ax-item-title">{entry.alias}</span>
                        <span className="ax-item-desc">{entry.raw}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ax-alias-del"
                      aria-label={`Supprimer le raccourci ${entry.alias}`}
                      title="Supprimer ce raccourci"
                      disabled={aliasBusy}
                      onClick={() =>
                        void persistAliases((current) =>
                          current.filter(
                            (a) => aliasKey(a.alias) !== aliasKey(entry.alias),
                          ),
                        )
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </>
            ) : null}

            {showRecentPurchases ? (
              <div role="listbox" aria-label="Derniers achats reçus">
                <div className="ax-hint">Derniers achats reçus</div>
                {recentPurchasesState === "searching" ? (
                  <div className="ax-hint" role="status">
                    Chargement des achats récents…
                  </div>
                ) : null}
                {recentPurchasesError ? (
                  <div className="ax-pair" role="alert">
                    <div className="ax-open-error">{recentPurchasesError}</div>
                    <button
                      type="button"
                      className="ax-btn-quiet"
                      onClick={() => setRequestVersion((v) => v + 1)}
                    >
                      Recharger les achats
                    </button>
                  </div>
                ) : null}
                {recentPurchasesState === "ready" && recentPurchasesRestricted ? (
                  <p className="ax-pair-help">
                    Vos droits ne permettent pas de consulter les achats
                    récents.
                  </p>
                ) : null}
                {recentPurchasesState === "ready" &&
                !recentPurchasesRestricted &&
                !recentPurchases.length ? (
                  <p className="ax-pair-help">
                    Aucun achat reçu sur la période.
                  </p>
                ) : null}
                {recentPurchases.slice(0, 8).map((purchase) => (
                  <button
                    key={purchase.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="ax-item"
                    onClick={() => void chooseRecentPurchase(purchase)}
                  >
                    <span className="ax-item-icon" aria-hidden>
                      +
                    </span>
                    <span className="ax-item-body">
                      <span className="ax-item-title">
                        {purchase.supplier.label} · {purchase.product.name}
                      </span>
                      <span className="ax-item-desc">
                        {purchase.quantity} {purchase.product.uom} ·{" "}
                        {purchase.amount} {purchase.currency} ·{" "}
                        {purchase.lastAt}
                      </span>
                      <span className="ax-item-desc">
                        Reçu {purchase.receiptNumber} · BC {purchase.poNumber}
                        {purchase.occurrences > 1
                          ? ` · ${purchase.occurrences} achats sur la période`
                          : ""}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}

            {showCascade && recentPurchase ? (
              <section className="ax-cascade" aria-label="Actions à enchaîner">
                <div className="ax-hint">Achat sélectionné</div>
                <div className="ax-item is-static">
                  <span className="ax-item-icon" aria-hidden>
                    +
                  </span>
                  <span className="ax-item-body">
                    <span className="ax-item-title">
                      {recentPurchase.supplier.label} ·{" "}
                      {recentPurchase.product.name}
                    </span>
                    <span className="ax-item-desc">
                      {recentPurchase.quantity} {recentPurchase.product.uom} ·{" "}
                      {recentPurchase.amount} {recentPurchase.currency} ·{" "}
                      {recentPurchase.lastAt}
                    </span>
                  </span>
                </div>
                {cascadeBusy ? (
                  <div className="ax-hint" role="status">
                    Vérification des actions…
                  </div>
                ) : null}
                {cascadeError ? (
                  <div className="ax-open-error" role="alert">
                    {cascadeError}
                  </div>
                ) : null}
                {cascadePreview ? (
                  <>
                    <div className="ax-hint">Actions à enchaîner</div>
                    <fieldset className="ax-action-choices">
                      {cascadePreview.actions.map((action) => {
                        const checked = cascadeActions.includes(action.id);
                        return (
                          <div key={action.id} className="ax-action-choice">
                            <label>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!action.available && !checked}
                                aria-label={action.label}
                                onChange={(event) => {
                                  if (
                                    event.target.checked &&
                                    !action.available
                                  )
                                    return;
                                  toggleCascadeAction(
                                    action.id,
                                    event.target.checked,
                                  );
                                }}
                              />
                              <span>{action.label}</span>
                            </label>
                            <div className="ax-action-help">
                              {action.dependencies.length ? (
                                <p>
                                  Nécessite :{" "}
                                  {action.dependencies
                                    .map(cascadeLabel)
                                    .join(", ")}
                                </p>
                              ) : null}
                              {action.requiresAny.length ? (
                                <p>
                                  Au moins une :{" "}
                                  {action.requiresAny
                                    .map(cascadeLabel)
                                    .join(", ")}
                                </p>
                              ) : null}
                              {!action.available ? (
                                <p>
                                  {action.unavailableReason ??
                                    "Droits ou module indisponibles."}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </fieldset>
                  </>
                ) : null}
                {cascadePaymentVisible ? (
                  <label className="ax-action-field">
                    Mode de règlement
                    <select
                      value={cascadePayment ?? ""}
                      onChange={(event) =>
                        setCascadePayment(
                          (event.target.value || undefined) as
                            | XPaymentMethod
                            | undefined,
                        )
                      }
                    >
                      <option value="">Choisir un mode</option>
                      <option value="transfer">Virement</option>
                      <option value="cheque">Chèque</option>
                      <option value="cash">Espèces</option>
                    </select>
                  </label>
                ) : null}
                <div className="ax-validate-actions">
                  <button
                    type="button"
                    className="ax-btn-quiet"
                    disabled={cascadeBusy}
                    onClick={leaveCascade}
                  >
                    Retour aux achats
                  </button>
                  <button
                    type="button"
                    className="ax-btn-primary"
                    disabled={
                      cascadeBusy ||
                      !cascadeSuggestion ||
                      cascadeActions.length === 0
                    }
                    onClick={openCascadeDialog}
                  >
                    Préparer ces actions
                  </button>
                </div>
                <p className="ax-pair-help">
                  Préparation uniquement : aucune opération enregistrée.
                </p>
              </section>
            ) : null}

            {showRecent ? (
              <>
                <div className="ax-hint">Récent</div>
                {recent.slice(0, 6).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className="ax-item"
                    onClick={() => {
                      changeQuery(h.query);
                      inputRef.current?.focus();
                    }}
                  >
                    <span className="ax-item-icon">↻</span>
                    <span className="ax-item-body">
                      <span className="ax-item-title">{h.query}</span>
                      <span className="ax-item-desc">{h.actionId}</span>
                    </span>
                  </button>
                ))}
              </>
            ) : null}

            {showAmbiguous ? (
              <div id="ax-results" role="listbox" aria-label="Correspondances">
                <div className="ax-hint">Plusieurs correspondances</div>
                {ambiguousEntities.map((e, idx) => (
                  <button
                    key={`${e.kind}-${e.id}`}
                    id={`ax-entity-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={idx === active}
                    className={`ax-item${idx === active ? " is-active is-primary" : ""}`}
                    onMouseEnter={() => setActive(idx)}
                    onClick={() => pickEntity(e)}
                  >
                    <span className="ax-item-icon" aria-hidden>
                      ○
                    </span>
                    <span className="ax-item-body">
                      <span className="ax-item-title">{e.label}</span>
                      <span className="ax-item-desc">
                        {entityKindLabel(e.kind)}
                      </span>
                    </span>
                    {idx === active ? (
                      <span className="ax-item-chevron" aria-hidden>
                        ›
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            ) : null}

            {showSuggestions ? (
              <div
                id="ax-results"
                role="listbox"
                aria-label="Actions proposées"
              >
                <div className="ax-hint">
                  Opérations : configuration · Fiches : navigation
                </div>
                {suggestions.map((s, idx) => (
                  <button
                    key={s.id}
                    id={`ax-suggestion-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={idx === active}
                    className={`ax-item${idx === active ? " is-active" : ""}${s.relevance === "high" ? " is-primary" : ""}`}
                    onMouseEnter={() => setActive(idx)}
                    onClick={() => selectSuggestion(s)}
                  >
                    <span className="ax-item-icon" aria-hidden>
                      {s.icon}
                    </span>
                    <span className="ax-item-body">
                      <span className="ax-item-title">
                        {s.title}
                        {s.relevance === "high" ? (
                          <span className="ax-badge">Top</span>
                        ) : null}
                      </span>
                      <span className="ax-item-desc">{s.description}</span>
                      {s.requirements?.map((requirement, i) => (
                        <span key={i} className="ax-item-desc">
                          {requirement}
                        </span>
                      ))}
                    </span>
                    {idx === active ? (
                      <span className="ax-item-chevron" aria-hidden>
                        ›
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            ) : null}

            {aliasFormOpen ? (
              <div className="ax-pair">
                <div className="ax-hint">Nouveau raccourci</div>
                <p className="ax-pair-help">
                  Un mot, puis la commande qu’il remplace (valeurs incluses ou
                  non).
                </p>
                <div className="ax-pair-row">
                  <input
                    className="ax-pair-input"
                    value={aliasName}
                    placeholder="ex. plein1"
                    aria-label="Nom du raccourci"
                    maxLength={24}
                    spellCheck={false}
                    onChange={(e) => setAliasName(e.target.value)}
                  />
                </div>
                <div className="ax-pair-row">
                  <input
                    className="ax-pair-input"
                    value={aliasRaw}
                    placeholder="plein 123 TUN 4567"
                    aria-label="Commande du raccourci"
                    maxLength={512}
                    spellCheck={false}
                    onChange={(e) => setAliasRaw(e.target.value)}
                  />
                </div>
                {aliasRaw.trim().length < 2 ? (
                  <p className="ax-pair-help">
                    La commande est obligatoire (2 caractères minimum).
                  </p>
                ) : null}
                {aliasError ? (
                  <div className="ax-open-error" role="alert">
                    {aliasError}
                  </div>
                ) : null}
                <div className="ax-validate-actions">
                  <button
                    type="button"
                    className="ax-btn-quiet"
                    disabled={aliasBusy}
                    onClick={() => setAliasFormOpen(false)}
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    className="ax-btn-primary"
                    disabled={aliasBusy || !aliasFormValid}
                    onClick={() => {
                      if (
                        aliases.some(
                          (a) => aliasKey(a.alias) === aliasKey(aliasNameTrimmed),
                        )
                      ) {
                        setAliasError(
                          "Ce raccourci existe déjà. Supprimez-le d’abord.",
                        );
                        return;
                      }
                      const entry = {
                        alias: aliasNameTrimmed,
                        raw: aliasRaw.trim(),
                      };
                      void persistAliases((current) => [
                        ...current.filter(
                          (a) => aliasKey(a.alias) !== aliasKey(entry.alias),
                        ),
                        entry,
                      ]);
                    }}
                  >
                    {aliasBusy ? "Enregistrement…" : "Enregistrer"}
                  </button>
                </div>
              </div>
            ) : showAliasAdd ? (
              <button
                type="button"
                className="ax-btn-quiet ax-alias-add"
                onClick={openAliasForm}
              >
                + Nouveau raccourci
              </button>
            ) : null}

            {showSelection && selected && !showActionDialog ? (
              <section className="ax-ready" aria-label="Action sélectionnée">
                <div className="ax-hint">
                  Action sélectionnée — navigation uniquement
                </div>
                <div className="ax-ready-title">{selected.title}</div>
                <p className="ax-ready-desc">{selected.description}</p>
                {selected.entity ? (
                  <p className="ax-ready-desc">
                    {selected.entity.label} ·{" "}
                    {entityKindLabel(selected.entity.kind)}
                  </p>
                ) : null}
                {selected.product ? (
                  <div className="ax-ready-desc">
                    <p>
                      {selected.product.name} · {selected.product.sku} ·{" "}
                      {selected.product.uom}
                    </p>
                    <p>
                      {selected.product.price
                        ? `Prix catalogue : ${selected.product.price.unitPrice} ${selected.product.price.priceBasis} / ${selected.product.price.uom}`
                        : "Prix catalogue non disponible"}
                    </p>
                  </div>
                ) : null}
                {selected.requirements?.map((requirement, i) => (
                  <p key={i} className="ax-ready-desc">
                    {requirement}
                  </p>
                ))}
                <p className="ax-ready-desc" role="status">
                  Aucune opération enregistrée ; ouverture du module uniquement.
                </p>
                <div className="ax-log-path">{selected.route}</div>
                <div className="ax-validate-actions">
                  <button
                    type="button"
                    className="ax-btn-quiet"
                    disabled={aliasBusy}
                    onClick={openAliasForm}
                  >
                    Raccourci…
                  </button>
                  <button
                    type="button"
                    className="ax-btn-quiet"
                    onClick={collapseToIdle}
                  >
                    Fermer
                  </button>
                  <button
                    type="button"
                    className="ax-btn-primary"
                    onClick={openSelectedModule}
                  >
                    {openError
                      ? "Réessayer l’ouverture du module"
                      : "Ouvrir le module"}
                  </button>
                </div>
              </section>
            ) : null}
          </div>
        </div>
        {isPacked ? (
          <div className="ax-pack-foot">
            {workflowToggle}
            {authorityAction}
          </div>
        ) : null}
      </div>
      {showActionDialog && selected ? (
        <ActionPreparationDialog
          key={selectionEpoch}
          raw={recentPurchase?.raw ?? query}
          suggestion={selected}
          pickedEntity={pickedEntity}
          recentPurchaseId={recentPurchase?.id}
          initialActions={recentPurchase ? cascadeActions : undefined}
          initialPaymentMethod={recentPurchase ? cascadePayment : undefined}
          isCurrent={() => mountedRef.current && selectionEpoch === queryEpoch.current}
          onBack={backToInput}
        />
      ) : null}
    </div>
  );
}
