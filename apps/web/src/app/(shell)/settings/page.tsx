"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ABadge,
  AButton,
  AErrorState,
  AInput,
  APageBody,
  AScreenHeader,
} from "@/components/a";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import { PrefsModesOpsPanel } from "@/components/settings/prefs-modes-ops-panel";
import { PrefsSocieteEmitterPanel } from "@/components/settings/prefs-societe-emitter-panel";
import { PrefsDeliveryCratesPanel } from "@/components/settings/prefs-delivery-crates-panel";
import { PrefsBackupPanel } from "@/components/settings/prefs-backup-panel";
import { PrefsPortalsPanel } from "@/components/settings/prefs-portals-panel";
import { UpdatesPanel } from "@/components/settings/updates-panel";
import { PrefsToggleRow } from "@/components/settings/prefs-toggle-row";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { fetchBusinessMeClient } from "@/lib/business-auth";
import { canManageOpsSettings } from "@/lib/ops-admin";
import {
  fetchGlMapping,
  GL_MAPPING_DEFAULTS,
  GL_MAPPING_KEYS,
} from "@/lib/accounting";
import {
  PREFS_COMPARTMENTS,
  type PrefsCompartmentId,
} from "@/lib/prefs-compartments";
import {
  fetchEffectiveSettings,
  fetchExpertiseCatalog,
  fetchSettingsCapabilities,
  postMailTest,
  putCompanySetting,
  putUserSetting,
  upsertExpertise,
  type ExpertiseSlot,
} from "@/lib/settings";
import { fetchIrppBrackets, replaceIrppBrackets } from "@/lib/hr";
import { softPanel } from "@/lib/d294-ui";
import { fetchMailStatus, type MailStatus } from "@/lib/users";
import { fetchRoleGrants, putRoleGrants, type RoleGrants } from "@/lib/users";
import { usePrefsStore, type Density } from "@/stores/prefs-store";
import { useHydratedLocale, useLocaleStore, type ShellLocale } from "@/stores/locale-store";
import {
  SettingsComptabiliteCompartment,
  type GlMapForm,
} from "./settings-comptabilite-compartment";
import {
  SettingsEnvoisInvitationsPanel,
  SettingsEnvoisSalubritePanel,
  SettingsEnvoisSmtpPanel,
} from "./settings-envois-compartment";
import {
  SettingsExpertiseCompartment,
  draftFromSlot,
  emptyDraft,
  slotIsStub,
  type ExpertDraft,
  type ExpertiseLoad,
} from "./settings-expertise-compartment";
import { SettingsFinanceCompartment } from "./settings-finance-compartment";
import { SettingsPosteCompartment } from "./settings-poste-compartment";
import { SettingsRegistrationCompartment } from "./settings-registration-compartment";
import { SettingsRolesCompartment } from "./settings-roles-compartment";
import { SettingsVentesCompartment } from "./settings-ventes-compartment";

const HASH_COMPARTMENTS = new Set<PrefsCompartmentId>([
  "expertise",
  "envois",
  "finance",
  "comptabilite",
  "ventes",
  "livraison",
  "poste",
  "societe",
  "modes",
  "roles",
  "portails",
  "backup",
  "registration",
  "updates",
]);

function parseHashCompartment(hash: string): PrefsCompartmentId | null {
  const id = hash.replace(/^#/, "") as PrefsCompartmentId;
  return HASH_COMPARTMENTS.has(id) ? id : null;
}

function isAdminOnlyCompartment(id: PrefsCompartmentId): boolean {
  return PREFS_COMPARTMENTS.some((c) => c.id === id && c.adminOnly);
}

export default function SettingsPage() {
  const { data: registry, isFetched } = useMeRegistry();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const canCompanyWrite = useMemo(
    () =>
      mounted &&
      registry.modules.some(
        (m) =>
          m.key === "settings" &&
          m.features.some((f) => f.id === "prefs" || f.id === "expertise"),
      ),
    [mounted, registry.modules],
  );
  const meQuery = useQuery({
    queryKey: ["business-me"],
    queryFn: async () => {
      const res = await fetchBusinessMeClient();
      if (!res.ok) throw new Error(res.message);
      return res.data;
    },
    staleTime: 30_000,
  });
  const canManageOpsModes = useMemo(
    () =>
      mounted &&
      canManageOpsSettings(meQuery.data?.roleCode, meQuery.data?.roleLabel),
    [mounted, meQuery.data],
  );
  const canSeeModesCompartment = canCompanyWrite && canManageOpsModes;
  const isCompartmentAllowed = useCallback(
    (id: PrefsCompartmentId) => {
      if (id === "modes") return canSeeModesCompartment;
      return !isAdminOnlyCompartment(id) || canCompanyWrite;
    },
    [canSeeModesCompartment, canCompanyWrite],
  );

  const [compartment, setCompartment] = useState<PrefsCompartmentId>("poste");
  const compartmentInited = useRef(false);
  const [companyDeniedHint, setCompanyDeniedHint] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [expertise, setExpertise] = useState<ExpertiseLoad>({
    kind: "loading",
  });
  const [drafts, setDrafts] = useState<Record<string, ExpertDraft>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [irppBracketDrafts, setIrppBracketDrafts] = useState<
    Array<{ upToMilli: string; rateBps: string; lawRef: string }>
  >([{ upToMilli: "", rateBps: "0", lawRef: "" }]);
  const [irppBracketBusy, setIrppBracketBusy] = useState(false);
  const [irppBracketError, setIrppBracketError] = useState<string | null>(null);
  const [outlookFrom, setOutlookFrom] = useState("");
  const [waPrefix, setWaPrefix] = useState("");
  const [inviteTtl, setInviteTtl] = useState("7");
  const [inviteMinPwd, setInviteMinPwd] = useState("8");
  const [inviteAutoSend, setInviteAutoSend] = useState(true);
  const [inviteSubject, setInviteSubject] = useState("");
  const [inviteBodyText, setInviteBodyText] = useState("");
  const [inviteBodyHtml, setInviteBodyHtml] = useState("");
  const [inviteWebOrigin, setInviteWebOrigin] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpPassSet, setSmtpPassSet] = useState(false);
  const [smtpFrom, setSmtpFrom] = useState("");
  const [envoisBusy, setEnvoisBusy] = useState(false);
  const [mailTestBusy, setMailTestBusy] = useState(false);
  const [dunSmtpHost, setDunSmtpHost] = useState("");
  const [dunSmtpPort, setDunSmtpPort] = useState("587");
  const [dunSmtpSecure, setDunSmtpSecure] = useState(false);
  const [dunSmtpUser, setDunSmtpUser] = useState("");
  const [dunSmtpPass, setDunSmtpPass] = useState("");
  const [dunSmtpPassSet, setDunSmtpPassSet] = useState(false);
  const [dunSmtpFrom, setDunSmtpFrom] = useState("");
  const [dunWaPhoneId, setDunWaPhoneId] = useState("");
  const [dunWaToken, setDunWaToken] = useState("");
  const [dunWaTokenSet, setDunWaTokenSet] = useState(false);
  const [dunWaApiVersion, setDunWaApiVersion] = useState("v21.0");
  const [dunWaTemplateName, setDunWaTemplateName] = useState("");
  const [dunWaTemplateLanguage, setDunWaTemplateLanguage] = useState("");
  const [dunWaTemplateBodyParams, setDunWaTemplateBodyParams] = useState("");
  const [dunWaVerifyToken, setDunWaVerifyToken] = useState("");
  const [dunWaAppSecret, setDunWaAppSecret] = useState("");
  const [dunWaAppSecretSet, setDunWaAppSecretSet] = useState(false);
  const [envoisMsg, setEnvoisMsg] = useState<string | null>(null);
  const [envoisError, setEnvoisError] = useState<string | null>(null);
  const [mailStatus, setMailStatus] = useState<MailStatus | null>(null);

  const [glDraft, setGlDraft] = useState<GlMapForm>({ ...GL_MAPPING_DEFAULTS });
  const [glBusy, setGlBusy] = useState(false);
  const [glMsg, setGlMsg] = useState<string | null>(null);
  const [glError, setGlError] = useState<string | null>(null);

  const [roleCaps, setRoleCaps] = useState<{
    canWriteRole: boolean;
    roles: string[];
  } | null>(null);
  const [roleCapsError, setRoleCapsError] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState("");

  const [roleGrants, setRoleGrants] = useState<RoleGrants | null>(null);
  const [roleGrantKeys, setRoleGrantKeys] = useState<Set<string>>(new Set());
  const [roleGrantsLoading, setRoleGrantsLoading] = useState(false);
  const [roleGrantsBusy, setRoleGrantsBusy] = useState(false);
  const [roleGrantsMsg, setRoleGrantsMsg] = useState<string | null>(null);
  const [roleGrantsError, setRoleGrantsError] = useState<string | null>(null);

  const [salesReserve, setSalesReserve] = useState(true);
  const [salesAutoConfirm, setSalesAutoConfirm] = useState(false);
  const [salesRequireDate, setSalesRequireDate] = useState(false);
  const [salesAllowManualPrice, setSalesAllowManualPrice] = useState(true);
  const [salesDefaultCurrency, setSalesDefaultCurrency] = useState("TND");
  const [invLotHour, setInvLotHour] = useState("0");
  const [invLotTz, setInvLotTz] = useState("Africa/Tunis");
  const [ventesBusy, setVentesBusy] = useState(false);
  const [ventesMsg, setVentesMsg] = useState<string | null>(null);
  const [ventesError, setVentesError] = useState<string | null>(null);

  const [creditEnforce, setCreditEnforce] = useState(false);

  const density = usePrefsStore((s) => s.density);
  const setDensity = usePrefsStore((s) => s.setDensity);
  const theme = usePrefsStore((s) => s.theme);
  const setTheme = usePrefsStore((s) => s.setTheme);
  const locale = useHydratedLocale();
  const setLocale = useLocaleStore((s) => s.setLocale);
  const surfaceMode = usePrefsStore((s) => s.surfaceMode);
  const setSurfaceMode = usePrefsStore((s) => s.setSurfaceMode);
  const sidebarAutoCollapseSec = usePrefsStore((s) => s.sidebarAutoCollapseSec);
  const setSidebarAutoCollapseSec = usePrefsStore(
    (s) => s.setSidebarAutoCollapseSec,
  );

  const opsUnlockCode = usePrefsStore((s) => s.opsUnlockCode);
  const setOpsUnlockCode = usePrefsStore((s) => s.setOpsUnlockCode);
  const [unlockDraft, setUnlockDraft] = useState(opsUnlockCode);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockMsg, setUnlockMsg] = useState<string | null>(null);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const visibleCompartments = useMemo(
    () => PREFS_COMPARTMENTS.filter((c) => isCompartmentAllowed(c.id)),
    [isCompartmentAllowed],
  );

  useEffect(() => {
    setUnlockDraft(opsUnlockCode);
  }, [opsUnlockCode]);

  useEffect(() => {
    if (compartment !== "modes" || !canSeeModesCompartment) return;
    void (async () => {
      const res = await fetchEffectiveSettings();
      if (!res.ok) return;
      const row = res.data.settings.find((s) => s.key === "ops.unlock_code");
      if (typeof row?.value === "string") {
        setOpsUnlockCode(row.value);
      }
    })();
  }, [compartment, canSeeModesCompartment, setOpsUnlockCode]);

  async function onSaveUnlockCode() {
    if (!canSeeModesCompartment || unlockBusy) return;
    const cleaned = unlockDraft.replace(/\D/g, "").slice(0, 12);
    if (cleaned.length < 4) {
      setUnlockError("4 à 12 chiffres requis.");
      setUnlockMsg(null);
      return;
    }
    setUnlockBusy(true);
    setUnlockError(null);
    setUnlockMsg(null);
    const r = await putCompanySetting("ops.unlock_code", cleaned);
    setUnlockBusy(false);
    if (!r.ok) {
      setUnlockError(r.message);
      return;
    }
    setOpsUnlockCode(typeof r.data.value === "string" ? r.data.value : cleaned);
    setUnlockDraft(usePrefsStore.getState().opsUnlockCode);
    setUnlockMsg("Code enregistré (société).");
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1600);
  }

  useEffect(() => {
    const prefs = usePrefsStore.getState();
    prefs.applyDensityToDom(prefs.density);
    prefs.applySurfaceToDom(prefs.surfaceMode);
  }, []);

  const selectCompartment = useCallback(
    (id: PrefsCompartmentId) => {
      if (!isCompartmentAllowed(id)) {
        setCompanyDeniedHint(true);
        setCompartment("poste");
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", "/settings#poste");
        }
        return;
      }
      setCompanyDeniedHint(false);
      setCompartment(id);
      if (typeof window !== "undefined") {
        if (HASH_COMPARTMENTS.has(id)) {
          window.history.replaceState(null, "", `/settings#${id}`);
        } else {
          window.history.replaceState(null, "", "/settings");
        }
      }
    },
    [isCompartmentAllowed],
  );

  useEffect(() => {
    if (!mounted || !isFetched || !meQuery.isFetched) return;
    const hashId =
      typeof window !== "undefined"
        ? parseHashCompartment(window.location.hash)
        : null;

    if (!compartmentInited.current) {
      compartmentInited.current = true;
      if (hashId) {
        if (!isCompartmentAllowed(hashId)) {
          setCompartment("poste");
          setCompanyDeniedHint(true);
          if (typeof window !== "undefined") {
            window.history.replaceState(null, "", "/settings#poste");
          }
        } else {
          setCompartment(hashId);
          setCompanyDeniedHint(false);
        }
        return;
      }
      setCompartment(canCompanyWrite ? "expertise" : "poste");
      return;
    }

    if (!isCompartmentAllowed(compartment)) {
      setCompartment("poste");
    }
  }, [
    mounted,
    isFetched,
    meQuery.isFetched,
    canCompanyWrite,
    compartment,
    isCompartmentAllowed,
  ]);

  const loadExpertise = useCallback(async () => {
    if (!canCompanyWrite) {
      setExpertise({
        kind: "forbidden",
        message: "Réservé à l’administrateur société.",
      });
      return;
    }
    setExpertise({ kind: "loading" });
    const res = await fetchExpertiseCatalog();
    if (!res.ok) {
      if (res.status === 403) {
        setExpertise({ kind: "forbidden", message: res.message });
        return;
      }
      setExpertise({ kind: "error", message: res.message });
      return;
    }
    const nextDrafts: Record<string, ExpertDraft> = {};
    for (const item of res.data.items) {
      if (item.writable) {
        nextDrafts[item.key] = draftFromSlot(item);
      }
    }
    setDrafts(nextDrafts);
    setFormErrors({});
    setExpertise({
      kind: "ok",
      items: res.data.items,
      pending: res.data.pendingExpertCount,
      stubCount:
        res.data.stubUntilExpertCount ??
        res.data.items.filter((i) => slotIsStub(i)).length,
    });

    const bracketsRes = await fetchIrppBrackets();
    if (bracketsRes.ok) {
      if (bracketsRes.data.items.length === 0) {
        setIrppBracketDrafts([{ upToMilli: "", rateBps: "0", lawRef: "" }]);
      } else {
        setIrppBracketDrafts(
          bracketsRes.data.items.map((b) => ({
            upToMilli: b.upToMilli == null ? "" : String(b.upToMilli),
            rateBps: String(b.rateBps),
            lawRef: b.lawRef ?? "",
          })),
        );
      }
      setIrppBracketError(null);
    } else if (bracketsRes.status !== 403) {
      setIrppBracketError(bracketsRes.message);
    }
  }, [canCompanyWrite]);

  useEffect(() => {
    if (compartment === "expertise" && canCompanyWrite) {
      void loadExpertise();
    }
  }, [compartment, loadExpertise, canCompanyWrite]);

  const loadEnvois = useCallback(async () => {
    if (!canCompanyWrite) {
      setEnvoisError("Réservé à l’administrateur société.");
      return;
    }
    setEnvoisError(null);
    const res = await fetchEffectiveSettings();
    if (!res.ok) {
      setEnvoisError(res.message);
      return;
    }
    const get = (key: string) =>
      res.data.settings.find((s) => s.key === key)?.value;
    const str = (key: string) => {
      const v = get(key);
      return typeof v === "string" ? v : v == null ? "" : String(v);
    };
    const num = (key: string, fallback: string) => {
      const v = get(key);
      if (typeof v === "number") return String(v);
      if (typeof v === "string" && v.trim()) return v;
      return fallback;
    };
    const bool = (key: string, fallback: boolean) => {
      const v = get(key);
      if (typeof v === "boolean") return v;
      return fallback;
    };
    setOutlookFrom(str("salubrita.outlook.from_email"));
    setWaPrefix(str("salubrita.whatsapp.default_prefix"));
    setInviteTtl(num("identity.invite.ttl_days", "7"));
    setInviteMinPwd(num("identity.invite.min_password_length", "8"));
    setInviteAutoSend(bool("identity.invite.auto_send", true));
    setInviteSubject(str("identity.invite.email_subject"));
    setInviteBodyText(str("identity.invite.email_body_text"));
    setInviteBodyHtml(str("identity.invite.email_body_html"));
    setInviteWebOrigin(str("identity.invite.web_origin"));
    setSmtpHost(str("identity.smtp.host"));
    setSmtpPort(num("identity.smtp.port", "587"));
    setSmtpSecure(bool("identity.smtp.secure", false));
    setSmtpUser(str("identity.smtp.user"));
    const passRow = res.data.settings.find(
      (s) => s.key === "identity.smtp.pass",
    );
    setSmtpPass("");
    setSmtpPassSet(Boolean(passRow?.secretSet));
    setSmtpFrom(str("identity.smtp.from"));
    setDunSmtpHost(str("finance.dunning.smtp.host"));
    setDunSmtpPort(num("finance.dunning.smtp.port", "587"));
    setDunSmtpSecure(bool("finance.dunning.smtp.secure", false));
    setDunSmtpUser(str("finance.dunning.smtp.user"));
    const dunPassRow = res.data.settings.find(
      (s) => s.key === "finance.dunning.smtp.pass",
    );
    setDunSmtpPass("");
    setDunSmtpPassSet(Boolean(dunPassRow?.secretSet));
    setDunSmtpFrom(str("finance.dunning.smtp.from"));
    setDunWaPhoneId(str("finance.dunning.wa.phone_number_id"));
    const dunTokRow = res.data.settings.find(
      (s) => s.key === "finance.dunning.wa.access_token",
    );
    setDunWaToken("");
    setDunWaTokenSet(Boolean(dunTokRow?.secretSet));
    setDunWaApiVersion(str("finance.dunning.wa.api_version") || "v21.0");
    setDunWaTemplateName(str("finance.dunning.wa.template_name"));
    setDunWaTemplateLanguage(str("finance.dunning.wa.template_language"));
    const bodyParamsRow = res.data.settings.find(
      (s) => s.key === "finance.dunning.wa.template_body_params",
    );
    const bodyParamsVal = bodyParamsRow?.value;
    setDunWaTemplateBodyParams(
      Array.isArray(bodyParamsVal)
        ? bodyParamsVal
            .filter((x): x is string => typeof x === "string")
            .join(", ")
        : "",
    );
    setDunWaVerifyToken(str("finance.dunning.wa.verify_token"));
    const dunSecretRow = res.data.settings.find(
      (s) => s.key === "finance.dunning.wa.app_secret",
    );
    setDunWaAppSecret("");
    setDunWaAppSecretSet(Boolean(dunSecretRow?.secretSet));
    const status = await fetchMailStatus();
    setMailStatus(status.ok ? status.data : null);
  }, [canCompanyWrite]);

  useEffect(() => {
    if (compartment === "envois" && canCompanyWrite) {
      void loadEnvois();
    }
  }, [compartment, loadEnvois, canCompanyWrite]);

  const loadGlMapping = useCallback(async () => {
    if (!canCompanyWrite) return;
    setGlError(null);
    const res = await fetchGlMapping();
    if (!res.ok) {
      setGlError(res.message);
      return;
    }
    setGlDraft({
      ...GL_MAPPING_DEFAULTS,
      ...res.data.codes,
      bankFee: res.data.codes.bankFee ?? "",
      ras: res.data.codes.ras ?? "",
      vatInput: res.data.codes.vatInput ?? "",
      fodec: res.data.codes.fodec ?? "",
      timbre: res.data.codes.timbre ?? "",
    });
  }, [canCompanyWrite]);

  useEffect(() => {
    if (compartment === "comptabilite" && canCompanyWrite) {
      void loadGlMapping();
    }
  }, [compartment, loadGlMapping, canCompanyWrite]);

  useEffect(() => {
    if (compartment !== "roles" || !canCompanyWrite) return;
    void (async () => {
      setRoleCapsError(null);
      const res = await fetchSettingsCapabilities();
      if (!res.ok) {
        setRoleCaps(null);
        setRoleCapsError(res.message);
        return;
      }
      setRoleCaps(res.data);
      setSelectedRole((prev) => prev || res.data.roles[0] || "");
    })();
  }, [compartment, canCompanyWrite]);

  useEffect(() => {
    if (compartment !== "roles" || !canCompanyWrite) return;
    if (!selectedRole) return;
    let cancelled = false;
    void (async () => {
      setRoleGrantsLoading(true);
      setRoleGrantsError(null);
      setRoleGrantsMsg(null);
      const res = await fetchRoleGrants(selectedRole);
      if (cancelled) return;
      if (!res.ok) {
        setRoleGrants(null);
        setRoleGrantKeys(new Set());
        setRoleGrantsError(res.message);
      } else {
        setRoleGrants(res.data);
        setRoleGrantKeys(new Set(res.data.effectiveAllow));
      }
      setRoleGrantsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [compartment, canCompanyWrite, selectedRole]);

  function toggleRoleGrant(key: string, on: boolean) {
    if (!roleGrants) return;
    if (roleGrants.protectedKeys.includes(key)) return;
    setRoleGrantsMsg(null);
    setRoleGrantsError(null);
    setRoleGrantKeys((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  async function onSaveRoleGrants() {
    if (!roleGrants || !selectedRole || roleGrantsBusy) return;
    setRoleGrantsBusy(true);
    setRoleGrantsMsg(null);
    setRoleGrantsError(null);
    const res = await putRoleGrants(selectedRole, [...roleGrantKeys]);
    if (!res.ok) {
      setRoleGrantsError(res.message);
    } else {
      setRoleGrants(res.data);
      setRoleGrantKeys(new Set(res.data.effectiveAllow));
      setRoleGrantsMsg(
        `Pack « ${res.data.label} » enregistré (${res.data.effectiveAllow.length} permissions).`,
      );
    }
    setRoleGrantsBusy(false);
  }

  useEffect(() => {
    if (compartment !== "ventes" || !canCompanyWrite) return;
    void (async () => {
      setVentesError(null);
      const res = await fetchEffectiveSettings();
      if (!res.ok) {
        setVentesError(res.message);
        return;
      }
      const bool = (key: string, fallback: boolean) => {
        const row = res.data.settings.find((s) => s.key === key);
        return typeof row?.value === "boolean" ? row.value : fallback;
      };
      const str = (key: string, fallback: string) => {
        const row = res.data.settings.find((s) => s.key === key);
        return typeof row?.value === "string" && row.value
          ? row.value
          : fallback;
      };
      const num = (key: string, fallback: string) => {
        const row = res.data.settings.find((s) => s.key === key);
        return typeof row?.value === "number" ? String(row.value) : fallback;
      };
      setSalesReserve(bool("sales.reserve_on_confirm", true));
      setSalesAutoConfirm(bool("sales.auto_confirm_on_create", false));
      setSalesRequireDate(bool("sales.require_requested_date", false));
      setSalesAllowManualPrice(bool("sales.allow_manual_price", true));
      setSalesDefaultCurrency(str("sales.default_currency", "TND"));
      setInvLotHour(num("inventory.daily_lot_gen.hour_tunis", "0"));
      setInvLotTz(str("inventory.daily_lot_gen.tz", "Africa/Tunis"));
    })();
  }, [compartment, canCompanyWrite]);

  useEffect(() => {
    if (compartment !== "finance" || !canCompanyWrite) return;
    void (async () => {
      const res = await fetchEffectiveSettings();
      if (!res.ok) return;
      const row = res.data.settings.find(
        (s) => s.key === "finance.credit.enforce",
      );
      setCreditEnforce(typeof row?.value === "boolean" ? row.value : false);
    })();
  }, [compartment, canCompanyWrite]);

  async function onSaveVentes() {
    if (!canCompanyWrite || ventesBusy) return;
    setVentesBusy(true);
    setVentesMsg(null);
    setVentesError(null);
    const hour = Math.max(0, Math.min(23, Number(invLotHour) || 0));
    const puts: Array<{ key: string; value: unknown }> = [
      { key: "sales.reserve_on_confirm", value: salesReserve },
      { key: "sales.auto_confirm_on_create", value: salesAutoConfirm },
      { key: "sales.require_requested_date", value: salesRequireDate },
      { key: "sales.allow_manual_price", value: salesAllowManualPrice },
      {
        key: "sales.default_currency",
        value: salesDefaultCurrency.trim() || "TND",
      },
      { key: "inventory.daily_lot_gen.hour_tunis", value: hour },
      {
        key: "inventory.daily_lot_gen.tz",
        value: invLotTz.trim() || "Africa/Tunis",
      },
    ];
    for (const { key, value } of puts) {
      const r = await putCompanySetting(key, value);
      if (!r.ok) {
        setVentesError(`${key}: ${r.message}`);
        setVentesBusy(false);
        return;
      }
    }
    setVentesBusy(false);
    setVentesMsg("Ventes & stock enregistrés.");
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1600);
  }

  async function onSaveEnvois() {
    if (!canCompanyWrite) return;
    setEnvoisBusy(true);
    setEnvoisMsg(null);
    setEnvoisError(null);
    const puts: Array<{ key: string; value: unknown }> = [
      { key: "salubrita.outlook.from_email", value: outlookFrom.trim() },
      { key: "salubrita.whatsapp.default_prefix", value: waPrefix.trim() },
      {
        key: "identity.invite.ttl_days",
        value: Math.max(1, Number(inviteTtl) || 7),
      },
      {
        key: "identity.invite.min_password_length",
        value: Math.max(6, Number(inviteMinPwd) || 8),
      },
      { key: "identity.invite.auto_send", value: inviteAutoSend },
      { key: "identity.invite.email_subject", value: inviteSubject },
      { key: "identity.invite.email_body_text", value: inviteBodyText },
      { key: "identity.invite.email_body_html", value: inviteBodyHtml },
      {
        key: "identity.invite.web_origin",
        value: inviteWebOrigin.trim(),
      },
      { key: "identity.smtp.host", value: smtpHost.trim() },
      {
        key: "identity.smtp.port",
        value: Math.max(1, Number(smtpPort) || 587),
      },
      { key: "identity.smtp.secure", value: smtpSecure },
      { key: "identity.smtp.user", value: smtpUser.trim() },
      { key: "identity.smtp.pass", value: smtpPass },
      { key: "identity.smtp.from", value: smtpFrom.trim() },
      { key: "finance.dunning.smtp.host", value: dunSmtpHost.trim() },
      {
        key: "finance.dunning.smtp.port",
        value: Math.max(1, Number(dunSmtpPort) || 587),
      },
      { key: "finance.dunning.smtp.secure", value: dunSmtpSecure },
      { key: "finance.dunning.smtp.user", value: dunSmtpUser.trim() },
      { key: "finance.dunning.smtp.pass", value: dunSmtpPass },
      { key: "finance.dunning.smtp.from", value: dunSmtpFrom.trim() },
      {
        key: "finance.dunning.wa.phone_number_id",
        value: dunWaPhoneId.trim(),
      },
      { key: "finance.dunning.wa.access_token", value: dunWaToken },
      {
        key: "finance.dunning.wa.api_version",
        value: dunWaApiVersion.trim() || "v21.0",
      },
      {
        key: "finance.dunning.wa.template_name",
        value: dunWaTemplateName.trim(),
      },
      {
        key: "finance.dunning.wa.template_language",
        value: dunWaTemplateLanguage.trim(),
      },
      {
        key: "finance.dunning.wa.template_body_params",
        value: dunWaTemplateBodyParams
          .split(/[,\n]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      },
      {
        key: "finance.dunning.wa.verify_token",
        value: dunWaVerifyToken.trim(),
      },
      { key: "finance.dunning.wa.app_secret", value: dunWaAppSecret },
    ];
    for (const row of puts) {
      const r = await putCompanySetting(row.key, row.value);
      if (!r.ok) {
        setEnvoisBusy(false);
        setEnvoisError(`${row.key}: ${r.message}`);
        return;
      }
    }
    setEnvoisBusy(false);
    setEnvoisMsg("Envois enregistrés.");
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1600);
    void loadEnvois();
  }

  async function onMailTest() {
    if (!canCompanyWrite || mailTestBusy || envoisBusy) return;
    setMailTestBusy(true);
    setEnvoisMsg(null);
    setEnvoisError(null);
    const res = await postMailTest();
    setMailTestBusy(false);
    if (!res.ok) {
      setEnvoisError(res.message);
      return;
    }
    setEnvoisMsg(
      `Test envoyé à ${res.to}${res.from ? ` (from ${res.from})` : ""}.`,
    );
  }

  function applyDensity(next: Density) {
    setDensity(next);
    void putUserSetting("ui.density", next);
  }

  function applyTheme(next: "dark" | "light") {
    setTheme(next);
    void putUserSetting("ui.theme", next);
  }

  function applyLocale(next: ShellLocale) {
    setLocale(next);
    void putUserSetting("ui.locale", next === "fr" ? "fr-TN" : "it-IT");
  }

  async function onSaveGlMapping() {
    if (!canCompanyWrite || glBusy) return;
    setGlBusy(true);
    setGlMsg(null);
    setGlError(null);
    const pairs: [string, string][] = [
      [GL_MAPPING_KEYS.ar, glDraft.ar],
      [GL_MAPPING_KEYS.bank, glDraft.bank],
      [GL_MAPPING_KEYS.revenue, glDraft.revenue],
      [GL_MAPPING_KEYS.vat, glDraft.vat],
      [GL_MAPPING_KEYS.fodec, glDraft.fodec],
      [GL_MAPPING_KEYS.timbre, glDraft.timbre],
      [GL_MAPPING_KEYS.ap, glDraft.ap],
      [GL_MAPPING_KEYS.expense, glDraft.expense],
      [GL_MAPPING_KEYS.bankFee, glDraft.bankFee],
      [GL_MAPPING_KEYS.ras, glDraft.ras],
      [GL_MAPPING_KEYS.vatInput, glDraft.vatInput],
      [GL_MAPPING_KEYS.salesJournal, glDraft.salesJournal],
      [GL_MAPPING_KEYS.bankJournal, glDraft.bankJournal],
      [GL_MAPPING_KEYS.purchasesJournal, glDraft.purchasesJournal],
    ];
    for (const [key, value] of pairs) {
      const r = await putCompanySetting(key, value.trim());
      if (!r.ok) {
        setGlError(`${key}: ${r.message}`);
        setGlBusy(false);
        return;
      }
    }
    setGlBusy(false);
    setGlMsg("Mapping enregistré.");
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1600);
  }

  function patchDraft(key: string, patch: Partial<ExpertDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? emptyDraft()), ...patch },
    }));
  }

  async function onSubmitSlot(row: ExpertiseSlot) {
    const draft = drafts[row.key] ?? emptyDraft();
    setBusyKey(row.key);
    setFormErrors((e) => {
      const next = { ...e };
      delete next[row.key];
      return next;
    });

    if (!draft.valueLabel.trim() || !draft.lawRef.trim()) {
      setBusyKey(null);
      setFormErrors((e) => ({
        ...e,
        [row.key]:
          "Libellé et référence légale obligatoires — laisser vide tant que l’expert n’a pas validé.",
      }));
      return;
    }
    if (!draft.expertValidatedAt) {
      setBusyKey(null);
      setFormErrors((e) => ({
        ...e,
        [row.key]: "Date de validation expert obligatoire.",
      }));
      return;
    }

    const rate = draft.rateBps.trim() ? Number(draft.rateBps) : undefined;
    const amount = draft.amountMilli.trim()
      ? Number(draft.amountMilli)
      : undefined;
    if (draft.rateBps.trim() && !Number.isFinite(rate)) {
      setBusyKey(null);
      setFormErrors((e) => ({
        ...e,
        [row.key]: "rateBps invalide (entier, ex. 100 = 1 %).",
      }));
      return;
    }
    if (draft.amountMilli.trim() && !Number.isFinite(amount)) {
      setBusyKey(null);
      setFormErrors((e) => ({
        ...e,
        [row.key]: "amountMilli invalide.",
      }));
      return;
    }

    const res = await upsertExpertise(row.key, {
      valueLabel: draft.valueLabel.trim(),
      lawRef: draft.lawRef.trim(),
      expertValidatedAt: new Date(draft.expertValidatedAt).toISOString(),
      rateBps: rate,
      amountMilli: amount,
      notes: draft.notes.trim() || undefined,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFormErrors((e) => ({ ...e, [row.key]: res.message }));
      return;
    }
    await loadExpertise();
  }

  async function onSaveIrppBrackets() {
    setIrppBracketBusy(true);
    setIrppBracketError(null);
    const parsed: Array<{
      upToMilli: number | null;
      rateBps: number;
      lawRef?: string | null;
    }> = [];
    for (let i = 0; i < irppBracketDrafts.length; i++) {
      const row = irppBracketDrafts[i]!;
      const rateBps = Number(row.rateBps);
      if (!Number.isInteger(rateBps) || rateBps < 0) {
        setIrppBracketBusy(false);
        setIrppBracketError(`rateBps invalide (bande ${i + 1}).`);
        return;
      }
      const isLast = i === irppBracketDrafts.length - 1;
      const rawUp = row.upToMilli.trim();
      if (isLast) {
        if (rawUp) {
          setIrppBracketBusy(false);
          setIrppBracketError(
            "La dernière bande doit être ouverte (upToMilli vide).",
          );
          return;
        }
        parsed.push({
          upToMilli: null,
          rateBps,
          lawRef: row.lawRef.trim() || null,
        });
      } else {
        const upToMilli = Number(rawUp);
        if (!Number.isInteger(upToMilli) || upToMilli <= 0) {
          setIrppBracketBusy(false);
          setIrppBracketError(
            `upToMilli annuel (millimes) invalide (bande ${i + 1}).`,
          );
          return;
        }
        parsed.push({
          upToMilli,
          rateBps,
          lawRef: row.lawRef.trim() || null,
        });
      }
    }
    const res = await replaceIrppBrackets(parsed);
    setIrppBracketBusy(false);
    if (!res.ok) {
      setIrppBracketError(res.message);
      return;
    }
    setIrppBracketDrafts(
      res.data.items.map((b) => ({
        upToMilli: b.upToMilli == null ? "" : String(b.upToMilli),
        rateBps: String(b.rateBps),
        lawRef: b.lawRef ?? "",
      })),
    );
  }

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        title="Préférences"
        description={
          canCompanyWrite
            ? "Rail compartiments (D203) — poste, société, modes ops (GHOST), expertise, envois, finance, compta, ventes, sauvegarde, rôles. Une préférence n’outrepasse jamais une permission."
            : "Rail compartiments (D203) — réglages de votre poste. Les compartiments société sont réservés à l’administrateur."
        }
        status={
          compartment === "envois" && canCompanyWrite && mailStatus ? (
            <ABadge
              tone={mailStatus.configured ? "success" : "neutral"}
              title={
                mailStatus.configured
                  ? [
                      mailStatus.host,
                      mailStatus.port != null ? `:${mailStatus.port}` : "",
                      mailStatus.from ? ` · ${mailStatus.from}` : "",
                      mailStatus.autoSend ? " · auto-send" : " · auto-send off",
                      ` · TTL ${mailStatus.ttlDays}j`,
                    ].join("")
                  : `SMTP off · mailto · TTL ${mailStatus.ttlDays}j`
              }
            >
              {mailStatus.configured
                ? `${mailStatus.from ? `SMTP · ${mailStatus.from}` : `SMTP · ${mailStatus.host}`}${
                    mailStatus.autoSend ? "" : " · manuel"
                  }`
                : "SMTP off · mailto"}
            </ABadge>
          ) : null
        }
        primary={
          compartment === "envois" && canCompanyWrite ? (
            <AButton
              type="button"
              size="sm"
              disabled={envoisBusy || mailTestBusy}
              onClick={() => void onSaveEnvois()}
            >
              {envoisBusy
                ? "…"
                : savedFlash
                  ? "Enregistré"
                  : LAYOUT_ACTIONS.save}
            </AButton>
          ) : null
        }
        more={
          compartment === "envois" && canCompanyWrite ? (
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              disabled={
                envoisBusy || mailTestBusy || mailStatus?.configured === false
              }
              title={
                mailStatus?.configured === false
                  ? "SMTP non configuré — renseignez l’hôte, Enregistrer, puis retestez"
                  : undefined
              }
              onClick={() => void onMailTest()}
            >
              {mailTestBusy ? "…" : "Tester l’envoi"}
            </AButton>
          ) : null
        }
      />
      <APageBody>
        {companyDeniedHint ? (
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Compartiments société réservés à l’administrateur.
          </p>
        ) : null}

        <div className="flex gap-6">
          <nav
            className="w-48 shrink-0 space-y-1"
            aria-label="Compartiments préférences"
          >
            {visibleCompartments.map((c) => {
              const active = compartment === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectCompartment(c.id)}
                  className={`w-full rounded-md px-3 py-2 text-left transition-colors ${
                    active
                      ? "bg-a-accent-muted text-a-fg"
                      : "text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg"
                  }`}
                >
                  <span className="block text-[length:var(--a-text-sm)] font-medium text-a-accent">
                    {c.label}
                  </span>
                  <span className="mt-0.5 block text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    {c.subtitle}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="min-w-0 flex-1">
            {compartment === "poste" ? (
              <SettingsPosteCompartment
                theme={theme}
                locale={locale}
                density={density}
                surfaceMode={surfaceMode}
                sidebarAutoCollapseSec={sidebarAutoCollapseSec}
                setSidebarAutoCollapseSec={setSidebarAutoCollapseSec}
                setSurfaceMode={setSurfaceMode}
                onThemeChange={applyTheme}
                onLocaleChange={applyLocale}
                onDensityChange={applyDensity}
                onOpenUpdates={() => selectCompartment("updates")}
              />
            ) : null}

            {compartment === "societe" ? (
              <PrefsSocieteEmitterPanel canWrite={canCompanyWrite} />
            ) : null}

            {compartment === "modes" && canSeeModesCompartment ? (
              <PrefsModesOpsPanel
                unlockDraft={unlockDraft}
                setUnlockDraft={setUnlockDraft}
                unlockBusy={unlockBusy}
                unlockMsg={unlockMsg}
                unlockError={unlockError}
                onSaveUnlockCode={() => void onSaveUnlockCode()}
              />
            ) : null}

            {compartment === "backup" && canCompanyWrite ? (
              <PrefsBackupPanel />
            ) : null}

            {compartment === "registration" && canCompanyWrite ? (
              <SettingsRegistrationCompartment />
            ) : null}

            {compartment === "updates" ? (
              <UpdatesPanel
                onOpenBackup={
                  canCompanyWrite ? () => selectCompartment("backup") : undefined
                }
              />
            ) : null}

            {compartment === "finance" && canCompanyWrite ? (
              <SettingsFinanceCompartment
                canCompanyWrite={canCompanyWrite}
                creditEnforce={creditEnforce}
                onCreditEnforceChange={(on) => {
                  setCreditEnforce(on);
                  void putCompanySetting("finance.credit.enforce", on);
                }}
              />
            ) : null}

            {compartment === "comptabilite" && canCompanyWrite ? (
              <SettingsComptabiliteCompartment
                glDraft={glDraft}
                setGlDraft={setGlDraft}
                glBusy={glBusy}
                glMsg={glMsg}
                glError={glError}
                savedFlash={savedFlash}
                onSaveGlMapping={onSaveGlMapping}
                loadGlMapping={loadGlMapping}
              />
            ) : null}

            {compartment === "ventes" && canCompanyWrite ? (
              <SettingsVentesCompartment
                salesReserve={salesReserve}
                setSalesReserve={setSalesReserve}
                salesAutoConfirm={salesAutoConfirm}
                setSalesAutoConfirm={setSalesAutoConfirm}
                salesRequireDate={salesRequireDate}
                setSalesRequireDate={setSalesRequireDate}
                salesAllowManualPrice={salesAllowManualPrice}
                setSalesAllowManualPrice={setSalesAllowManualPrice}
                salesDefaultCurrency={salesDefaultCurrency}
                setSalesDefaultCurrency={setSalesDefaultCurrency}
                invLotHour={invLotHour}
                setInvLotHour={setInvLotHour}
                invLotTz={invLotTz}
                setInvLotTz={setInvLotTz}
                ventesBusy={ventesBusy}
                ventesMsg={ventesMsg}
                ventesError={ventesError}
                savedFlash={savedFlash}
                onSaveVentes={onSaveVentes}
              />
            ) : null}

            {compartment === "livraison" && canCompanyWrite ? (
              <section className={`${softPanel} max-w-xl`}>
                <PrefsDeliveryCratesPanel canCompanyWrite={canCompanyWrite} />
              </section>
            ) : null}

            {compartment === "roles" && canCompanyWrite ? (
              <SettingsRolesCompartment
                roleCaps={roleCaps}
                roleCapsError={roleCapsError}
                selectedRole={selectedRole}
                setSelectedRole={setSelectedRole}
                roleGrants={roleGrants}
                roleGrantKeys={roleGrantKeys}
                roleGrantsLoading={roleGrantsLoading}
                roleGrantsBusy={roleGrantsBusy}
                roleGrantsMsg={roleGrantsMsg}
                roleGrantsError={roleGrantsError}
                toggleRoleGrant={toggleRoleGrant}
                onSaveRoleGrants={onSaveRoleGrants}
              />
            ) : null}

            {compartment === "portails" && canCompanyWrite ? (
              <PrefsPortalsPanel canCompanyWrite={canCompanyWrite} />
            ) : null}

            {compartment === "expertise" && canCompanyWrite ? (
              <SettingsExpertiseCompartment
                expertise={expertise}
                drafts={drafts}
                formErrors={formErrors}
                busyKey={busyKey}
                irppBracketDrafts={irppBracketDrafts}
                setIrppBracketDrafts={setIrppBracketDrafts}
                irppBracketBusy={irppBracketBusy}
                irppBracketError={irppBracketError}
                patchDraft={patchDraft}
                onSubmitSlot={onSubmitSlot}
                onSaveIrppBrackets={onSaveIrppBrackets}
                loadExpertise={loadExpertise}
              />
            ) : null}

            {compartment === "envois" && canCompanyWrite ? (
              <section className="max-w-2xl space-y-5">
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Tous les paramètres d’envoi société (salubrité, invitations,
                  SMTP). Rien en dur côté produit — les défauts catalogue
                  s’appliquent tant que les champs ne sont pas surchargés.
                  Placeholders invite :{" "}
                  <span className="a-mono text-a-fg">
                    {"{{displayName}} {{inviteUrl}} {{ttlDays}} {{email}}"}
                  </span>
                  .
                </p>
                {envoisError ? (
                  <AErrorState
                    message={envoisError}
                    retryable
                    onRetry={() => void loadEnvois()}
                  />
                ) : null}

                <SettingsEnvoisSalubritePanel
                  outlookFrom={outlookFrom}
                  setOutlookFrom={setOutlookFrom}
                  waPrefix={waPrefix}
                  setWaPrefix={setWaPrefix}
                />

                <SettingsEnvoisInvitationsPanel
                  inviteTtl={inviteTtl}
                  setInviteTtl={setInviteTtl}
                  inviteMinPwd={inviteMinPwd}
                  setInviteMinPwd={setInviteMinPwd}
                  inviteAutoSend={inviteAutoSend}
                  setInviteAutoSend={setInviteAutoSend}
                  inviteSubject={inviteSubject}
                  setInviteSubject={setInviteSubject}
                  inviteBodyText={inviteBodyText}
                  setInviteBodyText={setInviteBodyText}
                  inviteBodyHtml={inviteBodyHtml}
                  setInviteBodyHtml={setInviteBodyHtml}
                  inviteWebOrigin={inviteWebOrigin}
                  setInviteWebOrigin={setInviteWebOrigin}
                />

                <SettingsEnvoisSmtpPanel
                  smtpHost={smtpHost}
                  setSmtpHost={setSmtpHost}
                  smtpPort={smtpPort}
                  setSmtpPort={setSmtpPort}
                  smtpSecure={smtpSecure}
                  setSmtpSecure={setSmtpSecure}
                  smtpUser={smtpUser}
                  setSmtpUser={setSmtpUser}
                  smtpPass={smtpPass}
                  setSmtpPass={setSmtpPass}
                  smtpPassSet={smtpPassSet}
                  smtpFrom={smtpFrom}
                  setSmtpFrom={setSmtpFrom}
                />

                <div className="space-y-4 a-underlay rounded-md p-4">
                  <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
                    Relances finance (SMTP dédié + WA Cloud)
                  </h2>
                  <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    Séparé du SMTP invitations. Vide jusqu’à saisie humaine —
                    secrets write-only. Thunder n’envoie pas automatiquement.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-smtp-host"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        SMTP relances — hôte
                      </label>
                      <AInput
                        id="dun-smtp-host"
                        value={dunSmtpHost}
                        onChange={(e) => setDunSmtpHost(e.target.value)}
                        className="a-mono"
                        placeholder="smtp.relances.tn"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-smtp-port"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        Port
                      </label>
                      <AInput
                        id="dun-smtp-port"
                        type="number"
                        value={dunSmtpPort}
                        onChange={(e) => setDunSmtpPort(e.target.value)}
                        className="a-mono"
                      />
                    </div>
                    <PrefsToggleRow
                      title="Secure (port 465)"
                      description="TLS implicite pour le SMTP de relances finance."
                      checked={dunSmtpSecure}
                      onCheckedChange={setDunSmtpSecure}
                    />
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-smtp-user"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        Utilisateur
                      </label>
                      <AInput
                        id="dun-smtp-user"
                        value={dunSmtpUser}
                        onChange={(e) => setDunSmtpUser(e.target.value)}
                        className="a-mono"
                        autoComplete="off"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-smtp-pass"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        Mot de passe
                      </label>
                      <AInput
                        id="dun-smtp-pass"
                        type="password"
                        value={dunSmtpPass}
                        onChange={(e) => setDunSmtpPass(e.target.value)}
                        autoComplete="new-password"
                        placeholder={
                          dunSmtpPassSet
                            ? "•••• enregistré — laisser vide pour conserver"
                            : "saisir le mot de passe"
                        }
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor="dun-smtp-from"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        From
                      </label>
                      <AInput
                        id="dun-smtp-from"
                        value={dunSmtpFrom}
                        onChange={(e) => setDunSmtpFrom(e.target.value)}
                        placeholder="Relances &lt;relances@entreprise.tn&gt;"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-wa-phone"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        WA Cloud — phone number id
                      </label>
                      <AInput
                        id="dun-wa-phone"
                        value={dunWaPhoneId}
                        onChange={(e) => setDunWaPhoneId(e.target.value)}
                        className="a-mono"
                        autoComplete="off"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-wa-version"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        API version
                      </label>
                      <AInput
                        id="dun-wa-version"
                        value={dunWaApiVersion}
                        onChange={(e) => setDunWaApiVersion(e.target.value)}
                        className="a-mono"
                        placeholder="v21.0"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor="dun-wa-token"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        Access token
                      </label>
                      <AInput
                        id="dun-wa-token"
                        type="password"
                        value={dunWaToken}
                        onChange={(e) => setDunWaToken(e.target.value)}
                        autoComplete="new-password"
                        placeholder={
                          dunWaTokenSet
                            ? "•••• enregistré — laisser vide pour conserver"
                            : "saisir le token Cloud API"
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-wa-tpl-name"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        Template Meta (nom)
                      </label>
                      <AInput
                        id="dun-wa-tpl-name"
                        value={dunWaTemplateName}
                        onChange={(e) => setDunWaTemplateName(e.target.value)}
                        className="a-mono"
                        placeholder="nom approuvé Meta — vide jusqu’à saisie"
                        autoComplete="off"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-wa-tpl-lang"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        Langue template
                      </label>
                      <AInput
                        id="dun-wa-tpl-lang"
                        value={dunWaTemplateLanguage}
                        onChange={(e) =>
                          setDunWaTemplateLanguage(e.target.value)
                        }
                        className="a-mono"
                        placeholder="fr"
                        autoComplete="off"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor="dun-wa-tpl-params"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        Variables body {"{{n}}"} (ordre)
                      </label>
                      <AInput
                        id="dun-wa-tpl-params"
                        value={dunWaTemplateBodyParams}
                        onChange={(e) =>
                          setDunWaTemplateBodyParams(e.target.value)
                        }
                        className="a-mono"
                        placeholder="customer_name, open_item_number, amount_open, currency"
                        autoComplete="off"
                      />
                      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Clés : customer_name · open_item_number · amount_open ·
                        currency · due_date · days_past_due · subject · body —
                        vides jusqu’à saisie humaine ; envoi template Meta
                        uniquement (pas texte libre).
                      </p>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Webhook Meta :{" "}
                        <span className="a-mono">
                          /api/v1/webhooks/whatsapp/&#123;companyId&#125;
                        </span>{" "}
                        — GET verify_token · POST HMAC app_secret. Vide jusqu’à
                        saisie. Thunder n’ingère pas.
                      </p>
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-wa-verify"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        Webhook verify token
                      </label>
                      <AInput
                        id="dun-wa-verify"
                        value={dunWaVerifyToken}
                        onChange={(e) => setDunWaVerifyToken(e.target.value)}
                        className="a-mono"
                        placeholder="jeton handshake Meta — vide jusqu’à saisie"
                        autoComplete="off"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="dun-wa-app-secret"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted"
                      >
                        App secret (HMAC)
                      </label>
                      <AInput
                        id="dun-wa-app-secret"
                        type="password"
                        value={dunWaAppSecret}
                        onChange={(e) => setDunWaAppSecret(e.target.value)}
                        autoComplete="new-password"
                        placeholder={
                          dunWaAppSecretSet
                            ? "•••• enregistré — laisser vide pour conserver"
                            : "saisir l’app secret Meta"
                        }
                      />
                    </div>
                  </div>
                </div>

                {envoisMsg ? (
                  <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                    {envoisMsg}
                  </p>
                ) : null}
              </section>
            ) : null}
          </div>
        </div>
      </APageBody>
    </div>
  );
}

