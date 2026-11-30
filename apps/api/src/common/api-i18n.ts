import type { Request } from 'express';
import { EXTRA_MESSAGES } from './api-i18n-extra';
import { EXTRA_MESSAGES_27 } from './api-i18n-extra-27';

export type ApiLocale = 'fr' | 'it';

export const API_LOCALE_HEADER = 'x-authority-locale';
export const API_LOCALE_COOKIE = 'authority_locale';

/** Explicit header wins, then the shell cookie. French stays the safe default. */
export function resolveApiLocale(req: Request | undefined): ApiLocale {
  if (!req) return 'fr';
  const header = req.headers?.[API_LOCALE_HEADER];
  const rawHeader = Array.isArray(header) ? header[0] : header;
  const cookie = (req as unknown as { cookies?: Record<string, unknown> })
    .cookies?.[API_LOCALE_COOKIE];
  const value = typeof rawHeader === 'string' ? rawHeader : cookie;
  return typeof value === 'string' && value.toLowerCase().startsWith('it')
    ? 'it'
    : 'fr';
}

const MESSAGES: Record<string, string> = {
  ...EXTRA_MESSAGES,
  ...EXTRA_MESSAGES_27,
  'Module is disabled.': 'Il modulo è disattivato.',
  'Permission denied.': 'Permesso negato.',
  'Facture introuvable.': 'Fattura non trovata.',
  'Conversation introuvable.': 'Conversazione non trovata.',
  'Supplier product version conflict.':
    'Conflitto di versione del prodotto fornitore.',
  'Invalid supplier catalogue input.':
    'Dati del catalogo fornitori non validi.',
  'Le profil a changé. Actualisez avant de l’enregistrer à nouveau.':
    'Il profilo è cambiato. Aggiorna prima di salvarlo di nuovo.',
  'Rattachement des lignes de facture invalide.':
    'Collegamento delle righe fattura non valido.',
  'Seule une facture émise peut être comptabilisée ou envoyée.':
    'Solo una fattura emessa può essere contabilizzata o inviata.',
  'Pesée obligatoire : saisissez le poids de chaque produit à pesée avant de comptabiliser ou d’envoyer la facture.':
    'Pesatura obbligatoria: inserisci il peso di ogni prodotto da pesare prima di contabilizzare o inviare la fattura.',
  'Référence de facture requise pour cette écriture comptable.':
    'Riferimento fattura richiesto per questa registrazione contabile.',
  'Customer Portal authentication required.':
    'Autenticazione al portale clienti richiesta.',
  'Customer Portal session expired or revoked.':
    'Sessione del portale clienti scaduta o revocata.',
  'Customer Portal membership is not active.':
    "L'adesione al portale clienti non è attiva.",
  'Seule une facture émise peut être envoyée.':
    'Solo una fattura emessa può essere inviata.',
  'PDF de facture indisponible.': 'PDF della fattura non disponibile.',
  'Document introuvable.': 'Documento non trovato.',
  'La facture liée au document est introuvable.':
    'La fattura collegata al documento non è stata trovata.',
  'Ce document n’est lié à aucun client — liez-le (CUSTOMER/CLAIM/ORDER/SHIPMENT/FIN_INVOICE) avant l’envoi.':
    "Questo documento non è collegato ad alcun cliente — collegalo (CUSTOMER/CLAIM/ORDER/SHIPMENT/FIN_INVOICE) prima dell'invio.",
  'Aucun produit à certifier pour cette date.':
    'Nessun prodotto da certificare per questa data.',
  'Client introuvable.': 'Cliente non trovato.',
  'Employee Portal authentication required.':
    'Autenticazione al portale dipendenti richiesta.',
  'Employee Portal session expired or revoked.':
    'Sessione del portale dipendenti scaduta o revocata.',
  'Employee Portal link is not active.':
    'Il collegamento al portale dipendenti non è attivo.',
  'Invalid invoice history cursor.':
    'Cursore della cronologia fatture non valido.',
  'Saisissez un poids positif (3 décimales maximum) pour chaque ligne à pesée, une seule fois.':
    'Inserisci un peso positivo (massimo 3 decimali) per ogni riga da pesare, una sola volta.',
  'Invalid WhatsApp subscribe handshake.':
    'Handshake di iscrizione WhatsApp non valido.',
  'WhatsApp verify token mismatch.':
    'Token di verifica WhatsApp non corrispondente.',
  'Configure finance.dunning.wa.app_secret in Préférences → Relances.':
    'Configura finance.dunning.wa.app_secret in Preferenze → Solleciti.',
  'Invalid WhatsApp webhook signature.':
    'Firma del webhook WhatsApp non valida.',
  'Authentication required.': 'Autenticazione richiesta.',
  'Session expired or revoked.': 'Sessione scaduta o revocata.',
  'Session store unavailable.': 'Archivio sessioni non disponibile.',
  'Device token expired or revoked.':
    'Token del dispositivo scaduto o revocato.',
  'Device store unavailable.': 'Archivio dispositivi non disponibile.',
  'Le message est vide.': 'Il messaggio è vuoto.',
  'Message limité à 4000 caractères.': 'Messaggio limitato a 4000 caratteri.',
  'Type de conversation incompatible.': 'Tipo di conversazione incompatibile.',
  'Pièce jointe introuvable pour cette conversation.':
    'Allegato non trovato per questa conversazione.',
  'Conversation client incomplète.': 'Conversazione cliente incompleta.',
  'Conversation employé incomplète.': 'Conversazione dipendente incompleta.',
  'Pièce jointe introuvable.': 'Allegato non trovato.',
  'Employé introuvable ou sans compte portail.':
    'Dipendente non trovato o senza account portale.',
  'Client introuvable ou sans accès portail actif.':
    'Cliente non trovato o senza accesso portale attivo.',
  'Feature flag is off.': 'Il flag funzionalità è disattivato.',
  'Notification introuvable.': 'Notifica non trovata.',
  'Tenancy context required (company_id).':
    'Contesto azienda richiesto (company_id).',
  'Super Admin authentication required.':
    'Autenticazione Super Admin richiesta.',
  'Super Admin session expired or revoked.':
    'Sessione Super Admin scaduta o revocata.',
  'Super Admin membership is not active.':
    "L'adesione Super Admin non è attiva.",
  'Supplier product already exists.': 'Il prodotto fornitore esiste già.',
  'Supplier product is inactive.': 'Il prodotto fornitore è inattivo.',
  'An inactive supplier product cannot be preferred.':
    'Un prodotto fornitore inattivo non può essere preferito.',
  'Supplier catalogue conflict; reload before submitting again.':
    'Conflitto nel catalogo fornitori; ricarica prima di inviare di nuovo.',
  'Supplier not found.': 'Fornitore non trovato.',
  'Supplier must be active for catalogue writes.':
    'Il fornitore deve essere attivo per scrivere nel catalogo.',
  'Product not found.': 'Prodotto non trovato.',
  'Product must be active.': 'Il prodotto deve essere attivo.',
  'Tax code not found.': 'Codice IVA non trovato.',
  'Tax code must be active VAT.': 'Il codice IVA deve essere attivo.',
  'Price uom must match the current product uom.':
    "L'unità di misura del prezzo deve corrispondere a quella attuale del prodotto.",
  'Supplier product not found.': 'Prodotto fornitore non trovato.',
  'Supplier catalogue reference not found.':
    'Riferimento del catalogo fornitori non trovato.',
  'Invalid UUID.': 'UUID non valido.',
  'Actions incompatibles avec cette opération.':
    'Azioni incompatibili con questa operazione.',
  'Profil invalide : enregistrez à nouveau vos choix.':
    'Profilo non valido: salva di nuovo le tue scelte.',
  'La proposition a changé. Revenez à la saisie et sélectionnez une proposition actuelle.':
    "La proposta è cambiata. Torna all'inserimento e seleziona una proposta attuale.",
  'Choix de contact incomplet.': 'Scelta del contatto incompleta.',
  'Ce contact ne correspond plus à la saisie ou à vos droits.':
    "Questo contatto non corrisponde più all'inserimento o ai tuoi diritti.",
  'A paired device token is required.':
    'È richiesto un token dispositivo associato.',
  'DLC cannot be earlier than the production date.':
    'La scadenza non può essere precedente alla data di produzione.',
  'DLC is required: provide dlc or set shelfLifeDays on the product.':
    'Scadenza obbligatoria: fornisci dlc o imposta shelfLifeDays sul prodotto.',
  'Idempotency-Key header is required.':
    "L'header Idempotency-Key è obbligatorio.",
  'No print job matches this selection.':
    'Nessun lavoro di stampa corrisponde a questa selezione.',
  'No print job to export.': 'Nessun lavoro di stampa da esportare.',
  'Only HTML templates can be queued by the Print Engine.':
    'Solo i modelli HTML possono essere messi in coda dal motore di stampa.',
  'Print agent is not registered for this device.':
    'Agente di stampa non registrato per questo dispositivo.',
  'Print job not found.': 'Lavoro di stampa non trovato.',
  'Provide orderIds or typeKeys.': 'Fornisci orderIds o typeKeys.',
  'Template not found.': 'Modello non trovato.',
};

function normalizeMessage(value: string): string {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Same catalog keyed by normalized text — tolerates curly/straight apostrophes and spacing drift. */
const NORMALIZED_MESSAGES = new Map<string, string>(
  Object.entries(MESSAGES).map(([fr, it]) => [normalizeMessage(fr), it]),
);

const VALIDATION_RULES: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [
    /^property (\S+) should not exist$/,
    (m) => `la proprietà ${m[1]} non deve esistere`,
  ],
  [/^(\S+) should not be empty$/, (m) => `${m[1]} non deve essere vuoto`],
  [/^(\S+) must not be empty$/, (m) => `${m[1]} non deve essere vuoto`],
  [/^(\S+) must be a string$/, (m) => `${m[1]} deve essere una stringa`],
  [/^(\S+) must be a boolean$/, (m) => `${m[1]} deve essere un booleano`],
  [/^(\S+) must be an array$/, (m) => `${m[1]} deve essere un array`],
  [/^(\S+) must be an object$/, (m) => `${m[1]} deve essere un oggetto`],
  [
    /^(\S+) must be an integer number$/,
    (m) => `${m[1]} deve essere un numero intero`,
  ],
  [
    /^(\S+) must be a positive number$/,
    (m) => `${m[1]} deve essere un numero positivo`,
  ],
  [
    /^(\S+) must be a negative number$/,
    (m) => `${m[1]} deve essere un numero negativo`,
  ],
  [
    /^(\S+) must be a number conforming to the specified constraints$/,
    (m) => `${m[1]} deve essere un numero conforme ai vincoli specificati`,
  ],
  [
    /^(\S+) must not be greater than (\d+)$/,
    (m) => `${m[1]} non deve essere maggiore di ${m[2]}`,
  ],
  [
    /^(\S+) must not be less than (\d+)$/,
    (m) => `${m[1]} non deve essere minore di ${m[2]}`,
  ],
  [
    /^(\S+) must be longer than or equal to (\d+) characters$/,
    (m) => `${m[1]} deve contenere almeno ${m[2]} caratteri`,
  ],
  [
    /^(\S+) must be shorter than or equal to (\d+) characters$/,
    (m) => `${m[1]} deve contenere al massimo ${m[2]} caratteri`,
  ],
  [/^(\S+) must be an email$/, (m) => `${m[1]} deve essere un'email`],
  [/^(\S+) must be a UUID$/, (m) => `${m[1]} deve essere un UUID`],
  [
    /^(\S+) must be one of the following values: (.+)$/,
    (m) => `${m[1]} deve essere uno dei seguenti valori: ${m[2]}`,
  ],
  [
    /^(\S+) must be a valid enum value$/,
    (m) => `${m[1]} deve essere un valore di enumerazione valido`,
  ],
  [
    /^(\S+) must be a valid ISO 8601 date string$/,
    (m) => `${m[1]} deve essere una data ISO 8601 valida`,
  ],
  [
    /^(\S+) must be a date string$/,
    (m) => `${m[1]} deve essere una data valida`,
  ],
  [/^(\S+) must be a valid UUID$/, (m) => `${m[1]} deve essere un UUID valido`],
  [
    /^(\S+) must use YYYY-MM-DD\.$/,
    (m) => `${m[1]} deve usare il formato YYYY-MM-DD`,
  ],
  [
    /^(\S+) is not a calendar date\.$/,
    (m) => `${m[1]} non è una data di calendario`,
  ],
  [
    /^Unknown placeholder\(s\): (.+)$/,
    (m) => `Segnaposto sconosciuti: ${m[1]}`,
  ],
  [
    /^Missing label value\(s\): (.+)$/,
    (m) => `Valori etichetta mancanti: ${m[1]}`,
  ],
  [
    /^Unknown print preset: (.+)$/,
    (m) => `Preset di stampa sconosciuto: ${m[1]}`,
  ],
];

export function translateApiMessage(
  message: string,
  locale: ApiLocale,
): string {
  if (locale !== 'it') return message;
  const exact = MESSAGES[message];
  if (exact) return exact;
  const normalized = NORMALIZED_MESSAGES.get(normalizeMessage(message));
  if (normalized) return normalized;
  for (const [pattern, render] of VALIDATION_RULES) {
    const match = message.match(pattern);
    if (match) return render(match);
  }
  return message;
}

export function translateApiMessages(
  value: unknown,
  locale: ApiLocale,
): unknown {
  if (typeof value === 'string') return translateApiMessage(value, locale);
  if (Array.isArray(value)) {
    return (value as unknown[]).map((item) =>
      typeof item === 'string' ? translateApiMessage(item, locale) : item,
    );
  }
  return value;
}
