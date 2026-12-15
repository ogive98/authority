/** Notification prefs — poste (D249). Mute per source + audio. */

export const NOTIF_SOURCE_KEYS = [
  "CREDIT_BREACH",
  "PROMISE_OVERDUE",
  "PORTAL_PAYMENT_DECL",
  "DUNNING_READY",
  "RAS_PENDING",
  "TEJ_PENDING",
  "ATM_REVIEW",
  "WA_INBOX",
  "PROD_NEED",
  "AR_DUE",
  "AP_DUE",
  "INSTRUMENT_DUE",
  "MAINT_DUE",
] as const;

export type NotifSourceKey = (typeof NOTIF_SOURCE_KEYS)[number];

export type NotifSoundVariant = "soft" | "pulse" | "chime";

export type NotifMutedMap = Record<NotifSourceKey, boolean>;

export const NOTIF_SOURCE_META: Record<
  NotifSourceKey,
  {
    fr: string;
    it: string;
    shortFr: string;
    shortIt: string;
    hintFr: string;
    hintIt: string;
  }
> = {
  CREDIT_BREACH: {
    fr: "Dépassement crédit",
    it: "Sconfinamento credito",
    shortFr: "Crédit",
    shortIt: "Credito",
    hintFr: "Pression crédit ≥ limite (P0).",
    hintIt: "Pressione credito ≥ limite (P0).",
  },
  PROMISE_OVERDUE: {
    fr: "Promesses échues",
    it: "Promesse scadute",
    shortFr: "Promesses",
    shortIt: "Promesse",
    hintFr: "Promesse BROKEN ou OPEN après échéance.",
    hintIt: "Promessa BROKEN o OPEN dopo scadenza.",
  },
  PORTAL_PAYMENT_DECL: {
    fr: "Déclarations portail",
    it: "Dichiarazioni portale",
    shortFr: "Portail",
    shortIt: "Portale",
    hintFr: "Déclarations SUBMITTED à accuser.",
    hintIt: "Dichiarazioni SUBMITTED da accusare.",
  },
  DUNNING_READY: {
    fr: "Relances prêtes",
    it: "Solleciti pronti",
    shortFr: "Relances",
    shortIt: "Solleciti",
    hintFr: "Brouillons dunning DRAFT (confirm humain).",
    hintIt: "Bozze dunning DRAFT (conferma umana).",
  },
  RAS_PENDING: {
    fr: "RAS en attente",
    it: "RAS in attesa",
    shortFr: "RAS",
    shortIt: "RAS",
    hintFr: "tax.ras en attente expert.",
    hintIt: "tax.ras in attesa expert.",
  },
  TEJ_PENDING: {
    fr: "TEJ en attente",
    it: "TEJ in attesa",
    shortFr: "TEJ",
    shortIt: "TEJ",
    hintFr: "tax.tej en attente — pas de transmission.",
    hintIt: "tax.tej in attesa — nessuna trasmissione.",
  },
  ATM_REVIEW: {
    fr: "Automatisation",
    it: "Automazione",
    shortFr: "Auto",
    shortIt: "Auto",
    hintFr: "Runs ASSISTED / PENDING_APPROVAL.",
    hintIt: "Run ASSISTED / PENDING_APPROVAL.",
  },
  WA_INBOX: {
    fr: "Inbox WhatsApp",
    it: "Inbox WhatsApp",
    shortFr: "WA",
    shortIt: "WA",
    hintFr: "Messages OPEN/MATCHED → brouillon AUTHORITY (humain).",
    hintIt: "Messaggi OPEN/MATCHED → bozza AUTHORITY (umano).",
  },
  PROD_NEED: {
    fr: "Besoin production",
    it: "Fabbisogno produzione",
    shortFr: "Prod",
    shortIt: "Prod",
    hintFr: "Commande confirmée → hint OF manuel (pas d’OF auto).",
    hintIt: "Ordine confermato → hint OF manuale (niente OF auto).",
  },
  AR_DUE: {
    fr: "Échéances clients",
    it: "Scadenze clienti",
    shortFr: "Éch. clients",
    shortIt: "Scad. clienti",
    hintFr: "Créances ouvertes échues ou à 3 jours.",
    hintIt: "Crediti aperti scaduti o entro 3 giorni.",
  },
  AP_DUE: {
    fr: "Échéances fournisseurs",
    it: "Scadenze fornitori",
    shortFr: "Éch. fourn.",
    shortIt: "Scad. forn.",
    hintFr: "Factures fournisseurs POSTED échues ou à 3 jours.",
    hintIt: "Fatture fornitori POSTED scadute o entro 3 giorni.",
  },
  INSTRUMENT_DUE: {
    fr: "Échéances effets",
    it: "Scadenze effetti",
    shortFr: "Effets",
    shortIt: "Effetti",
    hintFr: "Chèques / traites reçus arrivant à échéance.",
    hintIt: "Assegni / tratte ricevute in scadenza.",
  },
  MAINT_DUE: {
    fr: "Maintenance préventive",
    it: "Manutenzione preventiva",
    shortFr: "Maintenance",
    shortIt: "Manutenz.",
    hintFr: "Prochaine maintenance préventive à 3 jours.",
    hintIt: "Prossima manutenzione preventiva entro 3 giorni.",
  },
};

export function defaultMutedMap(): NotifMutedMap {
  return {
    CREDIT_BREACH: false,
    PROMISE_OVERDUE: false,
    PORTAL_PAYMENT_DECL: false,
    DUNNING_READY: false,
    RAS_PENDING: false,
    TEJ_PENDING: false,
    ATM_REVIEW: false,
    WA_INBOX: false,
    PROD_NEED: false,
    AR_DUE: false,
    AP_DUE: false,
    INSTRUMENT_DUE: false,
    MAINT_DUE: false,
  };
}

export function isNotifSourceKey(v: string | undefined): v is NotifSourceKey {
  return !!v && (NOTIF_SOURCE_KEYS as readonly string[]).includes(v);
}

export function mergeMutedMap(
  partial?: Partial<NotifMutedMap> | null,
): NotifMutedMap {
  return { ...defaultMutedMap(), ...(partial ?? {}) };
}
