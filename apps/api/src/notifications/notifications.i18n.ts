import type { ApiLocale } from '../common/api-i18n';

type TextNotification = { title: string; body: string };

const TITLE_RULES: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^Déclaration portail (.+)$/, (m) => `Dichiarazione portale ${m[1]}`],
  [/^Promesse (.+) échue$/, (m) => `Promessa ${m[1]} scaduta`],
  [/^Relance prête (.+)$/, (m) => `Sollecito pronto ${m[1]}`],
  [/^Besoin production — (.+)$/, (m) => `Fabbisogno produzione — ${m[1]}`],
  [/^Crédit breach — (.+)$/, (m) => `Superamento credito — ${m[1]}`],
  [/^Automation à revoir — (.+)$/, (m) => `Automazione da rivedere — ${m[1]}`],
  // Lot C — due dates.
  [/^Créance (.+) en retard$/, (m) => `Credito ${m[1]} in ritardo`],
  [/^Créance (.+) à échéance$/, (m) => `Credito ${m[1]} in scadenza`],
  [
    /^Dette fournisseur (.+) en retard$/,
    (m) => `Debito fornitore ${m[1]} in ritardo`,
  ],
  [
    /^Dette fournisseur (.+) à échéance$/,
    (m) => `Debito fornitore ${m[1]} in scadenza`,
  ],
  [/^Effet (.+) en retard$/, (m) => `Effetto ${m[1]} in ritardo`],
  [/^Effet (.+) à échéance$/, (m) => `Effetto ${m[1]} in scadenza`],
  [
    /^Maintenance en retard — (.+)$/,
    (m) => `Manutenzione in ritardo — ${m[1]}`,
  ],
  [
    /^Maintenance préventive — (.+)$/,
    (m) => `Manutenzione preventiva — ${m[1]}`,
  ],
];

const TITLES: Record<string, string> = {
  'RAS Prefs en attente expert': 'RAS Prefs in attesa esperto',
  'TEJ Prefs en attente expert': 'TEJ Prefs in attesa esperto',
};

const BODIES: Record<string, string> = {
  'Commande confirmée. Créer un OF manuellement si nécessaire — pas d’OF auto (D290).':
    'Ordine confermato. Crea un OP manualmente se necessario — nessun OP automatico (D290).',
  'Slot tax.ras PENDING — aucun taux inventé. Valider en Préférences Expertise.':
    'Slot tax.ras PENDING — nessuna aliquota inventata. Convalida in Preferenze Esperto.',
  'Slot tax.tej PENDING — params locaux only, pas de transmission API.':
    'Slot tax.tej PENDING — solo parametri locali, nessuna trasmissione API.',
};

const BODY_RULES: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [
    /^(.*) — ([\d.,]+ [A-Z]{3})\. Accuser \/ rejeter \(pas d’auto FinPayment\)\.$/,
    (m) =>
      `${m[1]} — ${m[2]}. Conferma / rifiuta (nessun FinPayment automatico).`,
  ],
  [
    /^(.*) — ([\d.,]+ [A-Z]{3}) · échéance (\S+) \((.+)\)\.$/,
    (m) => `${m[1]} — ${m[2]} · scadenza ${m[3]} (${m[4]}).`,
  ],
  [
    /^(.*) — brouillon (\S+) · ([\d.,]+ [A-Z]{3})\. Confirm humain requis\.$/,
    (m) => `${m[1]} — bozza ${m[2]} · ${m[3]}. Conferma umana richiesta.`,
  ],
  [
    /^Ratio (.+)\. Revoir limite \/ AR\.$/,
    (m) => `Rapporto ${m[1]}. Rivedere limite / AR.`,
  ],
  [
    /^Statut (.+)\. ASSISTED \/ REQUIRES_APPROVAL — pas de FULL_AUTO\.$/,
    (m) => `Stato ${m[1]}. ASSISTED / REQUIRES_APPROVAL — nessun FULL_AUTO.`,
  ],
  [
    /^(.*) — créer brouillon AUTHORITY \(humain\)\.$/,
    (m) => `${m[1]} — crea bozza AUTHORITY (umano).`,
  ],
  [
    /^(.*) — ([\d.,]+ [A-Z]{3}) · échéance (\S+) · en retard\.$/,
    (m) => `${m[1]} — ${m[2]} · scadenza ${m[3]} · in ritardo.`,
  ],
  [
    /^(.*) — ([\d.,]+ [A-Z]{3}) · échéance (\S+)\.$/,
    (m) => `${m[1]} — ${m[2]} · scadenza ${m[3]}.`,
  ],
  [
    /^(.*) · prévue le (\S+) · en retard\.$/,
    (m) => `${m[1]} · prevista il ${m[2]} · in ritardo.`,
  ],
  [/^(.*) · prévue le (\S+)\.$/, (m) => `${m[1]} · prevista il ${m[2]}.`],
];

function translateTitle(title: string): string {
  if (TITLES[title]) return TITLES[title];
  for (const [pattern, render] of TITLE_RULES) {
    const match = title.match(pattern);
    if (match) return render(match);
  }
  return title;
}

function translateBody(body: string): string {
  if (BODIES[body]) return BODIES[body];
  for (const [pattern, render] of BODY_RULES) {
    const match = body.match(pattern);
    if (match) return render(match);
  }
  return body;
}

/** Stored rows stay language-neutral at write time; text is localized on read. */
export function localizeNotification<T extends TextNotification>(
  item: T,
  locale: ApiLocale,
): T {
  if (locale !== 'it') return item;
  return {
    ...item,
    title: translateTitle(item.title),
    body: translateBody(item.body),
  };
}

export function localizeNotifications<T extends TextNotification>(
  items: T[],
  locale: ApiLocale,
): T[] {
  return locale === 'it'
    ? items.map((item) => localizeNotification(item, locale))
    : items;
}
