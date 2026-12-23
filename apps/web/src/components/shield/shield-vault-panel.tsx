"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Download,
  FileLock2,
  KeyRound,
  Lock,
  LockOpen,
  ShieldCheck,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  AKpiCard,
  APageSection,
  ASkeleton,
} from "@/components/a";
import {
  bootstrapShieldKeyring,
  changeShieldPassphrase,
  downloadShieldVaultItem,
  encryptShieldVaultItem,
  exportShieldVaultContainer,
  fetchShieldKeyring,
  fetchShieldVaultItems,
  lockShieldKeyring,
  unlockShieldKeyring,
  verifyShieldVaultItem,
  type ShieldKeyringStatus,
  type ShieldVaultItem,
} from "@/lib/shield-api";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime, formatIntlDecimal } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const CATEGORIES = ["DOCUMENT", "INVOICE", "DELIVERY_NOTE", "ARCHIVE"];

type DocOption = {
  id: string;
  number: string;
  title: string;
  coreFileId: string;
};

function when(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function bytes(value: string, locale: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${formatIntlDecimal(n / 1024, locale, 1)} Ko`;
  return `${formatIntlDecimal(n / (1024 * 1024), locale, 2)} Mo`;
}

function short(hex: string): string {
  return hex.length > 20 ? `${hex.slice(0, 12)}…${hex.slice(-8)}` : hex;
}

export function ShieldVaultPanel() {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [keyring, setKeyring] = useState<ShieldKeyringStatus | null>(null);
  const [items, setItems] = useState<ShieldVaultItem[]>([]);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [coreFileId, setCoreFileId] = useState("");
  const [category, setCategory] = useState("DOCUMENT");
  const [changeFrom, setChangeFrom] = useState("");
  const [changeTo, setChangeTo] = useState("");
  const [docs, setDocs] = useState<DocOption[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState("");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const [keyRes, itemRes] = await Promise.all([
      fetchShieldKeyring(),
      fetchShieldVaultItems(),
    ]);
    if (!keyRes.data || !itemRes.data) {
      setState(
        keyRes.status === 403 || itemRes.status === 403
          ? {
              kind: "forbidden",
              message: keyRes.message ?? itemRes.message ?? "Accès refusé",
            }
          : {
              kind: "error",
              message: keyRes.message ?? itemRes.message ?? "API indisponible",
            },
      );
      return;
    }
    setKeyring(keyRes.data);
    setItems(itemRes.data);
    setState({ kind: "ok" });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadDocs = useCallback(async () => {
    setDocsLoading(true);
    try {
      const res = await fetch("/api/v1/documents?limit=100", {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!res.ok) return;
      const body = (await res.json()) as { items: DocOption[] };
      setDocs(
        body.items.map(({ id, number, title, coreFileId }) => ({
          id,
          number,
          title,
          coreFileId,
        })),
      );
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const refreshVault = useCallback(async () => {
    const refreshed = await fetchShieldVaultItems();
    if (refreshed.data) setItems(refreshed.data);
  }, []);

  const markLocked = useCallback(() => {
    setKeyring((current) =>
      current ? { ...current, unlocked: false, unlockExpiresAt: null } : current,
    );
    setPassphrase("");
    setChangeFrom("");
    setChangeTo("");
  }, []);

  useEffect(() => {
    if (!keyring?.unlocked || !keyring.unlockExpiresAt) return;
    const expiresAt = Date.parse(keyring.unlockExpiresAt);
    let active = true;
    const expire = () => {
      markLocked();
      setMessage("Session expirée — déverrouillez le keyring pour continuer.");
    };
    const recheck = () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() >= expiresAt) {
        expire();
        return;
      }
      void fetchShieldKeyring().then((res) => {
        if (!active || !res.data) return;
        if (!res.data.unlocked) markLocked();
        setKeyring(res.data);
      });
    };
    const timer = window.setTimeout(expire, Math.max(0, expiresAt - Date.now()));
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [keyring?.unlocked, keyring?.unlockExpiresAt, markLocked]);

  function showFailure(
    res: { status: number; message?: string; code?: string },
    fallback: string,
  ) {
    if (res.status === 423) {
      markLocked();
      setMessage("Keyring verrouillé — déverrouillez-le pour continuer.");
      return;
    }
    if (res.code === "SHIELD.VAULT_DUPLICATE_CONTENT") {
      setMessage(
        "Contenu déjà présent dans le coffre (empreinte identique) — aucun doublon créé.",
      );
      return;
    }
    if (res.code === "SHIELD.DOCUMENT_MISMATCH") {
      setMessage("Document et fichier incohérents — sélectionnez un document valide.");
      return;
    }
    setMessage(res.message ?? fallback);
  }

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setMessage(null);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  async function onBootstrap() {
    await run("bootstrap", async () => {
      const res = await bootstrapShieldKeyring(passphrase);
      setPassphrase("");
      if (!res.data) {
        showFailure(res, "Initialisation impossible");
        return;
      }
      setKeyring(res.data);
      setMessage("Keyring créé — conservez la phrase admin hors ligne.");
    });
  }

  async function onUnlock() {
    await run("unlock", async () => {
      const res = await unlockShieldKeyring(passphrase);
      setPassphrase("");
      if (!res.data) {
        showFailure(res, "Déverrouillage impossible");
        return;
      }
      setKeyring(res.data);
      setMessage("Keyring déverrouillé.");
    });
  }

  async function onLock() {
    await run("lock", async () => {
      const res = await lockShieldKeyring();
      if (!res.data) {
        showFailure(res, "Verrouillage impossible");
        return;
      }
      markLocked();
      setKeyring(res.data);
      setMessage("Keyring verrouillé — les téléchargements chiffrés sont bloqués.");
    });
  }

  async function onEncrypt() {
    await run("encrypt", async () => {
      const res = await encryptShieldVaultItem({
        coreFileId: coreFileId.trim(),
        category,
      });
      if (!res.data) {
        showFailure(res, "Chiffrement impossible");
        return;
      }
      setCoreFileId("");
      setMessage(`Fichier chiffré en .authvault (${res.data.id}).`);
      await refreshVault();
    });
  }

  async function onEncryptDocument() {
    const doc = docs.find((d) => d.id === selectedDocId);
    if (!doc) {
      setMessage("Sélectionnez un document à chiffrer.");
      return;
    }
    await run("encrypt-doc", async () => {
      const res = await encryptShieldVaultItem({
        coreFileId: doc.coreFileId,
        documentId: doc.id,
        category,
      });
      if (!res.data) {
        showFailure(res, "Chiffrement impossible");
        return;
      }
      setSelectedDocId("");
      setMessage(
        `Document ${doc.number} chiffré — provenance liée (${res.data.id}).`,
      );
      await refreshVault();
    });
  }

  async function onUploadAndEncrypt() {
    if (!uploadTitle.trim() || !uploadFile) {
      setMessage("Titre et fichier requis pour l’import.");
      return;
    }
    await run("upload", async () => {
      const form = new FormData();
      form.set("title", uploadTitle.trim());
      form.set("visibility", "INTERNAL");
      form.set("linkType", "NONE");
      form.set("file", uploadFile);
      const uploaded = await fetch("/api/v1/documents", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      if (!uploaded.ok) {
        const body = (await uploaded.json().catch(() => null)) as {
          message?: string;
          code?: string;
        } | null;
        setMessage(
          body?.message ??
            body?.code ??
            `Import refusé (HTTP ${uploaded.status})`,
        );
        return;
      }
      const doc = (await uploaded.json()) as DocOption;
      const res = await encryptShieldVaultItem({
        coreFileId: doc.coreFileId,
        documentId: doc.id,
        category,
      });
      await loadDocs();
      if (!res.data) {
        setMessage(
          res.code === "SHIELD.VAULT_DUPLICATE_CONTENT"
            ? `Document ${doc.number} importé, mais son contenu est déjà dans le coffre — aucun doublon créé.`
            : `Document ${doc.number} importé, chiffrement refusé : ${res.message ?? "erreur"}`,
        );
        return;
      }
      setUploadTitle("");
      setUploadFile(null);
      setMessage(
        `Import externe ${doc.number} → coffre ${res.data.id} (provenance scellée).`,
      );
      await refreshVault();
    });
  }

  async function onDownload(item: ShieldVaultItem) {
    await run(item.id, async () => {
      const res = await downloadShieldVaultItem(item.id);
      if (!res.data) {
        showFailure(res, "Téléchargement refusé");
        return;
      }
      const url = URL.createObjectURL(res.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `shield-${item.id}`;
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage("Copie déchiffrée téléchargée (journalisée).");
    });
  }

  async function onExportContainer(item: ShieldVaultItem) {
    await run(`export:${item.id}`, async () => {
      const res = await exportShieldVaultContainer(item.id);
      if (!res.blob) {
        showFailure(res, "Export du conteneur impossible");
        return;
      }
      const url = URL.createObjectURL(res.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = res.filename ?? `shield-${item.id}.authvault`;
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage("Conteneur .authvault chiffré exporté (journalisé).");
    });
  }

  async function onVerify(item: ShieldVaultItem) {
    await run(`verify:${item.id}`, async () => {
      const res = await verifyShieldVaultItem(item.id);
      if (!res.data) {
        showFailure(res, "Vérification impossible");
        return;
      }
      setMessage(
        `Intégrité vérifiée — signature et empreintes conformes (${res.data.id}).`,
      );
      const refreshed = await fetchShieldVaultItems();
      if (refreshed.data) setItems(refreshed.data);
    });
  }

  async function onChangePassphrase() {
    await run("passphrase", async () => {
      const res = await changeShieldPassphrase(changeFrom, changeTo);
      setChangeFrom("");
      setChangeTo("");
      if (!res.data) {
        showFailure(res, "Changement de phrase refusé");
        return;
      }
      setKeyring(res.data);
      setMessage("Phrase admin modifiée — les fichiers restent déchiffrables.");
    });
  }

  if (state.kind === "loading") {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <ASkeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }
  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }
  if (state.kind === "error") {
    return (
      <AErrorState message={state.message} retryable onRetry={() => void load()} />
    );
  }

  const unlocked = keyring?.unlocked ?? false;
  const configured = keyring?.configured ?? false;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Keyring"
          value={configured ? `v${keyring?.currentVersion}` : "Absent"}
          delta={unlocked ? "déverrouillé" : "verrouillé"}
          deltaTone={unlocked ? "success" : "warning"}
        />
        <AKpiCard
          label="Session"
          value={unlocked ? when(keyring?.unlockExpiresAt, locale) : "—"}
          delta="expiration 15 min"
        />
        <AKpiCard label="Coffre" value={String(items.length)} delta="fichiers .authvault" />
        <AKpiCard
          label="Signature"
          value={keyring?.signingPublicKey ? "Ed25519" : "—"}
          delta={keyring?.signingPublicKey ? "clé publique scellée" : "à initialiser"}
        />
      </div>

      {message ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">{message}</p>
      ) : null}

      <APageSection
        title="Keyring entreprise"
        description="Clé maître enveloppée par une phrase admin (Argon2id + AES-256-GCM). Déverrouillage en mémoire, expirant après 15 minutes."
      >
        {!configured ? (
          <div className="space-y-3">
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Aucun keyring. Choisissez une phrase admin de 12 caractères minimum —
              elle ne sera jamais stockée en clair.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <AInput
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Phrase admin (12+ caractères)"
                className="w-72"
              />
              <AButton
                type="button"
                size="sm"
                disabled={busy != null || passphrase.length < 12}
                onClick={() => void onBootstrap()}
              >
                <KeyRound className="mr-1 h-4 w-4" aria-hidden />
                Initialiser le keyring
              </AButton>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <ABadge tone={unlocked ? "success" : "warning"}>
                {unlocked ? "Déverrouillé" : "Verrouillé"}
              </ABadge>
              {unlocked ? (
                <AButton
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy != null}
                  onClick={() => void onLock()}
                >
                  <Lock className="mr-1 h-4 w-4" aria-hidden />
                  Verrouiller
                </AButton>
              ) : (
                <>
                  <AInput
                    type="password"
                    autoComplete="current-password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="Phrase admin"
                    aria-label="Phrase admin"
                    className="w-64"
                  />
                  <AButton
                    type="button"
                    size="sm"
                    disabled={busy != null || passphrase.length < 12}
                    onClick={() => void onUnlock()}
                  >
                    <LockOpen className="mr-1 h-4 w-4" aria-hidden />
                    Déverrouiller
                  </AButton>
                </>
              )}
            </div>
            <ul className="flex flex-wrap gap-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
              {keyring?.keys.map((k) => (
                <li
                  key={`${k.kind}-${k.version}`}
                  className="a-card flex items-center gap-2 px-2.5 py-1.5"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-a-accent" aria-hidden />
                  <span className="a-mono">
                    {k.kind} v{k.version}
                  </span>
                  <ABadge tone={k.status === "ACTIVE" ? "success" : "neutral"}>
                    {k.status}
                  </ABadge>
                  <span>{k.algorithm}</span>
                </li>
              ))}
            </ul>
            {unlocked ? (
              <details className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                <summary className="cursor-pointer text-a-accent">
                  Changer la phrase admin
                </summary>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <AInput
                    type="password"
                    value={changeFrom}
                    onChange={(e) => setChangeFrom(e.target.value)}
                    placeholder="Phrase actuelle"
                    className="w-56"
                  />
                  <AInput
                    type="password"
                    value={changeTo}
                    onChange={(e) => setChangeTo(e.target.value)}
                    placeholder="Nouvelle phrase"
                    className="w-56"
                  />
                  <AButton
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      busy != null ||
                      changeFrom.length < 12 ||
                      changeTo.length < 12
                    }
                    onClick={() => void onChangePassphrase()}
                  >
                    Mettre à jour
                  </AButton>
                </div>
              </details>
            ) : null}
          </div>
        )}
      </APageSection>

      <APageSection
        title="Importer dans le coffre"
        description="Téléversez un fichier externe ou chiffrez un document existant : numéro, titre et empreinte du clair sont scellés avec le conteneur. L’original reste intact jusqu’à la migration validée."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
              Document existant
              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                disabled={!unlocked || docsLoading}
                className="h-9 w-80 rounded-xl bg-a-surface-3 px-3 text-[length:var(--a-text-sm)] text-a-fg outline-none focus:ring-2 focus:ring-a-accent"
                aria-label="Document à chiffrer"
              >
                <option value="">
                  {docsLoading ? "Chargement…" : "Choisir un document…"}
                </option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.number} · {d.title}
                  </option>
                ))}
              </select>
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={!unlocked}
              className="h-9 rounded-xl bg-a-surface-3 px-3 text-[length:var(--a-text-sm)] text-a-fg outline-none focus:ring-2 focus:ring-a-accent"
              aria-label="Catégorie de coffre"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <AButton
              type="button"
              size="sm"
              disabled={!unlocked || busy != null || !selectedDocId}
              onClick={() => void onEncryptDocument()}
            >
              <FileLock2 className="mr-1 h-4 w-4" aria-hidden />
              Chiffrer le document
            </AButton>
          </div>

          <div className="flex flex-wrap items-end gap-2 border-t border-a-border pt-4">
            <AInput
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="Titre du nouveau document"
              className="w-64"
              disabled={!unlocked}
              aria-label="Titre du document importé"
            />
            <input
              type="file"
              onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              disabled={!unlocked}
              className="block text-[length:var(--a-text-sm)]"
              aria-label="Fichier externe à importer"
            />
            <AButton
              type="button"
              size="sm"
              disabled={
                !unlocked ||
                busy != null ||
                !uploadFile ||
                !uploadTitle.trim()
              }
              onClick={() => void onUploadAndEncrypt()}
            >
              <FileLock2 className="mr-1 h-4 w-4" aria-hidden />
              {busy === "upload" ? "Import…" : "Téléverser puis chiffrer"}
            </AButton>
          </div>

          <details className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            <summary className="cursor-pointer text-a-accent">
              Avancé : chiffrer par UUID CoreFile
            </summary>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <AInput
                value={coreFileId}
                onChange={(e) => setCoreFileId(e.target.value)}
                placeholder="UUID CoreFile"
                aria-label="UUID CoreFile"
                className="w-80"
                disabled={!unlocked}
              />
              <AButton
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  !unlocked || busy != null || coreFileId.trim().length < 32
                }
                onClick={() => void onEncrypt()}
              >
                Chiffrer dans le coffre
              </AButton>
            </div>
          </details>

          {!unlocked ? (
            <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Déverrouillez le keyring pour importer ou chiffrer.
            </span>
          ) : null}
        </div>
      </APageSection>

      <APageSection
        title="Fichiers du coffre"
        description="Chaque entrée est signée Ed25519, hashée SHA-256 (clair) et SHA-384 (conteneur chiffré), avec la provenance document. Vérifier contrôle signature et empreintes sans exposer le clair ; télécharger passe par le keyring et journalise l’accès."
      >
        {items.length === 0 ? (
          <AEmptyState
            title="Coffre vide"
            description="Téléversez un fichier ou sélectionnez un document existant pour le chiffrer."
          />
        ) : (
          <ul className="space-y-1.5">
            {items.map((item) => (
              <li
                key={item.id}
                className="a-card flex flex-wrap items-center justify-between gap-3 px-3 py-2.5"
              >
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <ABadge tone="info">{item.category}</ABadge>
                    {item.documentTitle ? (
                      <ABadge tone="neutral">{item.documentTitle}</ABadge>
                    ) : (
                      <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        hors document
                      </span>
                    )}
                    <span className="text-[length:var(--a-text-sm)] text-a-fg">
                      {item.mime ?? "document"}
                    </span>
                    <ABadge tone={item.signed ? "success" : "warning"}>
                      {item.signed ? "signé" : "non signé"}
                    </ABadge>
                    <ABadge tone={item.status === "VERIFIED" ? "success" : "info"}>
                      {item.status === "VERIFIED" ? "vérifié" : "chiffré"}
                    </ABadge>
                    <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                      {bytes(item.plaintextSize, locale)} · {when(item.createdAt, locale)}
                    </span>
                  </span>
                  <span className="a-mono truncate text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    clair SHA-256 {short(item.plaintextSha256)} · conteneur SHA-384{" "}
                    {short(item.ciphertextSha384)}
                  </span>
                  <span className="a-mono truncate text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    {item.id} · CoreFile {item.coreFileId}
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <AButton
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!unlocked || busy != null}
                    onClick={() => void onVerify(item)}
                  >
                    <ShieldCheck className="mr-1 h-4 w-4" aria-hidden />
                    {busy === `verify:${item.id}` ? "Vérification…" : "Vérifier"}
                  </AButton>
                  <AButton
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!unlocked || busy != null}
                    onClick={() => void onDownload(item)}
                  >
                    <Download className="mr-1 h-4 w-4" aria-hidden />
                    {busy === item.id ? "Déchiffrement…" : "Télécharger"}
                  </AButton>
                  <AButton
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy != null}
                    onClick={() => void onExportContainer(item)}
                  >
                    <FileLock2 className="mr-1 h-4 w-4" aria-hidden />
                    {busy === `export:${item.id}` ? "Export…" : ".authvault"}
                  </AButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </APageSection>
    </div>
  );
}
