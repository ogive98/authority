"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AField,
  AFilterBar,
  AForbiddenState,
  AFormSection,
  AInput,
  AListUtilities,
  AOverflowMenu,
  APageBody,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  erpListDescription,
  ADialog,
  useAConfirm,
} from "@/components/a";
import { DocumentActions } from "@/components/document-actions";
import { ATabs } from "@/components/a/a-tabs";
import {
  addBankLines,
  bankLineBadgeTone,
  createApPayment,
  createBankAccount,
  fetchApBills,
  fetchApPayments,
  fetchBankAccounts,
  fetchBankLines,
  fetchBankMatchCandidates,
  fetchBankTreasury,
  ignoreBankLine,
  importBankCsv,
  importBankOfx,
  matchBankLine,
  postBankFee,
  previewBankCsv,
  previewBankOfx,
  unignoreBankLine,
  unmatchBankLine,
  type BankCsvPreview,
  type BankMatchCandidates,
  type BankOfxPreview,
  type BankTreasury,
  type FinApBill,
  type FinApPayment,
  type FinBankAccount,
  type FinBankStatementLine,
} from "@/lib/finance";
import { softSelect } from "@/lib/d294-ui";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; accounts: FinBankAccount[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type LineFilter = "" | "UNMATCHED" | "MATCHED" | "IGNORED";

const LINE_STATUS_FILTERS: { id: LineFilter; label: string }[] = [
  { id: "", label: "Toutes" },
  { id: "UNMATCHED", label: "Non rapprochées" },
  { id: "MATCHED", label: "Rapprochées" },
  { id: "IGNORED", label: "Ignorées" },
];

export default function FinanceBankingPage() {
  const router = useRouter();
  const [confirm, confirmElement] = useAConfirm();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [treasury, setTreasury] = useState<BankTreasury | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lines, setLines] = useState<FinBankStatementLine[]>([]);
  const [linesLoading, setLinesLoading] = useState(false);
  const [lineFilter, setLineFilter] = useState<LineFilter>("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [ignoreTarget, setIgnoreTarget] = useState<string | null>(null);
  const [ignoreMemo, setIgnoreMemo] = useState("Frais bancaires");

  const [accountOpen, setAccountOpen] = useState(false);
  const [accountForm, setAccountForm] = useState<{
    code: string;
    label: string;
    bankName: string;
    rib: string;
    glAccountCode: string;
  } | null>(null);

  const [lineOpen, setLineOpen] = useState(false);
  const [lineForm, setLineForm] = useState<{
    lineDate: string;
    amount: string;
    reference: string;
    counterparty: string;
    memo: string;
  } | null>(null);

  const [matchOpen, setMatchOpen] = useState(false);
  const [candidates, setCandidates] = useState<BankMatchCandidates | null>(
    null,
  );
  const [apPayments, setApPayments] = useState<FinApPayment[]>([]);
  const [postedBills, setPostedBills] = useState<FinApBill[]>([]);
  const [apOpen, setApOpen] = useState(false);
  const [apForm, setApForm] = useState<{
    vendorName: string;
    amount: string;
    method: string;
    paymentDate: string;
    reference: string;
    apBillId: string;
  } | null>(null);

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvPreview, setCsvPreview] = useState<BankCsvPreview | null>(null);

  const [ofxOpen, setOfxOpen] = useState(false);
  const [ofxText, setOfxText] = useState("");
  const [ofxPreview, setOfxPreview] = useState<BankOfxPreview | null>(null);

  const loadAp = useCallback(async () => {
    const [payRes, billRes] = await Promise.all([
      fetchApPayments(),
      fetchApBills({ status: "POSTED", limit: 50 }),
    ]);
    if (payRes.ok) setApPayments(payRes.data.items);
    if (billRes.ok) setPostedBills(billRes.data.items);
  }, []);

  const loadAccounts = useCallback(async () => {
    setState({ kind: "loading" });
    const [res, tre] = await Promise.all([
      fetchBankAccounts(),
      fetchBankTreasury(),
    ]);
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      setState({ kind: "error", message: res.message });
      return;
    }
    setState({ kind: "ok", accounts: res.data.items });
    if (tre.ok) setTreasury(tre.data);
    setSelectedId((prev) => {
      if (prev && res.data.items.some((a) => a.id === prev)) return prev;
      return res.data.items[0]?.id ?? null;
    });
  }, []);

  const loadLines = useCallback(
    async (accountId: string, filter: LineFilter) => {
      setLinesLoading(true);
      const res = await fetchBankLines(accountId, {
        status: filter || undefined,
      });
      setLinesLoading(false);
      if (!res.ok) {
        setFormError(res.message);
        return;
      }
      setLines(res.data.items);
      setFormError(null);
    },
    [],
  );

  useEffect(() => {
    void loadAccounts();
    void loadAp();
  }, [loadAccounts, loadAp]);

  const searchParams = useSearchParams();
  const axPrefillDone = useRef(false);
  useEffect(() => {
    if (axPrefillDone.current) return;
    if (searchParams.get("create") !== "1") return;
    const vendorName = searchParams.get("vendorName")?.trim() ?? "";
    const amount = searchParams.get("amount")?.trim() ?? "";
    if (!vendorName && !amount) return;
    axPrefillDone.current = true;
    setApForm({
      vendorName,
      amount: /^\d+(?:[.,]\d+)?$/.test(amount) ? amount.replace(",", ".") : "",
      method: "BANK_TRANSFER",
      paymentDate: new Date().toISOString().slice(0, 10),
      reference: "",
      apBillId: "",
    });
    setFormError(null);
    setApOpen(true);
  }, [searchParams]);

  useEffect(() => {
    if (selectedId) void loadLines(selectedId, lineFilter);
    else setLines([]);
  }, [selectedId, lineFilter, loadLines]);

  const refresh = useCallback(async () => {
    await loadAccounts();
    await loadAp();
    if (selectedId) await loadLines(selectedId, lineFilter);
  }, [loadAccounts, loadAp, loadLines, selectedId, lineFilter]);

  async function onCreateAccount() {
    if (!accountForm) return;
    setBusy(true);
    setFormError(null);
    const res = await createBankAccount({
      code: accountForm.code,
      label: accountForm.label,
      bankName: accountForm.bankName || undefined,
      rib: accountForm.rib || undefined,
      glAccountCode: accountForm.glAccountCode || undefined,
      isDefault: true,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setAccountOpen(false);
    setAccountForm(null);
    await loadAccounts();
    setSelectedId(res.data.id);
  }

  async function onAddLine() {
    if (!lineForm || !selectedId) return;
    const amount = Number(lineForm.amount.replace(",", "."));
    if (!Number.isFinite(amount) || amount === 0) {
      setFormError("Montant TND requis (≠ 0).");
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await addBankLines(selectedId, [
      {
        lineDate: lineForm.lineDate,
        amount,
        reference: lineForm.reference || undefined,
        counterparty: lineForm.counterparty || undefined,
        memo: lineForm.memo || undefined,
      },
    ]);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setLineOpen(false);
    setLineForm(null);
    await refresh();
  }

  async function openMatch(lineId: string) {
    setBusy(true);
    setFormError(null);
    const res = await fetchBankMatchCandidates(lineId);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setCandidates(res.data);
    setMatchOpen(true);
  }

  async function onMatch(body: {
    paymentId?: string;
    instrumentId?: string;
    apPaymentId?: string;
  }) {
    if (!candidates) return;
    setBusy(true);
    const res = await matchBankLine(candidates.line.id, body);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setMatchOpen(false);
    setCandidates(null);
    await refresh();
  }

  async function onUnmatch(lineId: string) {
    const ok = await confirm({
      risk: "generic",
      title: "Délier ce rapprochement ?",
      consequence: "Aucun impact GL.",
      confirmLabel: "Délier",
    });
    if (!ok) return;
    setBusy(true);
    const res = await unmatchBankLine(lineId);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    await refresh();
  }

  async function onCreateAp() {
    if (!apForm) return;
    const amount = Number(apForm.amount.replace(",", "."));
    if (
      (!apForm.vendorName.trim() && !apForm.apBillId) ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      setFormError("Fournisseur (ou facture AP) et montant TND > 0 requis.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await createApPayment({
      vendorName: apForm.vendorName.trim() || undefined,
      amount,
      method: apForm.method,
      paymentDate: apForm.paymentDate,
      reference: apForm.reference || undefined,
      apBillId: apForm.apBillId || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setApOpen(false);
    setApForm(null);
    await loadAp();
  }

  function onIgnore(lineId: string) {
    setIgnoreMemo("Frais bancaires");
    setIgnoreTarget(lineId);
  }

  async function submitIgnore() {
    if (!ignoreTarget) return;
    const lineId = ignoreTarget;
    const memo = ignoreMemo.trim() || undefined;
    setIgnoreTarget(null);
    setBusy(true);
    const res = await ignoreBankLine(lineId, memo);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    await refresh();
  }

  async function onUnignore(lineId: string) {
    setBusy(true);
    const res = await unignoreBankLine(lineId);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    await refresh();
  }

  async function onCsvPreview() {
    if (!selectedId || !csvText.trim()) return;
    setBusy(true);
    setFormError(null);
    const res = await previewBankCsv(selectedId, csvText);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      setCsvPreview(null);
      return;
    }
    setCsvPreview(res.data);
  }

  async function onCsvImport() {
    if (!selectedId || !csvText.trim()) return;
    setBusy(true);
    setFormError(null);
    const res = await importBankCsv(selectedId, csvText);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setCsvOpen(false);
    setCsvText("");
    setCsvPreview(null);
    await refresh();
  }

  async function onOfxPreview() {
    if (!selectedId || !ofxText.trim()) return;
    setBusy(true);
    setFormError(null);
    const res = await previewBankOfx(selectedId, ofxText);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      setOfxPreview(null);
      return;
    }
    setOfxPreview(res.data);
  }

  async function onOfxImport() {
    if (!selectedId || !ofxText.trim()) return;
    setBusy(true);
    setFormError(null);
    const res = await importBankOfx(selectedId, ofxText);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setOfxOpen(false);
    setOfxText("");
    setOfxPreview(null);
    await refresh();
  }

  async function onPostFee(lineId: string) {
    setBusy(true);
    setFormError(null);
    const res = await postBankFee(lineId);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    await refresh();
  }

  const selected =
    state.kind === "ok"
      ? (state.accounts.find((a) => a.id === selectedId) ?? null)
      : null;

  const csvSample = useMemo(
    () =>
      [
        "date,amount,reference,counterparty,memo",
        "2026-09-01,150.000,VIR-1,Client A,",
        "2026-09-02,-5.250,FRAIS,,Frais bancaires",
      ].join("\n"),
    [],
  );

  function openAccountCreate(defaults?: {
    code: string;
    label: string;
  }) {
    setAccountForm({
      code: defaults?.code ?? "",
      label: defaults?.label ?? "",
      bankName: "",
      rib: "",
      glAccountCode: "",
    });
    setFormError(null);
    setAccountOpen(true);
  }

  const ofxSample = useMemo(
    () =>
      [
        "OFXHEADER:100",
        "DATA:OFXSGML",
        "VERSION:102",
        "",
        "<OFX>",
        "<BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>",
        "<STMTTRN>",
        "<TRNTYPE>CREDIT",
        "<DTPOSTED>20260901",
        "<TRNAMT>150.000",
        "<FITID>FIT-001",
        "<NAME>Client A",
        "<MEMO>Virement",
        "</STMTTRN>",
        "<STMTTRN>",
        "<TRNTYPE>DEBIT",
        "<DTPOSTED>20260902",
        "<TRNAMT>-5.250",
        "<FITID>FIT-002",
        "<NAME>FRAIS",
        "<MEMO>Frais bancaires",
        "</STMTTRN>",
        "</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1>",
        "</OFX>",
      ].join("\n"),
    [],
  );

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Finance"
        title="Banque"
        description={erpListDescription(
          state.kind === "ok" ? state.accounts.length : null,
          "Rapprochement soft AR (+) / AP (−) · CSV/OFX · ignore sans GL · frais (Prefs bank_fee)",
        )}
        primary={
          <AButton type="button" size="sm" onClick={() => openAccountCreate()}>
            Nouveau compte
          </AButton>
        }
        more={
          <div className="flex flex-wrap items-center gap-2">
            {state.kind === "ok" ? (
              <DocumentActions
                filename={
                  lines.length > 0 ? "lignes-bancaires" : "comptes-bancaires"
                }
                rows={
                  lines.length > 0
                    ? lines.map((line) => ({
                        date: line.lineDate,
                        montant: line.amount,
                        devise: line.currency,
                        reference: line.reference,
                        contrepartie: line.counterparty,
                        memo: line.memo,
                        statut:
                          LINE_STATUS_FILTERS.find((f) => f.id === line.status)
                            ?.label ?? line.status,
                      }))
                    : state.accounts.map((account) => ({
                        code: account.code,
                        libelle: account.label,
                        banque: account.bankName,
                        rib: account.rib,
                        iban: account.iban,
                        compte_gl: account.glAccountCode,
                        devise: account.currency,
                        actif: account.active ? "oui" : "non",
                      }))
                }
                message={{
                  title: "Banque AUTHORITY",
                  lines:
                    lines.length > 0
                      ? lines
                          .slice(0, 20)
                          .map(
                            (line) =>
                              `${line.lineDate} — ${
                                line.counterparty ?? line.reference ?? "—"
                              } — ${line.amount} ${line.currency}`,
                          )
                      : state.accounts
                          .slice(0, 20)
                          .map(
                            (account) =>
                              `${account.code} — ${account.label} — ${
                                account.bankName ?? "—"
                              }`,
                          ),
                }}
              />
            ) : null}
            <AOverflowMenu
              items={[
                {
                  id: "payments",
                  label: "Encaissements",
                  onSelect: () => router.push("/finance/payments"),
                },
                {
                  id: "credit-notes",
                  label: "Avoirs",
                  onSelect: () => router.push("/finance/credit-notes"),
                },
                {
                  id: "instruments",
                  label: "Instruments",
                  onSelect: () => router.push("/finance/instruments"),
                },
                {
                  id: "receivables",
                  label: "Créances",
                  onSelect: () => router.push("/finance"),
                },
              ]}
            />
          </div>
        }
      />

      <APageBody>
        {state.kind === "loading" ? <ASkeleton className="h-40 w-full" /> : null}
        {state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : null}
        {state.kind === "error" ? (
          <AErrorState message={state.message} onRetry={() => void loadAccounts()} />
        ) : null}

        {treasury && state.kind === "ok" ? (
          <div className="a-underlay grid gap-3 rounded-md p-[var(--a-space-4)] sm:grid-cols-4">
            <Kpi label="Comptes" value={String(treasury.accountCount)} />
            <Kpi
              label="Non rapprochées"
              value={String(treasury.unmatchedCount)}
            />
            <Kpi label="Rapprochées" value={String(treasury.matchedCount)} />
            <Kpi label="Ignorées" value={String(treasury.ignoredCount)} />
            {treasury.balancesVisible && treasury.glBankBalance != null ? (
              <Kpi
                label={`Solde GL${treasury.glBankCode ? ` ${treasury.glBankCode}` : ""}`}
                value={`${treasury.glBankBalance} ${treasury.currency}`}
              />
            ) : null}
          </div>
        ) : null}

        {state.kind === "ok" && state.accounts.length === 0 ? (
          <AEmptyState
            title="Aucun compte"
            description="Créez un compte bancaire société (RIB/IBAN libres). Pas d’annuaire inventé."
            actionLabel="Nouveau compte"
            onAction={() =>
              openAccountCreate({ code: "BQ1", label: "Compte principal" })
            }
          />
        ) : null}

        {state.kind === "ok" && state.accounts.length > 0 ? (
          <>
            <AFilterBar
              filters={
                <ATabs
                  ariaLabel="Comptes bancaires"
                  value={selectedId ?? state.accounts[0]?.id ?? ""}
                  onValueChange={(id) => setSelectedId(id)}
                  items={state.accounts.map((a) => ({
                    id: a.id,
                    label:
                      a.unmatchedCount > 0
                        ? `${a.code} · ${a.unmatchedCount}`
                        : a.code,
                  }))}
                />
              }
            />

            {selected ? (
              <div className="a-underlay rounded-md p-[var(--a-space-4)] space-y-1">
                <p className="text-[length:var(--a-text-base)] font-medium text-a-fg">
                  {selected.label}
                  {selected.isDefault ? " · défaut" : ""}
                </p>
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted a-mono">
                  {[selected.bankName, selected.rib, selected.iban]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                  {selected.glAccountCode
                    ? ` · GL ${selected.glAccountCode}`
                    : " · GL via accounting.gl.bank"}
                  {` · M${selected.matchedCount}/I${selected.ignoredCount}`}
                </p>
              </div>
            ) : null}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                  Décaissements AP
                </h3>
                <AButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setApForm({
                      vendorName: "",
                      amount: "",
                      method: "BANK_TRANSFER",
                      paymentDate: new Date().toISOString().slice(0, 10),
                      reference: "",
                      apBillId: "",
                    });
                    setFormError(null);
                    setApOpen(true);
                  }}
                >
                  Nouveau décaissement
                </AButton>
              </div>
              {apPayments.length === 0 ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Saisir un décaissement (nom libre ou facture AP postée) puis
                  rapprocher une ligne débit (−). Aucun GL.
                </p>
              ) : (
                <ASoftTable className="min-w-[40rem]">
                  <ASoftThead>
                    <ASoftTr>
                      <ASoftTh>N°</ASoftTh>
                      <ASoftTh>Fournisseur</ASoftTh>
                      <ASoftTh>Facture</ASoftTh>
                      <ASoftTh numeric>Montant</ASoftTh>
                      <ASoftTh>Date</ASoftTh>
                      <ASoftTh>Banque</ASoftTh>
                    </ASoftTr>
                  </ASoftThead>
                  <tbody>
                    {apPayments.map((p) => (
                      <ASoftTr key={p.id}>
                        <ASoftTd className="a-mono">{p.number}</ASoftTd>
                        <ASoftTd>{p.vendorName}</ASoftTd>
                        <ASoftTd className="a-mono">
                          {p.apBillNumber ?? "—"}
                        </ASoftTd>
                        <ASoftTd numeric>
                          {p.amount} {p.currency}
                        </ASoftTd>
                        <ASoftTd className="a-mono">{p.paymentDate}</ASoftTd>
                        <ASoftTd>
                          <ABadge tone={p.matched ? "success" : "neutral"}>
                            {p.matched ? "Rapproché" : "Ouvert"}
                          </ABadge>
                        </ASoftTd>
                      </ASoftTr>
                    ))}
                  </tbody>
                </ASoftTable>
              )}
            </div>

            <AFilterBar
              filters={
                <ATabs
                  ariaLabel="Filtrer les lignes"
                  value={lineFilter || "all"}
                  onValueChange={(id) =>
                    setLineFilter((id === "all" ? "" : id) as LineFilter)
                  }
                  items={LINE_STATUS_FILTERS.map((chip) => ({
                    id: chip.id || "all",
                    label: chip.label,
                  }))}
                />
              }
              utilities={
                <div className="flex flex-wrap items-center gap-2">
                  <AListUtilities
                    onFilter={() => {
                      if (selectedId) void loadLines(selectedId, lineFilter);
                    }}
                  />
                  <AButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!selectedId}
                    onClick={() => {
                      setCsvText(csvSample);
                      setCsvPreview(null);
                      setFormError(null);
                      setCsvOpen(true);
                    }}
                  >
                    Import CSV
                  </AButton>
                  <AButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!selectedId}
                    onClick={() => {
                      setOfxText(ofxSample);
                      setOfxPreview(null);
                      setFormError(null);
                      setOfxOpen(true);
                    }}
                  >
                    Import OFX
                  </AButton>
                  <AButton
                    type="button"
                    size="sm"
                    disabled={!selectedId}
                    onClick={() => {
                      setLineForm({
                        lineDate: new Date().toISOString().slice(0, 10),
                        amount: "",
                        reference: "",
                        counterparty: "",
                        memo: "",
                      });
                      setFormError(null);
                      setLineOpen(true);
                    }}
                  >
                    Ajouter ligne
                  </AButton>
                </div>
              }
            />

            {formError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            ) : null}

            {linesLoading ? <ASkeleton className="h-32 w-full" /> : null}

            {!linesLoading && lines.length === 0 ? (
              <AEmptyState
                title="Aucune ligne"
                description="Saisie manuelle, CSV ou OFX (FITID). + crédit / − débit."
              />
            ) : null}

            {!linesLoading && lines.length > 0 ? (
              <ASoftTable className="min-w-[52rem]">
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Date</ASoftTh>
                    <ASoftTh numeric>Montant</ASoftTh>
                    <ASoftTh>Réf.</ASoftTh>
                    <ASoftTh>Statut</ASoftTh>
                    <ASoftTh>Lien</ASoftTh>
                    <ASoftTh>Actions</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {lines.map((line) => (
                    <ASoftTr key={line.id}>
                      <ASoftTd className="a-mono">{line.lineDate}</ASoftTd>
                      <ASoftTd numeric>
                        {line.amount} {line.currency}
                      </ASoftTd>
                      <ASoftTd>
                        {line.reference || line.counterparty || line.memo || "—"}
                      </ASoftTd>
                      <ASoftTd>
                        <ABadge tone={bankLineBadgeTone(line.status)}>
                          {line.status === "MATCHED"
                            ? "Rapproché"
                            : line.status === "UNMATCHED"
                              ? "Ouvert"
                              : line.feePostedAt
                                ? "Ignoré · GL frais"
                                : "Ignoré"}
                        </ABadge>
                      </ASoftTd>
                      <ASoftTd className="a-mono text-a-fg-muted">
                        {line.match?.paymentNumber ||
                          line.match?.instrumentNumber ||
                          line.match?.apPaymentNumber ||
                          line.fitId ||
                          "—"}
                      </ASoftTd>
                      <ASoftTd>
                        <div className="flex flex-wrap gap-1">
                          {line.status === "UNMATCHED" ? (
                            <>
                              <AButton
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void openMatch(line.id)}
                              >
                                Rapprocher
                              </AButton>
                              <AButton
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void onIgnore(line.id)}
                              >
                                Ignorer
                              </AButton>
                            </>
                          ) : null}
                          {line.status === "MATCHED" ? (
                            <AButton
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => void onUnmatch(line.id)}
                            >
                              Délier
                            </AButton>
                          ) : null}
                          {line.status === "IGNORED" ? (
                            <>
                              {!line.feePostedAt && Number(line.amount) < 0 ? (
                                <AButton
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy}
                                  onClick={() => void onPostFee(line.id)}
                                >
                                  Comptabiliser frais
                                </AButton>
                              ) : null}
                              {!line.feePostedAt ? (
                                <AButton
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy}
                                  onClick={() => void onUnignore(line.id)}
                                >
                                  Réouvrir
                                </AButton>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            ) : null}
          </>
        ) : null}
      </APageBody>

      <ADrawer
        open={accountOpen}
        onOpenChange={setAccountOpen}
        title="Nouveau compte bancaire"
      >
        {accountForm ? (
          <div className="space-y-5 p-4">
            <AFormSection title="Identité">
              <AField label="Code" htmlFor="bank-code">
                <AInput
                  id="bank-code"
                  value={accountForm.code}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, code: e.target.value })
                  }
                />
              </AField>
              <AField label="Libellé" htmlFor="bank-label">
                <AInput
                  id="bank-label"
                  value={accountForm.label}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, label: e.target.value })
                  }
                />
              </AField>
              <AField label="Banque" htmlFor="bank-name">
                <AInput
                  id="bank-name"
                  value={accountForm.bankName}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, bankName: e.target.value })
                  }
                />
              </AField>
            </AFormSection>
            <AFormSection title="Coordonnées">
              <AField label="RIB" htmlFor="bank-rib">
                <AInput
                  id="bank-rib"
                  value={accountForm.rib}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, rib: e.target.value })
                  }
                />
              </AField>
              <AField label="Compte GL (optionnel)" htmlFor="bank-gl">
                <AInput
                  id="bank-gl"
                  value={accountForm.glAccountCode}
                  onChange={(e) =>
                    setAccountForm({
                      ...accountForm,
                      glAccountCode: e.target.value,
                    })
                  }
                />
              </AField>
            </AFormSection>
            {formError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            ) : null}
            <AButton
              type="button"
              disabled={busy || !accountForm.code || !accountForm.label}
              onClick={() => void onCreateAccount()}
            >
              Créer
            </AButton>
          </div>
        ) : null}
      </ADrawer>

      <ADrawer
        open={lineOpen}
        onOpenChange={setLineOpen}
        title="Ligne de relevé"
      >
        {lineForm ? (
          <div className="space-y-5 p-4">
            <AFormSection title="Ligne">
              <AField label="Date" htmlFor="line-date">
                <AInput
                  id="line-date"
                  type="date"
                  value={lineForm.lineDate}
                  onChange={(e) =>
                    setLineForm({ ...lineForm, lineDate: e.target.value })
                  }
                />
              </AField>
              <AField
                label="Montant TND (+ crédit / − débit)"
                htmlFor="line-amount"
              >
                <AInput
                  id="line-amount"
                  value={lineForm.amount}
                  onChange={(e) =>
                    setLineForm({ ...lineForm, amount: e.target.value })
                  }
                />
              </AField>
              <AField label="Référence" htmlFor="line-ref">
                <AInput
                  id="line-ref"
                  value={lineForm.reference}
                  onChange={(e) =>
                    setLineForm({ ...lineForm, reference: e.target.value })
                  }
                />
              </AField>
              <AField label="Contrepartie" htmlFor="line-cp">
                <AInput
                  id="line-cp"
                  value={lineForm.counterparty}
                  onChange={(e) =>
                    setLineForm({ ...lineForm, counterparty: e.target.value })
                  }
                />
              </AField>
              <AField label="Mémo" htmlFor="line-memo">
                <AInput
                  id="line-memo"
                  value={lineForm.memo}
                  onChange={(e) =>
                    setLineForm({ ...lineForm, memo: e.target.value })
                  }
                />
              </AField>
            </AFormSection>
            {formError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            ) : null}
            <AButton
              type="button"
              disabled={busy}
              onClick={() => void onAddLine()}
            >
              Enregistrer
            </AButton>
          </div>
        ) : null}
      </ADrawer>

      <ADrawer
        open={csvOpen}
        onOpenChange={setCsvOpen}
        title="Import CSV"
        description="Colonnes date,amount,reference,counterparty,memo — + crédit / − débit."
      >
        <div className="space-y-5 p-4">
          <AFormSection title="Contenu">
            <AField label="CSV">
              <textarea
                className="a-underlay a-mono min-h-[12rem] w-full rounded-md p-3 text-[length:var(--a-text-xs)] text-a-fg"
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setCsvPreview(null);
                }}
                spellCheck={false}
              />
            </AField>
          </AFormSection>
          {csvPreview ? (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              {csvPreview.lineCount} ligne(s) · délimiteur «{" "}
              {csvPreview.delimiter} » · {csvPreview.errorCount} erreur(s)
            </p>
          ) : null}
          {csvPreview && csvPreview.errors.length > 0 ? (
            <ul className="text-[length:var(--a-text-xs)] text-a-warning space-y-1">
              {csvPreview.errors.slice(0, 5).map((e) => (
                <li key={`${e.row}-${e.message}`}>
                  L{e.row}: {e.message}
                </li>
              ))}
            </ul>
          ) : null}
          {formError ? (
            <p className="text-[length:var(--a-text-sm)] text-a-danger">
              {formError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy || !csvText.trim()}
              onClick={() => void onCsvPreview()}
            >
              Prévisualiser
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy || !csvText.trim()}
              onClick={() => void onCsvImport()}
            >
              Importer
            </AButton>
          </div>
        </div>
      </ADrawer>

      <ADrawer
        open={ofxOpen}
        onOpenChange={setOfxOpen}
        title="Import OFX"
        description="OFX 1.x SGML — STMTTRN + FITID obligatoire (dédup par compte)."
      >
        <div className="space-y-5 p-4">
          <AFormSection title="Contenu">
            <AField label="OFX">
              <textarea
                className="a-underlay a-mono min-h-[12rem] w-full rounded-md p-3 text-[length:var(--a-text-xs)] text-a-fg"
                value={ofxText}
                onChange={(e) => {
                  setOfxText(e.target.value);
                  setOfxPreview(null);
                }}
                spellCheck={false}
              />
            </AField>
          </AFormSection>
          {ofxPreview ? (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              {ofxPreview.lineCount} txn · {ofxPreview.duplicateFitIdCount}{" "}
              FITID déjà connus · {ofxPreview.errorCount} erreur(s)
            </p>
          ) : null}
          {ofxPreview && ofxPreview.errors.length > 0 ? (
            <ul className="text-[length:var(--a-text-xs)] text-a-warning space-y-1">
              {ofxPreview.errors.slice(0, 5).map((e) => (
                <li key={`${e.row}-${e.message}`}>
                  T{e.row}: {e.message}
                </li>
              ))}
            </ul>
          ) : null}
          {formError ? (
            <p className="text-[length:var(--a-text-sm)] text-a-danger">
              {formError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy || !ofxText.trim()}
              onClick={() => void onOfxPreview()}
            >
              Prévisualiser
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy || !ofxText.trim()}
              onClick={() => void onOfxImport()}
            >
              Importer
            </AButton>
          </div>
        </div>
      </ADrawer>

      <ADrawer
        open={matchOpen}
        onOpenChange={setMatchOpen}
        title="Rapprocher"
      >
        {candidates ? (
          <div className="space-y-4">
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Ligne{" "}
              <span className="a-mono text-a-fg">
                {candidates.line.amount} TND
              </span>{" "}
              —{" "}
              {candidates.side === "AP"
                ? "débit : décaissements AP montant exact."
                : candidates.side === "AR"
                  ? "crédit : encaissements / instruments montant exact."
                  : "montant nul — non rapprochable."}
            </p>
            {formError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            ) : null}
            {candidates.side === "AP" ? (
            <div>
              <h4 className="mb-2 text-[length:var(--a-text-sm)] font-medium">
                Décaissements AP
              </h4>
              {(candidates.apPayments ?? []).length === 0 ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Aucun décaissement POSTED non lié au même montant.
                </p>
              ) : (
                <ul className="space-y-2">
                  {(candidates.apPayments ?? []).map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-2 a-underlay rounded-md px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="a-mono text-[length:var(--a-text-sm)]">
                          {p.number}
                        </p>
                        <p className="truncate text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {p.vendorName} · {p.method} · {p.paymentDate}
                        </p>
                      </div>
                      <AButton
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void onMatch({ apPaymentId: p.id })}
                      >
                        Lier
                      </AButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            ) : (
            <>
            <div>
              <h4 className="mb-2 text-[length:var(--a-text-sm)] font-medium">
                Encaissements
              </h4>
              {candidates.payments.length === 0 ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Aucun paiement POSTED non lié.
                </p>
              ) : (
                <ul className="space-y-2">
                  {candidates.payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-2 a-underlay rounded-md px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="a-mono text-[length:var(--a-text-sm)]">
                          {p.number}
                        </p>
                        <p className="truncate text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {p.customerName || "—"} · {p.method} · {p.paymentDate}
                        </p>
                      </div>
                      <AButton
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void onMatch({ paymentId: p.id })}
                      >
                        Lier
                      </AButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4 className="mb-2 text-[length:var(--a-text-sm)] font-medium">
                Instruments
              </h4>
              {candidates.instruments.length === 0 ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Aucun chèque/traite non lié.
                </p>
              ) : (
                <ul className="space-y-2">
                  {candidates.instruments.map((i) => (
                    <li
                      key={i.id}
                      className="flex items-center justify-between gap-2 a-underlay rounded-md px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="a-mono text-[length:var(--a-text-sm)]">
                          {i.number}
                        </p>
                        <p className="truncate text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {i.type} · {i.status} · {i.paymentNumber}
                        </p>
                      </div>
                      <AButton
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void onMatch({ instrumentId: i.id })}
                      >
                        Lier
                      </AButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            </>
            )}
          </div>
        ) : null}
      </ADrawer>

      <ADrawer
        open={apOpen}
        onOpenChange={setApOpen}
        title="Décaissement AP"
        description="Nom libre ou facture AP postée · montant TND · GL Dr AP / Cr Banque via Thunder (D273)."
      >
        {apForm ? (
          <div className="space-y-5 p-4">
            <AFormSection title="Décaissement">
              <AField label="Facture AP (optionnel)">
                <select
                  className={softSelect}
                  value={apForm.apBillId}
                  onChange={(e) => {
                    const apBillId = e.target.value;
                    const bill = postedBills.find((b) => b.id === apBillId);
                    setApForm({
                      ...apForm,
                      apBillId,
                      vendorName: bill
                        ? bill.vendorName
                        : apForm.vendorName,
                      amount:
                        bill && !apForm.amount
                          ? bill.amountTotal
                          : apForm.amount,
                    });
                  }}
                >
                  <option value="">— Aucune —</option>
                  {postedBills.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.number} — {b.vendorName} ({b.amountTotal} {b.currency})
                    </option>
                  ))}
                </select>
              </AField>
              <AField label="Fournisseur" htmlFor="ap-vendor">
                <AInput
                  id="ap-vendor"
                  value={apForm.vendorName}
                  onChange={(e) =>
                    setApForm({ ...apForm, vendorName: e.target.value })
                  }
                />
              </AField>
              <AField label="Montant TND" htmlFor="ap-amount">
                <AInput
                  id="ap-amount"
                  value={apForm.amount}
                  onChange={(e) =>
                    setApForm({ ...apForm, amount: e.target.value })
                  }
                />
              </AField>
              <AField label="Mode">
                <select
                  className={softSelect}
                  value={apForm.method}
                  onChange={(e) =>
                    setApForm({ ...apForm, method: e.target.value })
                  }
                >
                  <option value="BANK_TRANSFER">Virement</option>
                  <option value="CHEQUE">Chèque</option>
                  <option value="CASH">Espèces</option>
                  <option value="OTHER">Autre</option>
                </select>
              </AField>
              <AField label="Date" htmlFor="ap-date">
                <AInput
                  id="ap-date"
                  type="date"
                  value={apForm.paymentDate}
                  onChange={(e) =>
                    setApForm({ ...apForm, paymentDate: e.target.value })
                  }
                />
              </AField>
              <AField label="Référence" htmlFor="ap-ref">
                <AInput
                  id="ap-ref"
                  value={apForm.reference}
                  onChange={(e) =>
                    setApForm({ ...apForm, reference: e.target.value })
                  }
                />
              </AField>
            </AFormSection>
            {formError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            ) : null}
            <AButton
              type="button"
              disabled={busy}
              onClick={() => void onCreateAp()}
            >
              Enregistrer
            </AButton>
          </div>
        ) : null}
      </ADrawer>
      <ADialog
        open={ignoreTarget !== null}
        onOpenChange={(open) => {
          if (!open) setIgnoreTarget(null);
        }}
        title="Ignorer la ligne bancaire"
        description="Frais bancaires ou ligne orpheline — aucun impact GL."
        size="sm"
        footer={
          <>
            <AButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setIgnoreTarget(null)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void submitIgnore()}
            >
              Ignorer
            </AButton>
          </>
        }
      >
        <AField label="Mémo" htmlFor="bank-ignore-memo">
          <AInput
            id="bank-ignore-memo"
            value={ignoreMemo}
            onChange={(e) => setIgnoreMemo(e.target.value)}
            placeholder="Frais bancaires"
            autoComplete="off"
          />
        </AField>
      </ADialog>
      {confirmElement}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">{label}</p>
      <p className="a-mono text-[length:var(--a-text-lg)] a-tabular text-a-fg">
        {value}
      </p>
    </div>
  );
}
