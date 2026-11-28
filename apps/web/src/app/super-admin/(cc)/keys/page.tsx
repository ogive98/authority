"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  Banknote,
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  TimerOff,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AConfirmDialog,
  AEmptyState,
  AErrorState,
  AInput,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  ATabs,
} from "@/components/a";
import { CcSection, CcStat, type CcTone } from "@/components/super-admin/cc-widgets";
import {
  SA_KEYS_EXPORT_URL,
  fetchSaKeys,
  formatMoney,
  formatSaDate,
  issueSaKey,
  markSaKeySold,
  revokeSaKey,
  type SaIssuedKey,
  type SaKeyEdition,
  type SaKeyState,
  type SaKeysStats,
} from "@/lib/super-admin-keys";

const STATE_LABEL: Record<SaKeyState, string> = {
  ISSUED: "Émise",
  SOLD: "Vendue",
  ACTIVE: "Active",
  EXPIRED: "Expirée",
  REVOKED: "Révoquée",
};

const STATE_TONE: Record<SaKeyState, CcTone> = {
  ISSUED: "accent",
  SOLD: "success",
  ACTIVE: "success",
  EXPIRED: "warning",
  REVOKED: "danger",
};

const FILTERS = [
  { id: "all", label: "Toutes" },
  { id: "ISSUED", label: "Émises" },
  { id: "SOLD", label: "Vendues" },
  { id: "ACTIVE", label: "Actives" },
  { id: "EXPIRED", label: "Expirées" },
  { id: "REVOKED", label: "Révoquées" },
] as const;

const EDITION_ORDER: Array<{
  id: SaKeyEdition;
  label: string;
  days: number;
  sites: number;
  users: number;
}> = [
  { id: "demo", label: "Démo", days: 30, sites: 1, users: 5 },
  { id: "starter", label: "Starter", days: 365, sites: 1, users: 10 },
  { id: "pro", label: "Pro", days: 365, sites: 3, users: 50 },
  { id: "enterprise", label: "Entreprise", days: 3650, sites: 999, users: 9999 },
];

export default function SuperAdminKeysPage() {
  const [items, setItems] = useState<SaIssuedKey[] | null>(null);
  const [stats, setStats] = useState<SaKeysStats | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(
    null,
  );
  const [stepUpCode, setStepUpCode] = useState("");

  const [edition, setEdition] = useState<SaKeyEdition>("demo");
  const [durationDays, setDurationDays] = useState("30");
  const [maxSites, setMaxSites] = useState("1");
  const [maxUsers, setMaxUsers] = useState("5");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [issued, setIssued] = useState<SaIssuedKey | null>(null);

  const [sellTarget, setSellTarget] = useState<SaIssuedKey | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<SaIssuedKey | null>(null);

  const reload = useCallback(async () => {
    setLoadError(null);
    const res = await fetchSaKeys();
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setItems(res.data.items);
    setStats(res.data.stats);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const visible = useMemo(() => {
    const list = items ?? [];
    return filter === "all" ? list : list.filter((item) => item.state === filter);
  }, [items, filter]);

  function applyEdition(next: SaKeyEdition) {
    setEdition(next);
    const preset = EDITION_ORDER.find((item) => item.id === next);
    if (preset) {
      setDurationDays(String(preset.days));
      setMaxSites(String(preset.sites));
      setMaxUsers(String(preset.users));
    }
  }

  async function onIssue() {
    if (issuing) return;
    setIssuing(true);
    setFeedback(null);
    setActionError(null);
    setIssued(null);
    const priceValue = price.trim().replace(",", ".");
    const res = await issueSaKey({
      edition,
      durationDays: Number(durationDays) || undefined,
      maxSites: Number(maxSites) || undefined,
      maxUsers: Number(maxUsers) || undefined,
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim() || undefined,
      priceCents:
        priceValue.length > 0
          ? Math.round(Number(priceValue) * 100)
          : undefined,
      note: note.trim() || undefined,
      stepUpCode: stepUpCode.trim() || undefined,
    });
    if (!res.ok) {
      setActionError(res.message);
    } else {
      setIssued(res.data.item);
      setFeedback(`Clé ${res.data.item.editionLabel} générée pour ${res.data.item.customerName}.`);
      setCustomerName("");
      setCustomerEmail("");
      setPrice("");
      setNote("");
      await reload();
    }
    setIssuing(false);
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(`${label} copié dans le presse-papiers.`);
      setActionError(null);
    } catch {
      setActionError("Copie refusée par le navigateur — sélectionnez le texte manuellement.");
    }
  }

  async function onSold(id: string) {
    if (busyKey) return;
    setBusyKey(id);
    setRowError(null);
    setFeedback(null);
    const res = await markSaKeySold(id, stepUpCode.trim() || undefined);
    if (!res.ok) setRowError({ id, message: res.message });
    else {
      setFeedback("Clé marquée vendue.");
      await reload();
    }
    setBusyKey(null);
  }

  async function onRevoke(id: string) {
    if (busyKey) return;
    setBusyKey(id);
    setRowError(null);
    setFeedback(null);
    const res = await revokeSaKey(id, stepUpCode.trim() || undefined);
    if (!res.ok) setRowError({ id, message: res.message });
    else {
      setFeedback("Clé révoquée — elle ne pourra plus activer une instance.");
      await reload();
    }
    setBusyKey(null);
  }

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Clés & ventes" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} retryable onRetry={() => void reload()} />
        </div>
      </>
    );
  }

  const s = stats;

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Licences"
        title="Clés & ventes"
        description="Générer des clés signées (démo ou payantes), suivre les ventes, révoquer. Chaque clé porte l’édition, les limites et l’expiration."
        primary={
          <div className="flex items-center gap-2">
            <a
              href={SA_KEYS_EXPORT_URL}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2.5 text-[length:var(--a-text-xs)] text-a-fg-muted hover:text-a-fg"
              download
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              Export CSV
            </a>
            <AButton variant="secondary" size="sm" onClick={() => void reload()}>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Rafraîchir
            </AButton>
          </div>
        }
      />

      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <CcStat
            label="Émises"
            value={s ? String(s.issued) : "—"}
            hint="En attente de vente / activation"
            tone="accent"
            icon={KeyRound}
          />
          <CcStat
            label="Vendues"
            value={s ? String(s.sold) : "—"}
            hint="Facturées, pas encore appliquées"
            tone="success"
            icon={BadgeCheck}
          />
          <CcStat
            label="Actives"
            value={s ? String(s.active) : "—"}
            hint="Signature = licence de l’instance"
            tone="success"
            icon={ShieldCheck}
          />
          <CcStat
            label="Expirées"
            value={s ? String(s.expired) : "—"}
            hint={s ? `${s.revoked} révoquée(s)` : undefined}
            tone={s && s.expired > 0 ? "warning" : "neutral"}
            icon={TimerOff}
          />
          <CcStat
            label="Revenu enregistré"
            value={s ? formatMoney(s.revenueCents, s.currency) : "—"}
            hint="Somme des ventes non révoquées"
            tone="accent"
            icon={Banknote}
          />
        </div>

        {feedback ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-success/40 bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
            {feedback}
          </p>
        ) : null}
        {actionError ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-danger/40 bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {actionError}
          </p>
        ) : null}

        <CcSection
          title="Générer une clé"
          caption="La clé est signée HMAC côté serveur et enregistrée au registre. Le code TOTP n’est exigé qu’en production avec MFA."
          actions={
            <label className="flex w-[180px] flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Code TOTP
              </span>
              <AInput
                value={stepUpCode}
                onChange={(e) => setStepUpCode(e.target.value)}
                placeholder="123456"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="a-mono h-8 text-[length:var(--a-text-xs)]"
              />
            </label>
          }
        >
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-4">
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Édition
              </span>
              <select
                className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
                value={edition}
                onChange={(e) => applyEdition(e.target.value as SaKeyEdition)}
              >
                {EDITION_ORDER.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label} — {item.sites} site(s) / {item.users} comptes
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Durée (jours)
              </span>
              <AInput
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                className="a-mono"
                inputMode="numeric"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Sites max
              </span>
              <AInput
                value={maxSites}
                onChange={(e) => setMaxSites(e.target.value)}
                className="a-mono"
                inputMode="numeric"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Comptes max
              </span>
              <AInput
                value={maxUsers}
                onChange={(e) => setMaxUsers(e.target.value)}
                className="a-mono"
                inputMode="numeric"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Client
              </span>
              <AInput
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Raison sociale"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Email client
              </span>
              <AInput
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="contact@client.tn"
                type="email"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Prix (TND)
              </span>
              <AInput
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                className="a-mono"
                inputMode="decimal"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Note
              </span>
              <AInput
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Référence devis, conditions…"
              />
            </label>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Expire le{" "}
              <span className="a-mono">
                {formatSaDate(
                  new Date(
                    Date.now() + (Number(durationDays) || 0) * 86400000,
                  ).toISOString(),
                )}
              </span>{" "}
              · l’édition fixe les modules autorisés.
            </p>
            <AButton
              variant="primary"
              disabled={issuing || customerName.trim().length < 2}
              onClick={() => void onIssue()}
            >
              <KeyRound className="h-4 w-4" strokeWidth={1.75} />
              Générer la clé
            </AButton>
          </div>

          {issued ? (
            <div className="mt-4 space-y-2 rounded-[var(--a-radius-md)] border border-a-accent/40 bg-a-accent-muted p-3">
              <p className="text-[length:var(--a-text-xs)] font-medium text-a-accent">
                Clé générée — copiez-la maintenant, elle reste consultable au registre.
              </p>
              <p className="a-mono break-all rounded-[var(--a-radius-sm)] bg-a-surface-2 px-2 py-1.5 text-[length:var(--a-text-xs)] text-a-fg">
                {issued.key}
              </p>
              <div className="flex flex-wrap gap-2">
                <AButton size="sm" variant="secondary" onClick={() => void copy(issued.key, "Clé")}>
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Copier la clé
                </AButton>
                <AButton
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void copy(
                      JSON.stringify({ payload: issued.payload, signature: issued.signature }, null, 2),
                      "Payload + signature",
                    )
                  }
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Copier payload + signature
                </AButton>
              </div>
            </div>
          ) : null}
        </CcSection>

        <CcSection
          title="Registre des clés"
          caption={
            items == null
              ? "Chargement du registre…"
              : `${visible.length} clé(s) affichée(s) sur ${items.length}.`
          }
          actions={
            <ATabs
              items={FILTERS}
              value={filter}
              onValueChange={(id) => setFilter(id as typeof filter)}
              ariaLabel="Filtrer les clés"
            />
          }
          bodyClassName="p-0"
        >
          {items == null ? (
            <div className="p-[var(--a-space-4)]">
              <ASkeleton className="h-48 w-full" />
            </div>
          ) : visible.length === 0 ? (
            <div className="p-[var(--a-space-4)]">
              <AEmptyState
                title="Aucune clé"
                description="Aucune clé ne correspond à ce filtre. Générez une clé ci-dessus."
              />
            </div>
          ) : (
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Client</ASoftTh>
                  <ASoftTh>Édition</ASoftTh>
                  <ASoftTh>État</ASoftTh>
                  <ASoftTh>Limites</ASoftTh>
                  <ASoftTh>Expire</ASoftTh>
                  <ASoftTh>Prix</ASoftTh>
                  <ASoftTh className="text-right">Actions</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {visible.map((item) => {
                  const busyRow = busyKey === item.id;
                  const rowErr = rowError?.id === item.id ? rowError.message : null;
                  return [
                    <ASoftTr key={item.id}>
                      <ASoftTd>
                        <span className="block text-a-fg">{item.customerName}</span>
                        <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {item.customerEmail ?? formatSaDate(item.createdAt)}
                        </span>
                      </ASoftTd>
                      <ASoftTd>
                        <span className="block text-a-fg">{item.editionLabel}</span>
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {item.plan}
                        </span>
                      </ASoftTd>
                      <ASoftTd>
                        <ABadge tone={STATE_TONE[item.state] ?? "neutral"}>
                          {STATE_LABEL[item.state] ?? item.state}
                        </ABadge>
                      </ASoftTd>
                      <ASoftTd>
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {item.maxSites} site(s) · {item.maxUsers} comptes
                        </span>
                      </ASoftTd>
                      <ASoftTd>
                        <span className="text-a-fg-muted">
                          {formatSaDate(item.expiresAt)}
                        </span>
                      </ASoftTd>
                      <ASoftTd>
                        <span className="a-mono a-tabular text-a-fg-muted">
                          {formatMoney(item.priceCents, item.currency)}
                        </span>
                      </ASoftTd>
                      <ASoftTd className="text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <AButton
                            size="sm"
                            variant="secondary"
                            onClick={() => void copy(item.key, "Clé")}
                          >
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </AButton>
                          {item.state === "ISSUED" || item.state === "EXPIRED" ? (
                            <AButton
                              size="sm"
                              variant="secondary"
                              disabled={busyRow}
                              onClick={() => setSellTarget(item)}
                            >
                              Vendre
                            </AButton>
                          ) : null}
                          {item.state !== "REVOKED" ? (
                            <AButton
                              size="sm"
                              variant="danger"
                              disabled={busyRow}
                              onClick={() => setRevokeTarget(item)}
                            >
                              <ShieldX className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Révoquer
                            </AButton>
                          ) : null}
                        </div>
                      </ASoftTd>
                    </ASoftTr>,
                    rowErr ? (
                      <ASoftTr key={`${item.id}-error`}>
                        <ASoftTd className="text-a-danger" colSpan={7}>
                          {rowErr}
                        </ASoftTd>
                      </ASoftTr>
                    ) : null,
                  ];
                })}
              </tbody>
            </ASoftTable>
          )}
        </CcSection>
      </div>

      <AConfirmDialog
        open={sellTarget != null}
        onOpenChange={(open) => {
          if (!open) setSellTarget(null);
        }}
        risk="money"
        title="Marquer la clé vendue"
        consequence={
          sellTarget
            ? `${sellTarget.key.slice(0, 24)}… pour ${sellTarget.customerName} (${sellTarget.editionLabel}, ${formatMoney(sellTarget.priceCents, sellTarget.currency)}).`
            : ""
        }
        confirmLabel="Marquer vendue"
        onConfirm={async () => {
          if (sellTarget) await onSold(sellTarget.id);
          setSellTarget(null);
        }}
      />

      <AConfirmDialog
        open={revokeTarget != null}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        risk="destroy"
        title="Révoquer la clé"
        consequence={
          revokeTarget
            ? `Toute tentative d’activation avec la clé de ${revokeTarget.customerName} sera refusée. Si cette clé est la licence active de l’instance, la licence courante garde sa signature mais le registre la marque révoquée.`
            : ""
        }
        confirmPhrase="RÉVOQUER"
        confirmLabel="Révoquer"
        onConfirm={async () => {
          if (revokeTarget) await onRevoke(revokeTarget.id);
          setRevokeTarget(null);
        }}
      />
    </>
  );
}