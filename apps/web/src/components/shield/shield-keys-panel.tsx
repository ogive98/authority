"use client";

import { useCallback, useEffect, useState } from "react";
import {
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  APageSection,
  ASkeleton,
} from "@/components/a";
import {
  createShieldRecoveryKey,
  fetchShieldKeyring,
  fetchShieldKeyringSessions,
  lockShieldKeyring,
  recoverShieldKeyring,
  rotateShieldKeys,
  type ShieldKeyringSession,
  type ShieldKeyringStatus,
  type ShieldRecoveryKeyIssue,
} from "@/lib/shield-api";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | {
      kind: "ok";
      keyring: ShieldKeyringStatus;
      sessions: ShieldKeyringSession[];
    }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function when(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function tone(status: string): "success" | "warning" | "neutral" {
  if (status === "ACTIVE") return "success";
  if (status === "RETIRED") return "warning";
  return "neutral";
}

export function ShieldKeysPanel() {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [busy, setBusy] = useState<
    "rotate" | "recovery" | "recover" | "lock" | null
  >(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rotatePassphrase, setRotatePassphrase] = useState("");
  const [recoveryIssue, setRecoveryIssue] =
    useState<ShieldRecoveryKeyIssue | null>(null);
  const [recoverCode, setRecoverCode] = useState("");
  const [recoverPassphrase, setRecoverPassphrase] = useState("");

  const load = useCallback(async () => {
    const [keyRes, sessionRes] = await Promise.all([
      fetchShieldKeyring(),
      fetchShieldKeyringSessions(),
    ]);
    if (!keyRes.data) {
      setState(
        keyRes.status === 403
          ? { kind: "forbidden", message: keyRes.message ?? "Accès refusé" }
          : { kind: "error", message: keyRes.message ?? "API indisponible" },
      );
      return;
    }
    if (!sessionRes.data) {
      setState({
        kind: "error",
        message: sessionRes.message ?? "Sessions indisponibles",
      });
      return;
    }
    setState({
      kind: "ok",
      keyring: keyRes.data,
      sessions: sessionRes.data.sessions,
    });
  }, []);

  useEffect(() => {
    setState({ kind: "loading" });
    void load();
  }, [load]);

  async function onRotate() {
    setBusy("rotate");
    setMessage(null);
    setError(null);
    const res = await rotateShieldKeys(rotatePassphrase);
    setBusy(null);
    if (!res.data) {
      setError(
        res.status === 401
          ? "Phrase admin invalide — aucune clé n'a été modifiée."
          : (res.message ?? "Rotation impossible."),
      );
      return;
    }
    setRotatePassphrase("");
    setMessage(
      `Rotation effectuée — keyring v${res.data.currentVersion}. Les anciennes clés restent vérifiables.`,
    );
    setRecoveryIssue(null);
    await load();
  }

  async function onCreateRecovery() {
    setBusy("recovery");
    setMessage(null);
    setError(null);
    const res = await createShieldRecoveryKey();
    setBusy(null);
    if (!res.data) {
      setError(
        res.status === 423
          ? "Déverrouillez d'abord le keyring pour générer un code de récupération."
          : (res.message ?? "Création du code impossible."),
      );
      return;
    }
    setRecoveryIssue(res.data);
    setMessage(
      "Code de récupération créé — copiez-le maintenant, il ne sera plus affiché.",
    );
    await load();
  }

  async function onRecover() {
    setBusy("recover");
    setMessage(null);
    setError(null);
    const res = await recoverShieldKeyring(recoverCode, recoverPassphrase);
    setBusy(null);
    if (!res.data) {
      setError(
        res.status === 401
          ? "Code de récupération invalide."
          : res.status === 404
            ? "Aucune clé de récupération active — générez-en une avant d'en avoir besoin."
            : (res.message ?? "Récupération impossible."),
      );
      return;
    }
    setRecoverCode("");
    setRecoverPassphrase("");
    setMessage(
      "Phrase admin réinitialisée — le keyring est déverrouillé avec la nouvelle phrase.",
    );
    await load();
  }

  async function onLock() {
    setBusy("lock");
    setMessage(null);
    setError(null);
    const res = await lockShieldKeyring();
    setBusy(null);
    if (!res.data) {
      setError(res.message ?? "Verrouillage impossible.");
      return;
    }
    setMessage("Keyring verrouillé — les opérations chiffrées sont bloquées.");
    await load();
  }

  if (state.kind === "loading") {
    return (
      <div className="space-y-3">
        <ASkeleton className="h-24" />
        <ASkeleton className="h-48" />
      </div>
    );
  }

  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }

  if (state.kind === "error") {
    return (
      <AErrorState
        message={state.message}
        retryable
        onRetry={() => void load()}
      />
    );
  }

  const { keyring, sessions } = state;
  const unlocked = keyring.unlocked;
  const recoveryActive = keyring.keys.some(
    (k) => k.kind === "RECOVERY" && k.status === "ACTIVE",
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
        <KeyRound className="h-4 w-4 text-a-accent" aria-hidden />
        <span>Keyring</span>
        <ABadge tone={keyring.configured ? "success" : "warning"}>
          {keyring.configured ? `v${keyring.currentVersion}` : "Absent"}
        </ABadge>
        <ABadge tone={unlocked ? "success" : "warning"}>
          {unlocked ? "Déverrouillé" : "Verrouillé"}
        </ABadge>
        {unlocked ? (
          <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            expire {when(keyring.unlockExpiresAt, locale)}
          </span>
        ) : null}
        <span className="flex-1" />
        <AButton
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void load()}
        >
          <RefreshCw className="mr-1 h-4 w-4" aria-hidden />
          Actualiser
        </AButton>
        <AButton
          type="button"
          size="sm"
          variant="outline"
          disabled={!unlocked || busy != null}
          onClick={() => void onLock()}
        >
          <Lock className="mr-1 h-4 w-4" aria-hidden />
          {busy === "lock" ? "Verrouillage…" : "Verrouiller"}
        </AButton>
      </div>

      {message ? (
        <p className="text-[length:var(--a-text-sm)] text-a-success">{message}</p>
      ) : null}
      {error ? (
        <p className="text-[length:var(--a-text-sm)] text-a-danger">{error}</p>
      ) : null}

      <APageSection
        title="Clés du keyring"
        description="Les clés retirées restent en base pour vérifier les conteneurs signés avant rotation."
      >
        {keyring.keys.length === 0 ? (
          <AEmptyState
            title="Aucune clé"
            description="Initialisez le keyring depuis le coffre chiffré."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[length:var(--a-text-sm)]">
              <thead className="text-[length:var(--a-text-xs)] uppercase text-a-fg-subtle">
                <tr>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">Version</th>
                  <th className="py-2 pr-4">État</th>
                  <th className="py-2 pr-4">Algorithme</th>
                  <th className="py-2 pr-4">Créée</th>
                  <th className="py-2">Retirée</th>
                </tr>
              </thead>
              <tbody>
                {keyring.keys.map((key) => (
                  <tr
                    key={`${key.kind}-${key.version}`}
                    className="border-t border-a-border/60"
                  >
                    <td className="py-2 pr-4 text-a-fg">{key.kind}</td>
                    <td className="a-mono py-2 pr-4 text-a-fg-muted">
                      {key.version}
                    </td>
                    <td className="py-2 pr-4">
                      <ABadge tone={tone(key.status)}>{key.status}</ABadge>
                    </td>
                    <td className="a-mono py-2 pr-4 text-a-fg-muted">
                      {key.algorithm}
                    </td>
                    <td className="py-2 pr-4 text-a-fg-muted">
                      {when(key.createdAt, locale)}
                    </td>
                    <td className="py-2 text-a-fg-subtle">
                      {when(key.retiredAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </APageSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <APageSection
          title="Rotation des clés"
          description="Nouvelle enveloppe KEK (même phrase, sel Argon2id neuf) et nouvelle paire Ed25519. Les fichiers chiffrés restent lisibles."
        >
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
              Phrase admin (confirmation)
              <AInput
                type="password"
                value={rotatePassphrase}
                onChange={(e) => setRotatePassphrase(e.target.value)}
                placeholder="Phrase admin"
                className="w-64"
                aria-label="Phrase admin pour rotation"
              />
            </label>
            <AButton
              type="button"
              size="sm"
              disabled={rotatePassphrase.length < 12 || busy != null}
              onClick={() => void onRotate()}
            >
              <ShieldCheck className="mr-1 h-4 w-4" aria-hidden />
              {busy === "rotate" ? "Rotation…" : "Faire tourner les clés"}
            </AButton>
          </div>
        </APageSection>

        <APageSection
          title="Clé de récupération"
          description="Enveloppe la clé maître par un code à conserver hors ligne. Affiché une seule fois."
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <ABadge tone={recoveryActive ? "success" : "warning"}>
                {recoveryActive ? "Active" : "Aucune"}
              </ABadge>
              <AButton
                type="button"
                size="sm"
                variant="outline"
                disabled={!unlocked || busy != null}
                onClick={() => void onCreateRecovery()}
              >
                <ShieldAlert className="mr-1 h-4 w-4" aria-hidden />
                {busy === "recovery"
                  ? "Génération…"
                  : recoveryActive
                    ? "Remplacer le code"
                    : "Générer un code"}
              </AButton>
            </div>
            {recoveryIssue ? (
              <div className="rounded-[var(--a-radius-md)] border border-a-warning/40 bg-a-warning/10 p-3">
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Code de récupération (v{recoveryIssue.version}) — copiez-le
                  maintenant :
                </p>
                <code className="a-mono mt-1 block break-all text-[length:var(--a-text-sm)] text-a-fg">
                  {recoveryIssue.code}
                </code>
              </div>
            ) : null}
          </div>
        </APageSection>
      </div>

      <APageSection
        title="Récupération contrôlée"
        description="Utilisez le code de récupération si la phrase admin est perdue. Le keyring est ré-enveloppé avec la nouvelle phrase et journalisé."
      >
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
            Code de récupération
            <AInput
              value={recoverCode}
              onChange={(e) => setRecoverCode(e.target.value)}
              placeholder="XXXX-XXXX-XXXX-XXXX-…"
              className="w-72"
              aria-label="Code de récupération"
            />
          </label>
          <label className="flex flex-col gap-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
            Nouvelle phrase admin
            <AInput
              type="password"
              value={recoverPassphrase}
              onChange={(e) => setRecoverPassphrase(e.target.value)}
              placeholder="Nouvelle phrase"
              className="w-56"
              aria-label="Nouvelle phrase admin après récupération"
            />
          </label>
          <AButton
            type="button"
            size="sm"
            disabled={
              recoverCode.trim().length < 20 ||
              recoverPassphrase.length < 12 ||
              busy != null
            }
            onClick={() => void onRecover()}
          >
            {busy === "recover" ? "Récupération…" : "Réinitialiser la phrase"}
          </AButton>
        </div>
      </APageSection>

      <APageSection
        title="Sessions de déverrouillage"
        description="Une seule session déverrouillée par entreprise, expirée automatiquement après 15 minutes."
      >
        {sessions.length === 0 ? (
          <AEmptyState
            title="Keyring verrouillé"
            description="Aucune session active — déverrouillez depuis le coffre chiffré."
          />
        ) : (
          <ul className="space-y-1.5">
            {sessions.map((session) => (
              <li
                key={session.userId}
                className="a-list-row flex items-center justify-between rounded-[var(--a-radius-md)] px-3 py-2.5"
              >
                <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                  utilisateur {session.userId.slice(0, 8)}…
                </span>
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  expire dans{" "}
                  {Math.max(1, Math.round(session.expiresInSeconds / 60))} min ·{" "}
                  {when(session.expiresAt, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </APageSection>
    </div>
  );
}
