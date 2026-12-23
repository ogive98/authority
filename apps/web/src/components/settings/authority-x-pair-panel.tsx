"use client";

import { useCallback, useEffect, useState } from "react";
import { ABadge, AButton } from "@/components/a";
import { PrefsToggleRow } from "@/components/settings/prefs-toggle-row";
import {
  fetchAuthorityXDevices,
  pairAuthorityXDevice,
  revokeAuthorityXDevice,
  type AuthorityXDevice,
} from "@/lib/identity-devices";
import { useUiT } from "@/lib/i18n/route-labels";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime, formatIntlTime } from "@/lib/i18n/format";
import type { ElectronAuthorityXShortcutState } from "@/types/electron-api";

/**
 * Prefs Poste — AUTHORITY X : global shortcut, native palette and pairing
 * fallback. The primary mode is automatic binding to the ERP session.
 */
export function AuthorityXPairPanel() {
  const { t } = useUiT();
  const locale = useIntlLocale();
  const [items, setItems] = useState<AuthorityXDevice[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bridgeReady, setBridgeReady] = useState(false);
  const [shortcut, setShortcut] =
    useState<ElectronAuthorityXShortcutState | null>(null);
  const [shortcutDraft, setShortcutDraft] = useState("");
  const [shortcutBusy, setShortcutBusy] = useState(false);
  const [shortcutNotice, setShortcutNotice] = useState<string | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  function applyShortcutState(state: ElectronAuthorityXShortcutState) {
    setShortcut(state);
    setShortcutDraft(state.shortcut);
    setShortcutError(
      state.conflict
        ? (state.message ??
            "Raccourci global indisponible (conflit OS ou autre application).")
        : null,
    );
  }

  useEffect(() => {
    const api =
      typeof window !== "undefined" ? window.electronAPI?.authorityX : undefined;
    if (!api) return;
    setBridgeReady(true);
    void api
      .getShortcutState()
      .then((state) => {
        setShortcut(state);
        setShortcutDraft(state.shortcut);
        setShortcutError(
          state.conflict
            ? (state.message ??
                "Raccourci global indisponible (conflit OS ou autre application).")
            : null,
        );
      })
      .catch((err) => {
        setShortcutError(err instanceof Error ? err.message : String(err));
      });
  }, []);

  const reload = useCallback(async () => {
    try {
      setItems(await fetchAuthorityXDevices());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function onToggleShortcut(enabled: boolean) {
    const api = window.electronAPI?.authorityX;
    if (!api) return;
    setShortcutBusy(true);
    setShortcutNotice(null);
    setShortcutError(null);
    try {
      const state = await api.setShortcutEnabled(enabled);
      applyShortcutState(state);
      if (state.ok !== false && !state.conflict) {
        setShortcutNotice(
          enabled ? "Raccourci global activé." : "Raccourci global désactivé.",
        );
      }
    } catch (err) {
      setShortcutError(err instanceof Error ? err.message : String(err));
    } finally {
      setShortcutBusy(false);
    }
  }

  async function onSaveShortcut() {
    const api = window.electronAPI?.authorityX;
    if (!api) return;
    const value = shortcutDraft.trim();
    if (!value) {
      setShortcutError(
        "Saisissez un raccourci (ex. CommandOrControl+Shift+X).",
      );
      return;
    }
    setShortcutBusy(true);
    setShortcutNotice(null);
    setShortcutError(null);
    try {
      const state = await api.setShortcut(value);
      applyShortcutState(state);
      if (state.ok !== false && !state.conflict) {
        setShortcutNotice("Raccourci enregistré sur ce poste.");
      }
    } catch (err) {
      setShortcutError(err instanceof Error ? err.message : String(err));
    } finally {
      setShortcutBusy(false);
    }
  }

  async function onOpenX() {
    const api = window.electronAPI?.authorityX;
    if (!api) return;
    setShortcutError(null);
    try {
      const result = await api.open();
      if (!result.ok) {
        setShortcutError(
          result.message ?? "Impossible d’ouvrir AUTHORITY X.",
        );
      }
    } catch (err) {
      setShortcutError(err instanceof Error ? err.message : String(err));
    }
  }

  async function onPair() {
    setBusy(true);
    setError(null);
    try {
      const result = await pairAuthorityXDevice();
      setCode(result.code);
      setExpiresAt(result.expiresAt);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRevoke(id: string) {
    setBusy(true);
    setError(null);
    try {
      await revokeAuthorityXDevice(id);
      if (code) {
        setCode(null);
        setExpiresAt(null);
      }
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onCopy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="space-y-3 pt-4">
      <p className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
        {t("AUTHORITY X")}
      </p>
      <p className="text-[length:var(--a-text-xs)] leading-snug text-a-fg-muted">
        {t(
          "Palette rapide : recherchez, préparez puis validez vos opérations. Liaison automatique à la session ERP du poste — aucun code nécessaire ; l’appairage par code reste un secours.",
        )}
      </p>

      {bridgeReady ? (
        <div className="space-y-3">
          <PrefsToggleRow
            title={t("Raccourci global")}
            description={t(
              "Ouvre la palette AUTHORITY X même quand AUTHORITY est réduit ou en arrière-plan.",
            )}
            checked={Boolean(shortcut?.enabled)}
            onCheckedChange={(on) => void onToggleShortcut(on)}
          />
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[220px] flex-1 space-y-1">
              <span className="block text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("Raccourci clavier")}
              </span>
              <input
                type="text"
                className="a-mono h-9 w-full rounded-lg border border-a-border bg-a-surface-3 px-2.5 text-[length:var(--a-text-sm)] text-a-fg outline-none focus:border-a-accent disabled:opacity-50"
                value={shortcutDraft}
                onChange={(event) => setShortcutDraft(event.target.value)}
                disabled={shortcutBusy || shortcut?.enabled === false}
                placeholder="CommandOrControl+Shift+X"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={shortcutBusy || shortcut?.enabled === false}
              onClick={() => void onSaveShortcut()}
            >
              {t("Enregistrer")}
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="primary"
              disabled={shortcutBusy}
              onClick={() => void onOpenX()}
            >
              {t("Ouvrir AUTHORITY X")}
            </AButton>
          </div>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {t(
              "Format Electron : CommandOrControl+Shift+X. Le réglage est enregistré sur ce poste.",
            )}
          </p>
          {shortcutNotice ? (
            <p className="text-[length:var(--a-text-xs)] text-a-success-fg">
              {shortcutNotice}
            </p>
          ) : null}
          {shortcutError ? (
            <p
              role="alert"
              className="text-[length:var(--a-text-xs)] text-a-danger"
            >
              {shortcutError}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-[length:var(--a-text-xs)] leading-snug text-a-fg-subtle">
          {t(
            "Le raccourci global et l’ouverture de la palette se règlent dans l’application de bureau AUTHORITY. L’appairage par code reste disponible ci-dessous.",
          )}
        </p>
      )}

      <div className="space-y-2 border-t border-[color:var(--a-border-subtle)] pt-3">
        <p className="text-[length:var(--a-text-xs)] font-medium text-a-fg">
          {t("Appairage de secours par code")}
        </p>
        <p className="text-[length:var(--a-text-xs)] leading-snug text-a-fg-muted">
          {t(
            "Générez un code à usage unique à coller dans AUTHORITY X. Aucune écriture métier silencieuse.",
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <AButton
            type="button"
            size="sm"
            variant="primary"
            disabled={busy}
            onClick={() => void onPair()}
          >
            Générer un code
          </AButton>
          {code ? (
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void onCopy()}
            >
              Copier
            </AButton>
          ) : null}
        </div>
        {code ? (
          <div className="space-y-1">
            <p className="a-mono text-[length:var(--a-text-lg)] tracking-widest text-a-fg">
              {code}
            </p>
            {expiresAt ? (
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("Valable 10 min")}
                {" · "}
                {new Date(expiresAt).getTime() ? formatIntlTime(expiresAt, locale) : "—"}
              </p>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <p className="text-[length:var(--a-text-xs)] text-a-danger">
            {error}
          </p>
        ) : null}
        <ul className="space-y-1">
          {items.length === 0 ? (
            <li className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              {t("Aucun appareil appairé")}
            </li>
          ) : (
            items.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-3 py-1"
              >
                <div className="min-w-0">
                  <p className="truncate text-[length:var(--a-text-sm)] text-a-fg">
                    {d.name ?? "AUTHORITY X"}
                  </p>
                  <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {d.pending
                      ? t("En attente")
                      : d.lastSeenAt
                        ? formatIntlDateTime(d.lastSeenAt, locale)
                        : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {d.pending ? (
                    <ABadge tone="warning">{t("En attente")}</ABadge>
                  ) : (
                    <ABadge tone="success">{t("Appairé")}</ABadge>
                  )}
                  <AButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void onRevoke(d.id)}
                  >
                    Révoquer
                  </AButton>
                </div>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
