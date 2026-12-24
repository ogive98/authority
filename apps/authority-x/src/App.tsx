import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Fuel,
  Link2,
  Loader2,
  LogIn,
  Receipt,
  Search,
  Settings2,
  ShoppingCart,
  Sparkles,
  Truck,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  claimPairCode,
  clearXSessionCache,
  getXSession,
  resolveXSession,
  type XSession,
} from "./device-auth";
import {
  getXPreferences,
  isAbortError,
  listRecentPurchases,
  prepareIntent,
  type BridgeResult,
  type IntentExecuteResult,
  type RecentPurchase,
  type XPaymentMethod,
} from "./engine/bridge";
import type {
  ActionId,
  PreparedCommand,
  ResolvedEntity,
} from "./engine/types";
import {
  EXECUTABLE_ACTIONS,
  IntentConfirmDialog,
  type ConfirmContext,
} from "./IntentConfirmDialog";
import { AuthorityWordmark } from "./components/AuthorityWordmark";
import { ItalianOverlay } from "./lib/i18n/italian-overlay";
import { useXLocale } from "./lib/i18n/locale";

const IS_EMBED =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("embed");
if (IS_EMBED && typeof document !== "undefined") {
  document.documentElement.dataset.embed = "1";
}
const isPacked =
  typeof window !== "undefined" && Boolean(window.authorityX?.pack);

const MAX_QUERY = 512;
const SEARCH_DEBOUNCE_MS = 220;

const QUICK_COMMANDS: Array<{ label: string; text: string }> = [
  { label: "Achat calculé", text: "1000 l lait à 1,2 dt achat Ahmed " },
  { label: "Vente calculée", text: "10 u lait à 5 dt vente Ahmed " },
  { label: "Paiement fournisseur", text: "paiement 500 dt fournisseur Ahmed " },
  { label: "Encaissement client", text: "500 dt encaissement client Ahmed " },
  { label: "Plein véhicule", text: "plein 40 litres 120 TND " },
  { label: "Avance RH", text: "avance 50 Sonia " },
];

function useAuthorityXTheme() {
  useEffect(() => {
    const apply = (value: unknown) => {
      if (value !== "light" && value !== "dark") return;
      document.documentElement.dataset.theme = value;
    };
    const queryTheme = new URLSearchParams(window.location.search).get("theme");
    if (queryTheme === "light" || queryTheme === "dark") apply(queryTheme);
    else if (window.authorityXTheme) apply(window.authorityXTheme);
    else if (window.matchMedia) {
      apply(
        window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark",
      );
    }
    const api = window.authorityX;
    if (api?.getTheme) void api.getTheme().then(apply).catch(() => {});
    const off = api?.onTheme?.((theme) => apply(theme));
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; theme?: unknown } | null;
      if (data?.type === "authority-x:theme") apply(data.theme);
    };
    window.addEventListener("message", onMessage);
    return () => {
      off?.();
      window.removeEventListener("message", onMessage);
    };
  }, []);
}

function iconFor(actionId: ActionId): ReactNode {
  switch (actionId) {
    case "purchase":
      return <ShoppingCart size={15} />;
    case "sale":
      return <Receipt size={15} />;
    case "ap_payment":
      return <CreditCard size={15} />;
    case "ar_payment":
    case "cash_collection":
      return <Banknote size={15} />;
    case "fuel_fill":
      return <Fuel size={15} />;
    case "salary_payment":
    case "salary_advance":
      return <Wallet size={15} />;
    case "transfer":
      return <ArrowLeftRight size={15} />;
    case "journal":
      return <BookOpen size={15} />;
    case "customer_statement":
      return <FileText size={15} />;
    case "expense":
      return <Receipt size={15} />;
    case "open_entity":
      return <Building2 size={15} />;
    default:
      return <Sparkles size={15} />;
  }
}

function entityIcon(kind: ResolvedEntity["kind"]): ReactNode {
  if (kind === "vehicle") return <Truck size={15} />;
  if (kind === "employee") return <User size={15} />;
  if (kind === "supplier") return <Building2 size={15} />;
  return <Users size={15} />;
}

export function App() {
  useAuthorityXTheme();
  const { locale, toggle: toggleLocale } = useXLocale();
  const [booted, setBooted] = useState(false);
  const [session, setSession] = useState<XSession | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [pickedEntity, setPickedEntity] = useState<ResolvedEntity | null>(null);
  const [recentPurchaseId, setRecentPurchaseId] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [prepared, setPrepared] = useState<BridgeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState(0);
  const [retryTick, setRetryTick] = useState(0);
  const [navigationError, setNavigationError] = useState<{
    route: string;
    message: string;
  } | null>(null);

  const [confirm, setConfirm] = useState<ConfirmContext | null>(null);
  const [execution, setExecution] = useState<IntentExecuteResult | null>(null);

  const [recentPurchases, setRecentPurchases] = useState<RecentPurchase[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [recentRestricted, setRecentRestricted] = useState(false);
  const [recentTruncated, setRecentTruncated] = useState(false);
  const [defaultMethod, setDefaultMethod] = useState<XPaymentMethod | null>(
    null,
  );

  const [showPair, setShowPair] = useState(false);
  const [pairCode, setPairCode] = useState("");
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const requestEpoch = useRef(0);
  const preparedEpoch = useRef(-1);
  const prepareController = useRef<AbortController | null>(null);
  const recentEpoch = useRef(0);
  const recentController = useRef<AbortController | null>(null);
  const renderedEpoch = preparedEpoch.current;

  const openAuthority = useCallback((route: string) => {
    const url = route.startsWith("http") ? route : `http://127.0.0.1:3000${route}`;
    setNavigationError(null);
    if (window.authorityX?.openAuthority) {
      void window.authorityX
        .openAuthority(url)
        .then((result) => {
          if (result && result.ok === false) {
            setNavigationError({
              route,
              message: `AUTHORITY ne s’ouvre pas. ${result.error ?? "Réessayez."}`,
            });
          }
        })
        .catch((err: unknown) => {
          setNavigationError({
            route,
            message: `AUTHORITY ne s’ouvre pas. ${
              err instanceof Error ? err.message : String(err)
            }`,
          });
        });
      return;
    }
    if (IS_EMBED) {
      const path = route.startsWith("http")
        ? (() => {
            try {
              const parsed = new URL(route);
              return `${parsed.pathname}${parsed.search}${parsed.hash}`;
            } catch {
              return "/";
            }
          })()
        : route;
      window.parent.postMessage({ type: "authority-x:navigate", path }, "*");
      return;
    }
    const opened = window.open(url, "_blank", "noopener");
    if (!opened) {
      setNavigationError({
        route,
        message:
          "AUTHORITY ne s’ouvre pas. Autorisez les fenêtres pop-up puis réessayez.",
      });
    }
  }, []);

  const hideOrClose = useCallback(() => {
    if (IS_EMBED) {
      window.parent.postMessage({ type: "authority-x:close" }, "*");
      return;
    }
    if (window.authorityX?.hide) {
      void window.authorityX.hide();
      return;
    }
    window.close();
  }, []);

  const loadRecentPurchases = useCallback(() => {
    const epoch = ++recentEpoch.current;
    recentController.current?.abort();
    const controller = new AbortController();
    recentController.current = controller;
    setRecentLoading(true);
    setRecentError(null);
    listRecentPurchases({ limit: 6, days: 180, signal: controller.signal })
      .then((res) => {
        if (recentEpoch.current !== epoch) return;
        setRecentRestricted(res.restricted);
        setRecentTruncated(res.truncated);
        setRecentPurchases(res.purchases);
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || recentEpoch.current !== epoch) return;
        setRecentPurchases([]);
        setRecentRestricted(false);
        setRecentTruncated(false);
        setRecentError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (recentController.current === controller) {
          recentController.current = null;
        }
        if (recentEpoch.current === epoch) setRecentLoading(false);
      });
  }, []);

  const bootSession = useCallback(async () => {
    setSessionError(null);
    try {
      const resolved = await resolveXSession();
      setSession(resolved);
      if (resolved) {
        loadRecentPurchases();
        void getXPreferences()
          .then((prefs) => setDefaultMethod(prefs.defaultPaymentMethod))
          .catch(() => setDefaultMethod(null));
      }
    } catch {
      setSession(null);
    } finally {
      setBooted(true);
    }
  }, [loadRecentPurchases]);

  useEffect(() => {
    void bootSession();
    const offOpen = window.authorityX?.onOpened?.(() => {
      setConfirm(null);
      setExecution(null);
      setError(null);
      setNavigationError(null);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    });
    const offClosed = window.authorityX?.onClosed?.(() => {
      setConfirm(null);
      setExecution(null);
      setError(null);
    });
    return () => {
      offOpen?.();
      offClosed?.();
      recentEpoch.current += 1;
      recentController.current?.abort();
      recentController.current = null;
    };
  }, [bootSession]);

  useEffect(() => {
    if (!session) return;
    const raw = query.trim();
    if (!raw) {
      requestEpoch.current += 1;
      preparedEpoch.current = -1;
      prepareController.current?.abort();
      prepareController.current = null;
      setPrepared(null);
      setPreparing(false);
      setError(null);
      return;
    }
    const epoch = ++requestEpoch.current;
    const controller = new AbortController();
    prepareController.current = controller;
    setPreparing(true);
    const timer = window.setTimeout(() => {
      prepareIntent({
        raw,
        entity: pickedEntity,
        recentPurchaseId: recentPurchaseId ?? undefined,
        signal: controller.signal,
      })
        .then((result) => {
          if (requestEpoch.current !== epoch) return;
          preparedEpoch.current = epoch;
          setPrepared(result);
          setError(null);
          setHighlighted(0);
        })
        .catch((err: unknown) => {
          if (isAbortError(err) || requestEpoch.current !== epoch) return;
          preparedEpoch.current = -1;
          setPrepared(null);
          const message = err instanceof Error ? err.message : String(err);
          setError(message);
          if (message.includes("(401)")) {
            clearXSessionCache();
            void resolveXSession().then((next) => {
              if (!next) setSession(null);
            });
          }
        })
        .finally(() => {
          if (prepareController.current === controller) {
            prepareController.current = null;
          }
          if (requestEpoch.current === epoch) setPreparing(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      if (prepareController.current === controller) {
        prepareController.current = null;
      }
    };
  }, [query, pickedEntity, recentPurchaseId, session, retryTick]);

  const entities =
    prepared?.ambiguous && query.trim() ? prepared.entities : [];
  const suggestions = prepared?.ambiguous ? [] : (prepared?.suggestions ?? []);

  const rowCount = entities.length > 0 ? entities.length : suggestions.length;

  const invalidatePrepare = () => {
    requestEpoch.current += 1;
    preparedEpoch.current = -1;
    prepareController.current?.abort();
    prepareController.current = null;
    setPrepared(null);
    setPreparing(false);
    setHighlighted(0);
  };

  const onQueryChange = (value: string) => {
    const next = value.slice(0, MAX_QUERY);
    invalidatePrepare();
    setQuery(next);
    setPickedEntity(null);
    setRecentPurchaseId(null);
    setExecution(null);
    setError(null);
    setNavigationError(null);
    setPreparing(next.trim().length > 0);
  };

  const chooseEntity = (entity: ResolvedEntity) => {
    if (
      renderedEpoch !== requestEpoch.current ||
      renderedEpoch !== preparedEpoch.current ||
      !prepared?.ambiguous
    ) {
      return;
    }
    invalidatePrepare();
    setPickedEntity(entity);
    setPreparing(true);
  };

  const chooseSuggestion = (index: number) => {
    if (
      renderedEpoch !== requestEpoch.current ||
      renderedEpoch !== preparedEpoch.current ||
      !prepared ||
      prepared.ambiguous
    ) {
      return;
    }
    const suggestion = suggestions[index];
    if (!suggestion) return;
    setNavigationError(null);
    setConfirm({
      raw: query.trim(),
      suggestion,
      parsed: prepared.parsed,
      pickedEntity,
    });
  };

  const pickRecent = (purchase: RecentPurchase) => {
    invalidatePrepare();
    setPickedEntity(null);
    setQuery(purchase.raw.slice(0, MAX_QUERY));
    setRecentPurchaseId(purchase.id);
    setExecution(null);
    setError(null);
    setNavigationError(null);
    setPreparing(true);
    inputRef.current?.focus();
  };

  const resetToFresh = () => {
    invalidatePrepare();
    setExecution(null);
    setConfirm(null);
    setQuery("");
    setPickedEntity(null);
    setRecentPurchaseId(null);
    setError(null);
    setNavigationError(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const retryPrepare = () => {
    if (!query.trim()) return;
    invalidatePrepare();
    setError(null);
    setNavigationError(null);
    setPreparing(true);
    setRetryTick((tick) => tick + 1);
  };

  const retryNavigation = () => {
    if (!navigationError) return;
    openAuthority(navigationError.route);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (confirm) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (rowCount > 0) setHighlighted((h) => (h + 1) % rowCount);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (rowCount > 0) setHighlighted((h) => (h - 1 + rowCount) % rowCount);
    } else if (event.key === "Enter") {
      if (entities.length > 0) {
        event.preventDefault();
        const entity = entities[highlighted];
        if (entity) chooseEntity(entity);
      } else if (suggestions.length > 0) {
        event.preventDefault();
        chooseSuggestion(highlighted);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (execution) setExecution(null);
      else if (query) onQueryChange("");
      else hideOrClose();
    }
  };

  const onPair = async () => {
    if (!pairCode.trim()) return;
    setPairBusy(true);
    setPairError(null);
    try {
      await claimPairCode(pairCode);
      setPairCode("");
      setShowPair(false);
      await bootSession();
    } catch (err) {
      setPairError(err instanceof Error ? err.message : String(err));
    } finally {
      setPairBusy(false);
    }
  };

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.key === "Escape" && !confirm && !execution) {
        if (!query) hideOrClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirm, execution, query, hideOrClose]);

  const liveSession = session ?? getXSession();
  const sessionLabel = liveSession
    ? liveSession.kind === "session"
      ? liveSession.displayName === "Session ERP"
        ? "Session ERP"
        : `${liveSession.displayName} · session ERP`
      : `${liveSession.displayName} · poste appairé`
    : null;
  const hasRows = rowCount > 0;

  const showEmptyState = !query.trim() && !execution;
  const preparedNotices = useMemo(
    () => (prepared && !prepared.ambiguous ? prepared.notices : []),
    [prepared],
  );

  return (
    <div className="axx-shell">
      <ItalianOverlay locale={locale} />
      <header className="axx-top">
        <div className="axx-brand" aria-label="AUTHORITY X">
          <AuthorityWordmark className="axx-brand-wordmark" />
          <span className="axx-brand-x" aria-hidden>
            X
          </span>
        </div>
        <div className="axx-top-right">
          {sessionLabel ? (
            <span className="axx-session" title={sessionLabel}>
              {sessionLabel}
            </span>
          ) : null}
          <button
            type="button"
            className="axx-locale"
            aria-label="Lingua / Langue"
            title="Lingua / Langue"
            onClick={toggleLocale}
          >
            {locale.toUpperCase()}
          </button>
          <button
            type="button"
            className="axx-icon-btn"
            aria-label="Préférences AUTHORITY X"
            title="Configuration dans Préférences › Poste"
            onClick={() => openAuthority("/settings#poste")}
          >
            <Settings2 size={16} />
          </button>
          <button
            type="button"
            className="axx-icon-btn"
            aria-label="Fermer AUTHORITY X"
            title="Fermer (Échap)"
            onClick={hideOrClose}
          >
            <X size={16} />
          </button>
        </div>
      </header>

      {!booted ? (
        <div className="axx-center">
          <Loader2 size={20} className="axx-spin" aria-hidden />
          <p>Connexion à la session AUTHORITY…</p>
        </div>
      ) : !session ? (
        <div className="axx-center axx-unauth">
          <div className="axx-unauth-icon" aria-hidden>
            <LogIn size={20} />
          </div>
          <h1>Session AUTHORITY requise</h1>
          <p>
            Connectez-vous à AUTHORITY : X se lie automatiquement à votre
            session ERP. Aucun code n’est nécessaire sur ce poste.
          </p>
          {sessionError ? (
            <p className="axx-note axx-note-danger">{sessionError}</p>
          ) : null}
          <div className="axx-modal-actions axx-center-actions">
            <button
              type="button"
              className="axx-btn axx-btn-secondary"
              onClick={() => {
                setShowPair((v) => !v);
                setPairError(null);
              }}
            >
              <Link2 size={14} aria-hidden />
              Appairer avec un code
            </button>
            <button
              type="button"
              className="axx-btn axx-btn-primary"
              onClick={() => {
                setSessionError(
                  "Revenez ici après connexion : X détecte votre session automatiquement.",
                );
                openAuthority("/login");
              }}
            >
              <ArrowUpRight size={14} aria-hidden />
              Ouvrir AUTHORITY
            </button>
          </div>
          {showPair ? (
            <form
              className="axx-pair"
              onSubmit={(event) => {
                event.preventDefault();
                void onPair();
              }}
            >
              <p className="axx-pair-hint">
                Code à usage unique généré dans AUTHORITY › Préférences › Poste.
              </p>
              <div className="axx-pair-row">
                <input
                  value={pairCode}
                  onChange={(event) => setPairCode(event.target.value)}
                  placeholder="Code d’appairage"
                  aria-label="Code d’appairage AUTHORITY"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={pairBusy}
                />
                <button
                  type="submit"
                  className="axx-btn axx-btn-primary"
                  disabled={pairBusy || !pairCode.trim()}
                >
                  {pairBusy ? "…" : "Appairer"}
                </button>
              </div>
              {pairError ? (
                <p className="axx-note axx-note-danger" role="alert">
                  {pairError}
                </p>
              ) : null}
            </form>
          ) : null}
        </div>
      ) : (
        <>
          <div className="axx-search">
            <Search size={17} className="axx-search-icon" aria-hidden />
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded={hasRows}
              aria-controls={hasRows ? "axx-options" : undefined}
              aria-autocomplete="list"
              aria-busy={preparing}
              maxLength={MAX_QUERY}
              autoFocus
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Ex. « 1000 l lait à 1,2 dt achat Ahmed » — mots dans n'importe quel ordre"
              aria-label="Saisir une opération AUTHORITY"
              spellCheck={false}
              autoComplete="off"
              disabled={Boolean(confirm)}
            />
            {preparing ? (
              <Loader2 size={15} className="axx-spin axx-search-end" aria-hidden />
            ) : query ? (
              <button
                type="button"
                className="axx-clear"
                aria-label="Effacer la saisie"
                onClick={() => onQueryChange("")}
              >
                <X size={13} />
              </button>
            ) : (
              <kbd className="axx-kbd">Ctrl+Shift+X</kbd>
            )}
          </div>

          <main className="axx-body">
            {navigationError ? (
              <div className="axx-note axx-note-danger" role="alert">
                <AlertTriangle size={14} aria-hidden />
                <span>{navigationError.message}</span>
                <button
                  type="button"
                  className="axx-foot-link"
                  onClick={retryNavigation}
                >
                  Réessayer l’ouverture
                </button>
              </div>
            ) : null}
            {execution ? (
              <ExecutionResult
                result={execution}
                onReset={resetToFresh}
                onOpenAuthority={openAuthority}
              />
            ) : showEmptyState ? (
              <div className="axx-empty">
                <section>
                  <p className="axx-section-label">
                    <Sparkles size={12} aria-hidden /> Actions rapides
                  </p>
                  <div className="axx-chips">
                    {QUICK_COMMANDS.map((cmd) => (
                      <button
                        key={cmd.label}
                        type="button"
                        className="axx-chip"
                        onClick={() => {
                          onQueryChange(cmd.text);
                          inputRef.current?.focus();
                        }}
                      >
                        {cmd.label}
                      </button>
                    ))}
                  </div>
                  <p className="axx-hint">
                    Ex. « 1000 l lait à 1,2 dt achat Ahmed » (total calculé
                    automatiquement), « 10 u lait à 5 dt vente Ahmed », « plein
                    40 litres 120 TND », « avance 50 Sonia », « 500 dt
                    fournisseur paiement Ahmed ». Comptabilité, RH, achats,
                    ventes, trésorerie et tarifs : X comprend les mots dans
                    n’importe quel ordre, prépare, vous confirmez puis exécute.
                  </p>
                </section>
                <section>
                  <p className="axx-section-label">
                    <Clock size={12} aria-hidden /> Achats récents
                  </p>
                  {recentLoading ? (
                    <p className="axx-analyzing">
                      <Loader2 size={14} className="axx-spin" aria-hidden />
                      Chargement des achats récents…
                    </p>
                  ) : recentError ? (
                    <div className="axx-note axx-note-danger" role="alert">
                      <AlertTriangle size={14} aria-hidden />
                      <span>{recentError}</span>
                      <button
                        type="button"
                        className="axx-foot-link"
                        onClick={loadRecentPurchases}
                      >
                        Recharger les achats
                      </button>
                    </div>
                  ) : recentRestricted ? (
                    <p className="axx-hint">
                      Vos droits ne permettent pas de consulter les achats
                      récents.
                    </p>
                  ) : recentPurchases.length === 0 ? (
                    <p className="axx-hint">
                      Aucun achat reçu sur la période.
                    </p>
                  ) : (
                    <>
                      <ul className="axx-list" aria-label="Derniers achats reçus">
                        {recentPurchases.map((purchase) => (
                          <li key={purchase.id}>
                            <button
                              type="button"
                              className="axx-row"
                              onClick={() => pickRecent(purchase)}
                            >
                              <span className="axx-row-icon" aria-hidden>
                                <ShoppingCart size={15} />
                              </span>
                              <span className="axx-row-text">
                                <span className="axx-row-title">
                                  {purchase.product.name}
                                </span>
                                <span className="axx-row-desc">
                                  {purchase.quantity} {purchase.product.uom} ·{" "}
                                  {purchase.supplier.label} · {purchase.amount}{" "}
                                  {purchase.currency}
                                </span>
                              </span>
                              <span className="axx-row-meta">
                                {purchase.receiptNumber} · {purchase.lastAt}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      {recentTruncated ? (
                        <p className="axx-hint">
                          Liste limitée aux achats les plus récents.
                        </p>
                      ) : null}
                    </>
                  )}
                </section>
              </div>
            ) : (
              <>
                {error ? (
                  <div className="axx-note axx-note-danger" role="alert">
                    <AlertTriangle size={14} aria-hidden />
                    <span>{error}</span>
                    <button
                      type="button"
                      className="axx-foot-link"
                      onClick={retryPrepare}
                    >
                      Réessayer
                    </button>
                  </div>
                ) : null}

                {entities.length > 0 ? (
                  <section>
                    <p className="axx-section-label">
                      Plusieurs contacts correspondent — choisissez
                    </p>
                    <ul className="axx-list" role="listbox" id="axx-options">
                      {entities.map((entity, index) => (
                        <li key={`${entity.kind}-${entity.id}`}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={highlighted === index}
                            className={`axx-row ${highlighted === index ? "is-active" : ""}`}
                            onMouseEnter={() => setHighlighted(index)}
                            onClick={() => chooseEntity(entity)}
                          >
                            <span className="axx-row-icon" aria-hidden>
                              {entityIcon(entity.kind)}
                            </span>
                            <span className="axx-row-text">
                              <span className="axx-row-title">
                                {entity.label}
                              </span>
                              <span className="axx-row-desc">{entity.kind}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {preparing ? (
                  <p className="axx-analyzing">
                    <Loader2 size={14} className="axx-spin" aria-hidden />
                    Analyse de la demande…
                  </p>
                ) : null}

                {suggestions.length > 0 ? (
                  <section>
                    <p className="axx-section-label">
                      {suggestions.length === 1
                        ? "Opération proposée"
                        : "Opérations proposées"}
                    </p>
                    <ul className="axx-list" role="listbox" id="axx-options">
                      {suggestions.map((suggestion, index) => (
                        <li key={suggestion.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={highlighted === index}
                            className={`axx-row axx-row-suggestion ${highlighted === index ? "is-active" : ""}`}
                            onMouseEnter={() => setHighlighted(index)}
                            onClick={() => chooseSuggestion(index)}
                          >
                            <span className="axx-row-icon" aria-hidden>
                              {iconFor(suggestion.actionId)}
                            </span>
                            <span className="axx-row-text">
                              <span className="axx-row-title">
                                {suggestion.title}
                              </span>
                              <span className="axx-row-desc">
                                {suggestion.description}
                              </span>
                            </span>
                            <span
                              className={`axx-badge ${
                                EXECUTABLE_ACTIONS.has(suggestion.actionId)
                                  ? "axx-badge-go"
                                  : ""
                              }`}
                            >
                              {EXECUTABLE_ACTIONS.has(suggestion.actionId)
                                ? "Exécutable"
                                : "Écran"}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {prepared && !prepared.ambiguous && suggestions.length === 0 ? (
                  <div className="axx-noresult">
                    <p>Aucune correspondance.</p>
                    {preparedNotices.length > 0 ? (
                      preparedNotices.map((notice) => (
                        <p key={notice}>{notice}</p>
                      ))
                    ) : (
                      <p>
                        Aucune opération reconnue. Essayez « 1000 l lait à 1,2
                        dt achat Ahmed » ou « paiement 500 dt Ahmed ».
                      </p>
                    )}
                  </div>
                ) : null}
              </>
            )}
          </main>

          <footer className="axx-foot">
            <span className="axx-foot-keys">
              ↑↓ choisir · Entrée valider · Échap fermer
            </span>
            <button
              type="button"
              className="axx-foot-link"
              onClick={() => openAuthority("/settings#poste")}
            >
              Préférences › Poste
            </button>
          </footer>
        </>
      )}

      {confirm ? (
        <IntentConfirmDialog
          context={confirm}
          defaultMethod={defaultMethod}
          onClose={() => setConfirm(null)}
          onOpenScreen={(route) => {
            setConfirm(null);
            openAuthority(route);
          }}
          onExecuted={(result) => {
            invalidatePrepare();
            setConfirm(null);
            setExecution(result);
            setQuery("");
            setPickedEntity(null);
            setRecentPurchaseId(null);
            setError(null);
            setNavigationError(null);
          }}
        />
      ) : null}
      {isPacked ? <span className="axx-hidden-marker" aria-hidden /> : null}
    </div>
  );
}

function ExecutionResult({
  result,
  onReset,
  onOpenAuthority,
}: {
  result: IntentExecuteResult;
  onReset: () => void;
  onOpenAuthority: (route: string) => void;
}) {
  return (
    <div className="axx-result">
      <div className="axx-result-head">
        <span className="axx-result-icon" aria-hidden>
          <CheckCircle2 size={20} />
        </span>
        <div className="min-w-0">
          <p className="axx-eyebrow">Exécuté</p>
          <h2 className="axx-result-title">{result.message}</h2>
        </div>
      </div>
      {result.documents.length > 0 ? (
        <ul className="axx-docs">
          {result.documents.map((doc) => (
            <li key={`${doc.kind}-${doc.id}`}>
              <span>{doc.label}</span>
              <strong>{doc.number ?? doc.id.slice(0, 8)}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      {result.warnings.map((warning) => (
        <div key={warning} className="axx-note axx-note-warn">
          <AlertTriangle size={14} aria-hidden />
          <span>{warning}</span>
        </div>
      ))}
      <div className="axx-modal-actions">
        <button
          type="button"
          className="axx-btn axx-btn-secondary"
          onClick={onReset}
        >
          Nouvelle opération
        </button>
        {result.route ? (
          <button
            type="button"
            className="axx-btn axx-btn-primary"
            onClick={() => onOpenAuthority(result.route ?? "/")}
          >
            <ArrowUpRight size={14} aria-hidden />
            Ouvrir dans AUTHORITY
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default App;
