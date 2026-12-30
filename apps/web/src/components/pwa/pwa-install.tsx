"use client";

import Image from "next/image";
import { Check, CloudDownload, Download, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AButton } from "@/components/a/a-button";
import {
  useLayerFocus,
  useWindowLayer,
} from "@/components/a/a-window-engine";
import { cn } from "@/lib/utils";
import { useHydratedLocale } from "@/stores/locale-store";

const TAILSCALE_DOWNLOAD =
  "https://pkgs.tailscale.com/stable/tailscale-setup-latest.exe";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallTargetKey = "erp" | "client" | "employee";

type InstallTarget = {
  key: InstallTargetKey;
  label: string;
  description: string;
  href: string;
  icon: string;
};

const INSTALL_TARGETS: InstallTarget[] = [
  {
    key: "erp",
    label: "AUTHORITY",
    description: "ERP — gestion complète",
    href: "/",
    icon: "/icons/icon-192.png",
  },
  {
    key: "client",
    label: "Portail clients",
    description: "Commandes, livraisons, factures",
    href: "/portal",
    icon: "/icons/icon-portal-192.png",
  },
  {
    key: "employee",
    label: "Portail employés",
    description: "Congés, bulletins, documents",
    href: "/employee-portal",
    icon: "/icons/icon-portal-192.png",
  },
];

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let appInstalled = false;
let promptBound = false;
const promptSubscribers = new Set<() => void>();

function bindInstallEvents() {
  if (promptBound || typeof window === "undefined") return;
  promptBound = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    promptSubscribers.forEach((notify) => notify());
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    appInstalled = true;
    promptSubscribers.forEach((notify) => notify());
  });
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  return (navigator as unknown as { standalone?: boolean }).standalone === true;
}

function currentTarget(): InstallTargetKey {
  if (typeof window === "undefined") return "erp";
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/portal" || path.startsWith("/portal/")) return "client";
  if (path === "/employee-portal" || path.startsWith("/employee-portal/")) {
    return "employee";
  }
  return "erp";
}

type MenuPosition = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
};

export function PwaInstall({
  variant = "button",
}: {
  variant?: "button" | "icon";
}) {
  const [promptEvt, setPromptEvt] = useState<BeforeInstallPromptEvent | null>(
    deferredPrompt,
  );
  const [installed, setInstalled] = useState(appInstalled);
  const [here, setHere] = useState<InstallTargetKey>("erp");
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [electron, setElectron] = useState(false);
  const [erpAvailable, setErpAvailable] = useState(true);
  const [menuPos, setMenuPos] = useState<MenuPosition>({
    top: 0,
    left: 8,
    width: 304,
    maxHeight: 320,
  });
  const locale = useHydratedLocale();
  const it = locale === "it";
  const triggerLabel = it
    ? "Scarica app, portali o Tailscale"
    : "Télécharger l’application, un portail ou Tailscale";
  const ta = {
    install: it ? "Installa" : "Installer",
    download: it ? "Scarica" : "Télécharger",
    close: it ? "Chiudi" : "Fermer",
    tailscale: it ? "Accesso remoto al tailnet" : "Accès distant au tailnet",
    installed: it ? "Installata" : "Installée",
    add: it ? "Aggiungi" : "Ajouter",
    unavailable: it
      ? "Installazione diretta non disponibile qui. Usa il menu del browser ⋮ → « Installa l’app » (Chrome/Edge) o Condividi → « Aggiungi alla schermata di avvio » (iOS)."
      : "Installation directe indisponible ici. Utilisez le menu du navigateur ⋮ → « Installer l’application » (Chrome/Edge) ou Partager → « Sur l’écran d’accueil » (iOS).",
    dialog: it
      ? "Installa AUTHORITY o un portale"
      : "Installer AUTHORITY ou un portail",
  };
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const promptingRef = useRef(false);
  const layer = useWindowLayer(open, { modal: false });
  useLayerFocus(open, panelRef, {
    returnFocusRef: triggerRef,
    manageInitialFocus: false,
    trap: false,
  });

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    setHere(currentTarget());
    const win = window as Window & {
      electronAPI?: { authorityX?: unknown };
    };
    setElectron(Boolean(win.electronAPI?.authorityX));
    bindInstallEvents();
    const sync = () => {
      setPromptEvt(deferredPrompt);
      setInstalled(appInstalled || isStandalone());
    };
    promptSubscribers.add(sync);
    sync();

    const params = new URLSearchParams(window.location.search);
    if (params.get("install") === "1") {
      params.delete("install");
      const query = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
      );
      setOpen(true);
    }

    let cancelled = false;
    if (document.documentElement.dataset.pwa === "1") {
      // Export statique des portails : l'ERP n'est pas installable depuis cette origine.
      setErpAvailable(false);
    } else {
      void fetch("/manifest-erp.json", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((manifest) => {
          if (!cancelled) {
            setErpAvailable(
              Boolean(
                manifest &&
                  typeof manifest === "object" &&
                  Array.isArray((manifest as { icons?: unknown }).icons),
              ),
            );
          }
        })
        .catch(() => {
          if (!cancelled) setErpAvailable(false);
        });
    }

    return () => {
      cancelled = true;
      promptSubscribers.delete(sync);
    };
  }, []);

  const placeMenu = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(320, Math.max(240, window.innerWidth - 16));
    const left = Math.max(
      8,
      Math.min(rect.right - width, window.innerWidth - width - 8),
    );
    const spaceBelow = window.innerHeight - rect.bottom - 6;
    const spaceAbove = rect.top - 6;
    const estimated = electron ? 150 : 340;
    let top = rect.bottom + 6;
    if (spaceBelow < estimated && spaceAbove > spaceBelow) {
      top = Math.max(8, rect.top - 6 - Math.min(estimated, spaceAbove));
    }
    setMenuPos({
      top,
      left,
      width,
      maxHeight: Math.max(180, window.innerHeight - top - 8),
    });
  }, [electron]);

  useLayoutEffect(() => {
    if (!open) return;
    placeMenu();
    const frame = window.requestAnimationFrame(() => {
      placeMenu();
      panelRef.current
        ?.querySelector<HTMLElement>("[data-install-target]")
        ?.focus();
    });
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open, placeMenu]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        !panelRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        closeMenu();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && layer.isTop) closeMenu(true);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, closeMenu, layer.isTop]);

  async function runPrompt() {
    const evt = promptEvt;
    if (!evt || promptingRef.current) return false;
    promptingRef.current = true;
    try {
      await evt.prompt();
      await evt.userChoice.catch(() => null);
      deferredPrompt = null;
      setPromptEvt(null);
      setOpen(false);
      return true;
    } finally {
      promptingRef.current = false;
    }
  }

  async function chooseTarget(target: InstallTarget) {
    setHint(null);
    const hereNow = currentTarget();
    setHere(hereNow);
    if (target.key === hereNow) {
      if (installed || isStandalone()) {
        setOpen(false);
        return;
      }
      if (promptEvt) {
        await runPrompt();
        return;
      }
      setHint(ta.unavailable);
      return;
    }
    window.location.assign(`${target.href}?install=1`);
  }

  if (variant === "button" && installed) {
    return null;
  }

  const targets = electron
    ? []
    : INSTALL_TARGETS.filter((target) => target.key !== "erp" || erpAvailable);

  const panel =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={ta.dialog}
            style={{
              position: "fixed",
              top: menuPos.top,
              left: menuPos.left,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
              zIndex: layer.style.zIndex,
            }}
            className="a-glass-strong overflow-y-auto rounded-[var(--a-radius-md)] p-1"
          >
            <div className="flex items-center justify-between px-2 pt-1.5 pb-1">
              <span className="text-[10px] font-semibold tracking-[0.12em] text-a-fg-subtle uppercase">
                {ta.install}
              </span>
              <button
                type="button"
                onClick={() => closeMenu(true)}
                aria-label={ta.close}
                className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-subtle transition-colors hover:bg-a-surface-3 hover:text-a-fg"
              >
                <X className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </div>
            {targets.length > 0 ? (
            <div className="space-y-0.5">
              {targets.map((target) => {
                const isCurrent = target.key === here;
                const isInstalled = isCurrent && installed;
                return (
                  <button
                    key={target.key}
                    type="button"
                    data-install-target
                    onClick={() => void chooseTarget(target)}
                    className="flex w-full items-center gap-2.5 rounded-[var(--a-radius-sm)] px-2 py-2 text-left transition-colors hover:bg-a-surface-3 focus-visible:bg-a-surface-3 focus-visible:outline-none"
                  >
                    <Image
                      src={target.icon}
                      alt=""
                      width={36}
                      height={36}
                      className="h-9 w-9 shrink-0 rounded-[var(--a-radius-sm)] border border-[color:var(--a-border-subtle)] object-cover"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-medium text-a-fg">
                        {target.label}
                      </span>
                      <span className="block truncate text-[10px] text-a-fg-muted">
                        {target.description}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold tracking-[0.04em] uppercase",
                        isInstalled ? "text-a-success" : "text-a-accent",
                      )}
                    >
                      {isInstalled ? (
                        <>
                          <Check className="h-3 w-3" strokeWidth={2} />
                          {ta.installed}
                        </>
                      ) : isCurrent ? (
                        ta.install
                      ) : (
                        ta.add
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            ) : null}
            <div
              className={cn(
                "space-y-0.5",
                targets.length > 0 &&
                  "mt-1 border-t border-[color:var(--a-border-subtle)] pt-1",
              )}
            >
              <div className="px-2 pt-1 pb-0.5">
                <span className="text-[10px] font-semibold tracking-[0.12em] text-a-fg-subtle uppercase">
                  {ta.download}
                </span>
              </div>
              <a
                href={TAILSCALE_DOWNLOAD}
                target="_blank"
                rel="noreferrer"
                data-install-target
                onClick={() => closeMenu()}
                className="flex w-full items-center gap-2.5 rounded-[var(--a-radius-sm)] px-2 py-2 text-left transition-colors hover:bg-a-surface-3 focus-visible:bg-a-surface-3 focus-visible:outline-none"
              >
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--a-radius-sm)] border border-[color:var(--a-border-subtle)] bg-a-surface-3 text-a-fg-muted">
                  <CloudDownload className="h-4 w-4" strokeWidth={1.5} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium text-a-fg">
                    Tailscale (Windows)
                  </span>
                  <span className="block truncate text-[10px] text-a-fg-muted">
                    {ta.tailscale}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center text-[10px] font-semibold tracking-[0.04em] text-a-accent uppercase">
                  {ta.download}
                </span>
              </a>
            </div>
            {hint ? (
              <p
                role="status"
                className="mx-1 mt-1 border-t border-[color:var(--a-border-subtle)] px-1.5 pt-2 text-[10px] leading-relaxed text-a-fg-muted"
              >
                {hint}
              </p>
            ) : null}
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative inline-flex shrink-0">
      {variant === "icon" ? (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            setHint(null);
            setHere(currentTarget());
            setOpen((v) => !v);
          }}
          title={triggerLabel}
          aria-label={triggerLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(
            "a-action-quiet inline-flex h-8 w-8 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted transition-colors hover:text-a-fg",
            open && "bg-a-surface-3 text-a-fg",
          )}
        >
          <Download className="h-4 w-4" strokeWidth={1.5} />
        </button>
      ) : (
        <AButton
          ref={triggerRef}
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setHint(null);
            setHere(currentTarget());
            setOpen((v) => !v);
          }}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="gap-1.5"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
          Installer
        </AButton>
      )}
      {panel}
    </div>
  );
}
