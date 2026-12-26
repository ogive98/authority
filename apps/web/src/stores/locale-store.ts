"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_LOCALE,
  normalizeLocale,
  writeLocaleCookie,
  type ShellLocale,
} from "@/lib/i18n/locale";

export type { ShellLocale };

type LocaleState = {
  locale: ShellLocale;
  setLocale: (locale: ShellLocale) => void;
  toggleLocale: () => void;
  applyLocaleToDom: (locale: ShellLocale) => void;
};

function writeLangAttr(locale: ShellLocale) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("lang", locale);
  writeLocaleCookie(locale);
}

export const useLocaleStore = create<LocaleState>()(
  persist(
    (set, get) => ({
      locale: DEFAULT_LOCALE,
      setLocale: (locale) => {
        writeLangAttr(locale);
        set({ locale });
      },
      toggleLocale: () => {
        const next = get().locale === "fr" ? "it" : "fr";
        writeLangAttr(next);
        set({ locale: next });
      },
      applyLocaleToDom: writeLangAttr,
    }),
    {
      name: "authority-locale",
      // Rehydrated after hydration (LocaleHydrator) — keeps SSR text and the
      // first client render identical, so a stored locale can't break hydration.
      skipHydration: true,
      merge: (persisted, current) => {
        const state = persisted as Partial<LocaleState> | undefined;
        return {
          ...current,
          ...state,
          locale: normalizeLocale(state?.locale),
        };
      },
      onRehydrateStorage: () => (state) => {
        // Also writes the cookie on a first visit so the API knows the locale.
        writeLangAttr(state?.locale ?? DEFAULT_LOCALE);
      },
    },
  ),
);

/**
 * Hydration-safe locale for anything that renders text (Lot 9, UI-D-035).
 * Returns the default locale for the server HTML and the whole hydration
 * pass, then switches to the store locale after mount — late client-rendered
 * Suspense boundaries (useSearchParams, dynamic chunks) therefore always
 * match the FR server markup before flipping to IT.
 */
export function useHydratedLocale(): ShellLocale {
  const locale = useLocaleStore((s) => s.locale);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted ? locale : DEFAULT_LOCALE;
}

/** Shell chrome strings — FR / IT (D162). Module labels stay registry-driven. */
const SHELL_I18N = {
  fr: {
    searchPlaceholder: "Rechercher une commande, un module, une information…",
    searchAria: "Rechercher (⌘K)",
    notifications: "Notifications",
    messages: "Messages",
    notificationsUnread: (n: number) =>
      `Notifications — ${n} non lu${n > 1 ? "s" : ""}`,
    authorityXOpen: "AUTHORITY X — commande flottante",
    authorityXOffline:
      "AUTHORITY X est momentanément indisponible — vérifiez que l’application AUTHORITY est ouverte, puis réessayez.",
    authorityXRetry: "Réessayer",
    theme: "Thème",
    themeToLight: "Passer en mode clair",
    themeToDark: "Passer en mode sombre",
    themeLight: "Mode clair",
    themeDark: "Mode sombre",
    editorGraphic: "Éditeur graphique",
    closeMenu: "Fermer le menu",
    mobileNav: "Navigation mobile",
    navHome: "Accueil",
    navSettings: "Réglages",
    profile: "Profil",
    profileMenu: "Menu profil",
    account: "Mon compte",
    prefsThemeSurface: "Préférences · thème / surface",
    loggingOut: "Déconnexion…",
    notePlaceholder: "Mémo rapide…",
    calcError: "Erreur",
    dockOpen: "Ouvrir Smart Actions",
    langToggle: "Langue — basculer français / italiano (icône globe)",
    patchEnter: "Activer PATCH MODE",
    ghostEnter: "Activer GHOST MODE",
    modeLockedHint:
      "Mode actif — tapez le code de sortie sur la calculatrice (outils)",
    smartActions: "Smart Actions",
    primary: "Principal",
    shortcuts: "Raccourcis",
    system: "État du système",
    resources: "Ressources",
    surface: "Surface",
    density: "Densité",
    commandCenter: "Command Center",
    preferences: "Préférences",
    expandDock: "Développer le dock",
    collapseDock: "Réduire le dock",
    dockTabActions: "Actions",
    dockTabWidgets: "Widgets",
    dockTabs: "Panneaux du rail droit",
    expandNav: "Étendre la navigation",
    collapseNav: "Réduire la navigation",
    help: "Aide",
    logout: "Déconnexion",
    modules: "Modules",
    systemSection: "Système",
    online: "En ligne",
    snapshotUnavailable: "Snapshot indisponible",
    loading: "Chargement…",
    kpiEmpty: "Données dès API",
    kpiArOpen: "Créances ouvertes",
    kpiOrders: "Commandes actives",
    kpiStock: "Stock disponible",
    kpiOverdue: "Créances échues",
    kpiModuleOff: "Module inactif",
    kpiForbidden: "Permission refusée",
    kpiUnavailable: "Indisponible",
    commandPalettePlaceholder: "Que cherchez-vous ?",
    allClear: "Tout fonctionne",
    missionControl: "Mission Control",
    operationalOverview: "Vue opérationnelle · Aujourd’hui",
    controlCenter: "Mon compte",
    aiDisabled: "DISABLED",
    unlockSuccess: "Modes ops désactivés",
    unlockCodeLabel: "Code sortie modes (calculatrice)",
    unlockCodeHint:
      "PATCH / GHOST se quittent en saisissant ce code sur la calculatrice du toolbox. Réservé aux administrateurs.",
    greetMorning: "Bonjour",
    greetAfternoon: "Bon après-midi",
    greetEvening: "Bonsoir",
    accountFallback: "Compte",
    operatorFallback: "Opérateur",
    tipPrefix: "Astuce",
    featuresPrefix: "Features",
    tasksClear: "Tout est traité",
    tasksClearHint:
      "Aucune tâche en file pour ce poste. Les workflows métier arriveront via le registry actions.",
    activityEmpty: "Aucune activité récente.",
    activityUpToDate: "À jour",
    aiAssistant: "Assistant IA",
    aiDisabledHint: "optionnel, jamais une dépendance runtime.",
    snapshotNone: "Snapshot indisponible. Aucune métrique inventée.",
    wifiScanning: "Recherche réseau…",
    wifiOnline: "Réseau",
    wifiOffline: "Hors réseau",
    syncIdle: "Sync",
    syncActive: "Sync en cours",
    thunderCore: "Thunder Core",
    thunderCoreOpen: "Thunder Core — Command Center",
    thunderCoreHint: "Ouvre le tableau de bord monitoring complet.",
    toolboxOpen: "Boîte à outils",
    toolboxClose: "Fermer la boîte à outils",
    toolboxExpand: "Outils — étendre",
    toolCalc: "Calculatrice",
    toolCalendar: "Calendrier",
    toolAgenda: "Agenda",
    toolTranslate: "Traducteur",
    toolNotes: "Notes",
    close: "Fermer",
    kpiOrdersDraft: "Brouillons",
    kpiOrdersConfirmed: "Confirmées",
    kpiStockBalances: "Lignes stock",
    kpiStockLots: "Lots ouverts",
    kpiShipmentsActive: "Livraisons actives",
    kpiShipmentsReady: "Prêtes",
    kpiShipmentsOut: "En route / assignées",
    kpiModuleFeatures: "Module",
    kpiEmptyModule: "Pas d’indicateurs numériques pour ce module",
    kpiBackupTotal: "Sauvegardes",
    kpiBackupRestorable: "Restaurables",
    kpiBackupOpenRestores: "Restores ouverts",
    kpiBackupFailed: "Échouées",
    widgetShellStatus: "État plateforme",
    widgetTasks: "Tâches",
    widgetShortcuts: "Raccourcis module",
    widgetActivity: "Activité",
    widgetAi: "Assistant IA",
    widgetTreasury: "Trésorerie bancaire",
    widgetBackup: "Sauvegarde",
    backupLastLabel: "Dernière ·",
    backupOpenRestores: "Restores ouverts",
    backupAutoSchedule: "Auto Tunis",
    backupOpenModule: "Ouvrir Sauvegardes",
    treasuryAccounts: "Comptes",
    treasuryUnmatched: "Non rapprochées",
    treasuryMatched: "Rapprochées",
    treasuryIgnored: "Ignorées",
    treasuryGlBalance: "Solde GL banque",
    treasuryGlHidden: "Solde GL masqué",
    treasuryOpenBanking: "Ouvrir Banque",
  },
  it: {
    searchPlaceholder: "Cerca un ordine, un modulo, un’informazione…",
    searchAria: "Cerca (⌘K)",
    notifications: "Notifiche",
    messages: "Messaggi",
    notificationsUnread: (n: number) =>
      `Notifiche — ${n} non lett${n > 1 ? "e" : "a"}`,
    authorityXOpen: "AUTHORITY X — comando fluttuante",
    authorityXOffline:
      "AUTHORITY X è momentaneamente non disponibile — verificare che l’applicazione AUTHORITY sia aperta, poi riprovare.",
    authorityXRetry: "Riprova",
    theme: "Tema",
    themeToLight: "Passa alla modalità chiara",
    themeToDark: "Passa alla modalità scura",
    themeLight: "Modalità chiara",
    themeDark: "Modalità scura",
    editorGraphic: "Editor grafico",
    closeMenu: "Chiudi il menu",
    mobileNav: "Navigazione mobile",
    navHome: "Home",
    navSettings: "Impostazioni",
    profile: "Profilo",
    profileMenu: "Menu profilo",
    account: "Il mio account",
    prefsThemeSurface: "Preferenze · tema / superficie",
    loggingOut: "Uscita…",
    notePlaceholder: "Nota rapida…",
    calcError: "Errore",
    dockOpen: "Apri Smart Actions",
    langToggle: "Lingua — cambia francese / italiano (icona globo)",
    patchEnter: "Attiva PATCH MODE",
    ghostEnter: "Attiva GHOST MODE",
    modeLockedHint:
      "Modalità attiva — digita il codice di uscita sulla calcolatrice (toolbox)",
    smartActions: "Smart Actions",
    primary: "Principale",
    shortcuts: "Scorciatoie",
    system: "Stato del sistema",
    resources: "Risorse",
    surface: "Superficie",
    density: "Densità",
    commandCenter: "Command Center",
    preferences: "Preferenze",
    expandDock: "Espandi il dock",
    collapseDock: "Comprimi il dock",
    dockTabActions: "Azioni",
    dockTabWidgets: "Widget",
    dockTabs: "Pannelli del rail destro",
    expandNav: "Espandi navigazione",
    collapseNav: "Comprimi navigazione",
    help: "Aiuto",
    logout: "Esci",
    modules: "Moduli",
    systemSection: "Sistema",
    online: "Online",
    snapshotUnavailable: "Snapshot non disponibile",
    loading: "Caricamento…",
    kpiEmpty: "Dati dall’API",
    kpiArOpen: "Crediti aperti",
    kpiOrders: "Ordini attivi",
    kpiStock: "Scorte disponibili",
    kpiOverdue: "Crediti scaduti",
    kpiModuleOff: "Modulo inattivo",
    kpiForbidden: "Permesso negato",
    kpiUnavailable: "Non disponibile",
    commandPalettePlaceholder: "Cosa stai cercando?",
    allClear: "Tutto operativo",
    missionControl: "Mission Control",
    operationalOverview: "Panoramica operativa · Oggi",
    controlCenter: "Mon compte",
    aiDisabled: "DISABLED",
    unlockSuccess: "Modalità ops disattivate",
    unlockCodeLabel: "Codice uscita modalità (calcolatrice)",
    unlockCodeHint:
      "PATCH / GHOST si escono digitando questo codice sulla calcolatrice del toolbox. Solo amministratori.",
    greetMorning: "Buongiorno",
    greetAfternoon: "Buon pomeriggio",
    greetEvening: "Buonasera",
    accountFallback: "Account",
    operatorFallback: "Operatore",
    tipPrefix: "Suggerimento",
    featuresPrefix: "Funzioni",
    tasksClear: "Tutto elaborato",
    tasksClearHint:
      "Nessuna attività in coda per questa postazione. I workflow arriveranno via registry actions.",
    activityEmpty: "Nessuna attività recente.",
    activityUpToDate: "Aggiornato",
    aiAssistant: "Assistente IA",
    aiDisabledHint: "opzionale, mai una dipendenza runtime.",
    snapshotNone: "Snapshot non disponibile. Nessuna metrica inventata.",
    wifiScanning: "Ricerca rete…",
    wifiOnline: "Rete",
    wifiOffline: "Fuori rete",
    syncIdle: "Sync",
    syncActive: "Sync in corso",
    thunderCore: "Thunder Core",
    thunderCoreOpen: "Thunder Core — Command Center",
    thunderCoreHint: "Apre la dashboard di monitoring completa.",
    toolboxOpen: "Cassetta degli attrezzi",
    toolboxClose: "Chiudi cassetta degli attrezzi",
    toolboxExpand: "Strumenti — espandi",
    toolCalc: "Calcolatrice",
    toolCalendar: "Calendario",
    toolAgenda: "Agenda",
    toolTranslate: "Traduttore",
    toolNotes: "Note",
    close: "Chiudi",
    kpiOrdersDraft: "Bozze",
    kpiOrdersConfirmed: "Confermati",
    kpiStockBalances: "Righe scorte",
    kpiStockLots: "Lotti aperti",
    kpiShipmentsActive: "Consegne attive",
    kpiShipmentsReady: "Pronti",
    kpiShipmentsOut: "In corso / assegnati",
    kpiModuleFeatures: "Modulo",
    kpiEmptyModule: "Nessun indicatore numerico per questo modulo",
    kpiBackupTotal: "Backup",
    kpiBackupRestorable: "Ripristinabili",
    kpiBackupOpenRestores: "Restore aperti",
    kpiBackupFailed: "Falliti",
    widgetShellStatus: "Stato piattaforma",
    widgetTasks: "Attività",
    widgetShortcuts: "Scorciatoie modulo",
    widgetActivity: "Attività recente",
    widgetAi: "Assistente IA",
    widgetTreasury: "Tesoreria bancaria",
    widgetBackup: "Backup",
    backupLastLabel: "Ultimo ·",
    backupOpenRestores: "Restore aperti",
    backupAutoSchedule: "Auto Tunis",
    backupOpenModule: "Apri Backup",
    treasuryAccounts: "Conti",
    treasuryUnmatched: "Non riconciliate",
    treasuryMatched: "Riconciliate",
    treasuryIgnored: "Ignorate",
    treasuryGlBalance: "Saldo GL banca",
    treasuryGlHidden: "Saldo GL nascosto",
    treasuryOpenBanking: "Apri Banca",
  },
} as const;

export type ShellMessageKey = Exclude<
  keyof (typeof SHELL_I18N)["fr"],
  "notificationsUnread"
>;

export function useShellT() {
  const locale = useHydratedLocale();
  const dict = SHELL_I18N[locale];
  return {
    locale,
    t: (key: ShellMessageKey) => dict[key] as string,
    unread: (n: number) => dict.notificationsUnread(n),
  };
}
