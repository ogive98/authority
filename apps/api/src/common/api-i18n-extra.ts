/** Italian translations for API error and validation messages. */
export const EXTRA_MESSAGES: Record<string, string> = {
  '« {x} » est réservé à une opération. Choisissez un autre mot.':
    "« {x} » è riservato a un'operazione. Scegli un'altra parola.",
  '{x} — {x} {x} {x} {x} × {x} {x} (rate version {x}{x}).':
    '{x} — {x} {x} {x} {x} × {x} {x} (versione tariffa {x}{x}).',
  '{x} — {x} {x} fixed {x} {x} (rate version {x}{x}).':
    '{x} — {x} {x} fisso {x} {x} (versione tariffa {x}{x}).',
  '{x} — {x} {x} RATE {x}% on HT {x} {x} (rate version {x}{x}).':
    '{x} — {x} {x} ALIQUOTA {x}% su HT {x} {x} (versione aliquota {x}{x}).',
  '{x} — {x} FIXED amount is empty until expert validation.':
    "{x} — l'importo FIXED di {x} è vuoto fino alla validazione dell'esperto.",
  '{x} — {x} has no dated rate.': '{x} — {x} non ha un tasso con data.',
  '{x} — {x} is inactive.': '{x} — {x} è inattivo.',
  '{x} — {x} NEVER for this customer ({x}{x}).':
    '{x} — {x} MAI per questo cliente ({x}{x}).',
  '{x} — {x} NEVER for this product ({x}{x}).':
    '{x} — {x} MAI per questo prodotto ({x}{x}).',
  '{x} — {x} QTY amount is empty until expert validation.':
    "{x} — {x} l'importo QTY è vuoto fino alla validazione dell'esperto.",
  '{x} — {x} status {x} is not ACTIVE.':
    '{x} — {x}: lo stato {x} non è ACTIVE.',
  '{x} — {x} status {x}.': '{x} — {x} stato {x}.',
  '{x} — unsupported calc method.': '{x} — metodo di calcolo non supportato.',
  '{x} [ALWAYS override]': '{x} [override SEMPRE]',
  '{x} créance(s) ouverte(s) avec date d’échéance dépassée.':
    '{x} credito/i aperto/i con data di scadenza superata.',
  '{x} destination is not supported.': 'La destinazione {x} non è supportata.',
  '{x} destination not allowed.': 'Destinazione {x} non consentita.',
  '{x} destination path is not configured.':
    'Il percorso di destinazione di {x} non è configurato.',
  '{x} écriture(s) en brouillon doivent être validées avant la clôture.':
    '{x} registrazione/i in bozza devono essere validate prima della chiusura.',
  '{x} is company-scoped only.': "{x} è valido solo per l'azienda.",
  '{x} is not a valid date.': '{x} non è una data valida.',
  '{x} livraison(s) en échec sur les 30 derniers jours.':
    '{x} consegna/e fallite negli ultimi 30 giorni.',
  '{x} must be YYYY-MM-DD.': '{x} deve essere nel formato YYYY-MM-DD.',
  '{x} réclamation(s) en cours.': '{x} reclamo/i in corso.',
  'A bulletin already exists for this contract and period.':
    'Esiste già un cedolino per questo contratto e questo periodo.',
  'A CNSS snapshot already exists for this contract and period.':
    'Esiste già uno snapshot CNSS per questo contratto e periodo.',
  'A customer already exists for this party.':
    'Esiste già un cliente per questo soggetto.',
  'A disbursement is already prepared for this advance.':
    'È già stato preparato un esborso per questo anticipo.',
  'A dunning draft already exists for this milestone and channel.':
    'Esiste già una bozza di sollecito per questa milestone e questo canale.',
  'A line cannot have both debit and credit.':
    "Una riga non può avere sia il dare che l'avere.",
  'A line must have a non-zero debit or credit.':
    'Una riga deve avere un importo a debito o a credito diverso da zero.',
  'A reading cannot be recorded for a future date.':
    'Non puoi registrare una lettura per una data futura.',
  'A supplier already exists for this party.':
    'Esiste già un fornitore per questo soggetto.',
  'A transfer order already exists for this bulletin.':
    'Esiste già un ordine di bonifico per questa busta paga.',
  'A vehicle appears more than once in the reading batch.':
    'Un veicolo compare più di una volta nel lotto di letture.',
  'Absence not found.': 'Assenza non trovata.',
  'Absolute sources are disabled in Préférences → Sauvegarde.':
    'Le sorgenti assolute sono disabilitate in Preferenze → Backup.',
  'ACC.PERIOD_CLOSED: period {x} is {x}':
    'ACC.PERIOD_CLOSED: il periodo {x} è {x}',
  'Account {x} is inactive.': 'Il conto {x} è inattivo.',
  'Account is locked.': "L'account è bloccato.",
  'Accounting posting refused: {x}': 'Registrazione contabile rifiutata: {x}',
  'accounting.gl.bank_fee not configured':
    'accounting.gl.bank_fee non configurato',
  'accounting.gl.ras not configured': 'accounting.gl.ras non configurato',
  'Accusé import Tej requires TEJ_PREPARED (got {x}).':
    'La ricevuta di import Tej richiede TEJ_PREPARED (ricevuto {x}).',
  'Active vehicle not found for fuel entry.':
    "Nessun veicolo attivo trovato per l'inserimento carburante.",
  'Address not found.': 'Indirizzo non trovato.',
  'Address version conflict.': "Conflitto di versione dell'indirizzo.",
  'Advance amount must be positive.':
    "L'importo dell'anticipo deve essere positivo.",
  'Advance not found.': 'Anticipo non trovato.',
  'Agreed price not found.': 'Prezzo concordato non trovato.',
  'All FITID already imported for this account.':
    'Tutti i FITID sono già stati importati per questo conto.',
  'All worksheet lines must include a {x} qty.':
    'Tutte le righe del foglio di lavoro devono includere una quantità {x}.',
  'Allocated lot not found.': 'Lotto allocato non trovato.',
  'Allocation conflict — retry.': 'Conflitto di allocazione — riprova.',
  'Allocation exceeds open amount.': "L'allocazione supera l'importo aperto.",
  ALREADY_QUEUED: 'ALREADY_QUEUED',
  'amount must be a positive number.': 'amount deve essere un numero positivo.',
  'amount must be positive.': "l'importo deve essere positivo.",
  'amountTnd must be >= 0.': 'amountTnd deve essere >= 0.',
  'amountTotal must be > 0.': 'amountTotal deve essere > 0.',
  'amountTotal must be positive.': 'amountTotal deve essere positivo.',
  'An advance installment was modified concurrently.':
    "Una rata dell'anticipo è stata modificata nel frattempo.",
  'An AP bill with posted payments cannot be cancelled.':
    'Una fattura fornitore con pagamenti registrati non può essere annullata.',
  'An Identity user with this email already exists. Link it from the fiche instead.':
    'Esiste già un utente Identity con questa email. Collegalo dalla scheda.',
  'An IRPP snapshot already exists for this contract and period.':
    'Esiste già uno snapshot IRPP per questo contratto e questo periodo.',
  'An open promise already exists for this open item.':
    'Esiste già una promessa aperta per questa partita aperta.',
  'An open shipment already exists for this order.':
    'Esiste già una spedizione aperta per questo ordine.',
  'Another recipe is already active for this product.':
    "Un'altra ricetta è già attiva per questo prodotto.",
  'AP bill already cancelled.': 'Fattura fornitore già annullata.',
  'AP bill not found.': 'Fattura passiva non trovata.',
  'AP disbursement already matched to a bank line.':
    'Esborso AP già abbinato a una riga bancaria.',
  'AP disbursement amount does not match statement line.':
    "L'importo dello sborso AP non corrisponde alla riga dell'estratto conto.",
  'AP disbursement not found.': 'Esborso AP non trovato.',
  'APPROVED / ACTIVE require forge.approve permission endpoint.':
    "APPROVED / ACTIVE richiedono l'endpoint di permesso forge.approve.",
  'Archive requires ACCEPTED or REJECTED (got {x}).':
    "L'archiviazione richiede ACCEPTED o REJECTED (ricevuto {x}).",
  'arInvoiceId is required.': 'arInvoiceId è obbligatorio.',
  'Artefacts signés + cache hybride offline — wizard humain requis (SOC Recovery).':
    'Artefatti firmati + cache ibrida offline — procedura guidata manuale richiesta (SOC Recovery).',
  'Asset code already exists for this company.':
    'Il codice cespite esiste già per questa azienda.',
  'Asset has no nextPreventiveAt date.':
    'Il cespite non ha una data nextPreventiveAt.',
  'Asset is already down.': "L'asset è già in stato down.",
  'Asset is already online.': 'Il cespite è già online.',
  'Asset not found.': 'Immobilizzazione non trovata.',
  'Asset version conflict.': "Conflitto di versione dell'asset.",
  'Assign a driver before dispatch.':
    'Assegna un autista prima della partenza.',
  'Assignment driverLabel is empty.':
    "Il driverLabel dell'assegnazione è vuoto.",
  'Assignment not found.': 'Assegnazione non trovata.',
  'At least one action is required': "È richiesta almeno un'azione",
  'At least one consumption line is required.':
    'È richiesta almeno una riga di consumo.',
  'At least one line is required.': 'È richiesta almeno una riga.',
  'At least one line must be delivered with qty > 0.':
    'Almeno una riga deve essere consegnata con qty > 0.',
  'At least one statement line required.':
    'È richiesta almeno una riga di estratto conto.',
  'At least two journal lines are required.':
    'Sono necessarie almeno due righe di giornale.',
  'Attestation requires an ACTIVE contract.':
    "L'attestazione richiede un contratto ACTIVE.",
  'Aucun e-mail sur les contacts du client.':
    'Nessuna email nei contatti del cliente.',
  'Aucun produit ou charge à solder.': 'Nessun prodotto o costo da saldare.',
  'Aucun solde antérieur à reporter.': 'Nessun saldo precedente da riportare.',
  'Aucun WhatsApp/téléphone sur les contacts du client.':
    'Nessun WhatsApp/telefono sui contatti del cliente.',
  'Aucune adresse email renseignée sur la fiche bénéficiaire.':
    'Nessun indirizzo email inserito nella scheda del beneficiario.',
  'Aucune période comptable ouverte pour {x}.':
    'Nessun periodo contabile aperto per {x}.',
  'Aucune période comptable ouverte pour la date de remise.':
    'Nessun periodo contabile aperto per la data di deposito.',
  'Aucune période ne couvre la fin de l’exercice.':
    "Nessun periodo copre la chiusura dell'esercizio.",
  'Aucune période ne couvre le premier jour de l’exercice.':
    "Nessun periodo copre il primo giorno dell'esercizio.",
  'Aucune photo de profil.': 'Nessuna foto profilo.',
  'Aucune retenue CERTIFICATE_READY pour cette facture — valider + certificat d’abord.':
    'Nessuna ritenuta CERTIFICATE_READY per questa fattura — prima valida e certifica.',
  'Aucune retenue CERTIFICATE_READY pour cette période — valider + certificat d’abord (D284).':
    'Nessuna ritenuta CERTIFICATE_READY per questo periodo — convalida prima + certificato (D284).',
  'Automation profile not found.': 'Profilo di automazione non trovato.',
  'Automation run not found.': "Esecuzione dell'automazione non trovata.",
  'Backup has no artifact to verify.':
    'Il backup non ha alcun artefatto da verificare.',
  'Backup is no longer installable.': 'Il backup non è più installabile.',
  'Backup not found.': 'Backup non trovato.',
  'Backup not verified yet.': 'Backup non ancora verificato.',
  'Bank account code {x} already exists.':
    'Il codice conto bancario {x} esiste già.',
  'Bank account code required.': 'Codice del conto bancario obbligatorio.',
  'Bank account not found.': 'Conto bancario non trovato.',
  'Bank fee already posted for this line.':
    'Commissione bancaria già registrata per questa riga.',
  'Bank fee posting requires a debit (−) amount.':
    'La registrazione della commissione bancaria richiede un importo in dare (−).',
  'Bulletin de paie introuvable dans cette société.':
    'Busta paga non trovata in questa società.',
  'Bulletin netPay must be positive to create a transfer order.':
    'Il netPay della busta paga deve essere positivo per creare un ordine di bonifico.',
  'Bulletin not found for link.': 'Cedolino non trovato per il collegamento.',
  'Bulletin not found.': 'Cedolino non trovato.',
  'Bulletin requires CNSS + IRPP snapshots for this contract and period.':
    'Il cedolino richiede gli snapshot CNSS + IRPP per questo contratto e questo periodo.',
  'Can only add lines to DRAFT recipes.':
    'Puoi aggiungere righe solo alle ricette DRAFT.',
  'Cancelled credit note cannot be issued.':
    'Una nota di credito annullata non può essere emessa.',
  'Cancelled draft cannot be confirmed.':
    'Una bozza annullata non può essere confermata.',
  'Cancelled invoice cannot be issued.':
    'Una fattura annullata non può essere emessa.',
  'Cannot {x} a PO in status {x}.': 'Impossibile {x} un PO in stato {x}.',
  'Cannot add a contract to a left employee.':
    'Impossibile aggiungere un contratto a un dipendente cessato.',
  'Cannot assign an archived document kind.':
    'Non puoi assegnare un tipo di documento archiviato.',
  'Cannot assign an archived job title.':
    'Impossibile assegnare una qualifica archiviata.',
  'Cannot assign an archived vehicle.':
    'Non puoi assegnare un veicolo archiviato.',
  'Cannot assign vehicle to a DONE round.':
    'Impossibile assegnare un veicolo a un giro DONE.',
  'Cannot cancel a CONTROLLED or already CANCELLED worksheet.':
    'Impossibile annullare un foglio di lavoro CONTROLLED o già CANCELLED.',
  'Cannot cancel invoice with allocations or closed AR — reverse payments first.':
    'Impossibile annullare una fattura con allocazioni o AR chiuso — storna prima i pagamenti.',
  'Cannot certificate a non-applicable withholding.':
    'Non puoi certificare una ritenuta non applicabile.',
  'Cannot copy driver onto a DONE round.':
    "Impossibile copiare l'autista su un giro DONE.",
  'Cannot disable {x}: dependents still ENABLED ({x})':
    'Impossibile disattivare {x}: dipendenze ancora ENABLED ({x})',
  'Cannot dismiss a message already linked to a draft.':
    'Impossibile ignorare un messaggio già collegato a una bozza.',
  'Cannot increase a CLOSED lot — reopen or use a new lot code.':
    'Impossibile aumentare un lotto CLOSED — riaprilo o usa un nuovo codice lotto.',
  'Cannot issue certificate while rate is STUB_UNTIL_EXPERT.':
    "Impossibile emettere il certificato finché l'aliquota è STUB_UNTIL_EXPERT.",
  'Cannot issue more than on_hand.': 'Non puoi emettere più di on_hand.',
  'Cannot issue more than reserved / on_hand.':
    'Impossibile emettere più di quanto riservato / on_hand.',
  'Cannot match a dismissed or draft-linked message.':
    'Impossibile abbinare un messaggio ignorato o collegato a una bozza.',
  'Cannot persist an invalid configuration plan.':
    'Impossibile salvare un piano di configurazione non valido.',
  'Cannot post: period status is {x} (OPEN required).':
    'Impossibile registrare: lo stato del periodo è {x} (richiesto OPEN).',
  'Cannot re-open a line after bank fee GL was posted.':
    'Impossibile riaprire una riga dopo la registrazione GL della commissione bancaria.',
  'Cannot receive a PO in status {x}.':
    'Non puoi ricevere un ordine di acquisto in stato {x}.',
  'Cannot record a reading for an archived vehicle.':
    'Impossibile registrare una lettura per un veicolo archiviato.',
  'Cannot release more lot qty than reserved.':
    'Impossibile svincolare una quantità di lotto superiore a quella riservata.',
  'Cannot release more than allocated lot quantity.':
    'Impossibile prelevare più della quantità allocata del lotto.',
  'Cannot release more than reserved.':
    'Impossibile rilasciare più di quanto riservato.',
  'Cannot reverse: period status is {x} (OPEN required).':
    'Impossibile stornare: lo stato del periodo è {x} (richiesto OPEN).',
  'Cannot send a PO in status {x}.':
    'Non puoi inviare un ordine di acquisto in stato {x}.',
  'Cannot transition {x} → {x}.': 'Impossibile passare da {x} a {x}.',
  'Cannot validate a non-applicable or uncalculated withholding. Fix Prefs tax.ras first.':
    'Impossibile validare una ritenuta non applicabile o non calcolata. Correggi prima Prefs tax.ras.',
  'Cannot validate from status {x}.': 'Impossibile validare dallo stato {x}.',
  'Cannot validate while rate is STUB_UNTIL_EXPERT — replace Prefs tax.ras first (D280).':
    'Impossibile validare finché il tasso è STUB_UNTIL_EXPERT — sostituisci prima Prefs tax.ras (D280).',
  'Capability not in entitlement allow-list: {x}':
    'Funzionalità non presente nella allow-list dei diritti: {x}',
  'capacityKg must be >= 0.': 'capacityKg deve essere >= 0.',
  'Carburant saisi : choisissez le véhicule avant validation.':
    'Carburante inserito: scegli il veicolo prima della convalida.',
  'Ce bulletin est déjà réglé par l’ordre de virement {x}.':
    "Questa busta paga è già stata pagata con l'ordine di bonifico {x}.",
  'Certificat hors fenêtre {x} j.': 'Certificato fuori finestra di {x} giorni.',
  'Certificate not generated yet — POST …/certificate first.':
    'Certificato non ancora generato — esegui prima POST …/certificate.',
  'Certificate requires VALIDATED status (got {x}).':
    'Il certificato richiede lo stato VALIDATED (ricevuto {x}).',
  'Cheese article not found.': 'Articolo formaggio non trovato.',
  'Cheque / bill of exchange requires instrument details.':
    "L'assegno / la cambiale richiede i dettagli dello strumento.",
  'Choose an active employee from this company.':
    'Scegli un dipendente attivo di questa azienda.',
  'Choose exactly one vehicleId or employeeId.':
    'Scegli esattamente uno tra vehicleId ed employeeId.',
  'CIN must be exactly 8 digits when set.':
    'Il CIN deve essere esattamente di 8 cifre se compilato.',
  'Claim not found for link.': 'Reclamo non trovato per il collegamento.',
  'Claim not found.': 'Reclamo non trovato.',
  'Client introuvable dans cette société.':
    'Cliente non trovato in questa società.',
  'Clôture introuvable.': 'Chiusura non trovata.',
  'CNSS snapshot requires VALIDATED employee + employer rates and wageBase > 0. Configure Préférences expertise.':
    'Lo snapshot CNSS richiede aliquote dipendente + datore di lavoro VALIDATED e wageBase > 0. Configura Preferenze expertise.',
  'code and name are required.': 'code e name sono obbligatori.',
  'code must be 2–40 chars [A-Z0-9_].':
    'code deve contenere da 2 a 40 caratteri [A-Z0-9_].',
  'Company access denied.': "Accesso all'azienda negato.",
  'Company bank account not found or inactive.':
    'Conto bancario aziendale non trovato o inattivo.',
  'Company bank RIB is required on the transfer order to export SEPA. Set RIB on the société bank account and recreate the order if needed.':
    "Il RIB bancario dell'azienda è obbligatorio sull'ordine di bonifico per esportare SEPA. Imposta il RIB sul conto bancario della società e ricrea l'ordine se necessario.",
  'Company context mismatch.': 'Contesto aziendale non corrispondente.',
  'Company not found: {x}': 'Azienda non trovata: {x}',
  'Company not found.': 'Azienda non trovata.',
  'companyId is required for recommendations':
    'companyId è obbligatorio per i suggerimenti',
  'companyId is required for signals': 'companyId è obbligatorio per i segnali',
  'Compte 12 « Résultat de l’exercice » introuvable.':
    "Conto 12 « Risultato d'esercizio » non trovato.",
  'Compte 13 « Résultats reportés » introuvable.':
    'Conto 13 « Risultati riportati » non trovato.',
  "Compte de retenue d'avance introuvable ({x}). Vérifiez le plan comptable.":
    "Conto di ritenuta d'acconto non trovato ({x}). Verifica il piano dei conti.",
  'Compte EPI introuvable ({x}). Vérifiez le plan comptable.':
    'Conto EPI non trovato ({x}). Verifica il piano dei conti.',
  'Configuration plan not found.': 'Piano di configurazione non trovato.',
  'Configure accounting.gl.bank_fee in Préférences / Comptabilité before posting fees.':
    'Configura accounting.gl.bank_fee in Preferenze / Contabilità prima di registrare le commissioni.',
  'Confirm the draft before sending.': 'Conferma la bozza prima di inviare.',
  'confirm:true is required to execute a repair':
    'confirm:true è obbligatorio per eseguire una riparazione',
  'confirm=true is required to request restore.':
    'confirm=true è obbligatorio per richiedere il ripristino.',
  "Confirmez l'encaissement avant d'émettre le reçu.":
    "Conferma l'incasso prima di emettere la ricevuta.",
  "Confirmez le décaissement avant d'émettre l'ordre de virement.":
    "Conferma l'esborso prima di emettere l'ordine di bonifico.",
  'Consumption qty must be positive.':
    'La quantità di consumo deve essere positiva.',
  'Contact not found for customer.': 'Contatto non trovato per il cliente.',
  'Contact not found for this customer.':
    'Contatto non trovato per questo cliente.',
  'Contact not found.': 'Contatto non trovato.',
  'Contact version conflict.': 'Conflitto di versione del contatto.',
  'Contract already ended.': 'Il contratto è già terminato.',
  'Contract endDate must be on or after startDate.':
    'La endDate del contratto deve essere uguale o successiva alla startDate.',
  'Contract not found for link.': 'Contratto non trovato per il collegamento.',
  'Contract not found.': 'Contratto non trovato.',
  'Control FAIL requires a note.': 'Un controllo FAIL richiede una nota.',
  'control.entitlements stub — no remote Control yet':
    'stub control.entitlements — nessun Control remoto disponibile',
  'Could not resolve VAT tax code for this line.':
    'Impossibile determinare il codice IVA per questa riga.',
  'count={x}': 'count={x}',
  cpu_pressure: 'cpu_pressure',
  'Credit limit exceeded (outstanding {x} + order {x} > limit {x} {x}).':
    'Limite di credito superato (esposizione {x} + ordine {x} > limite {x} {x}).',
  'Credit note can only be created for posted RMAs.':
    'La nota di credito può essere creata solo per RMA registrati.',
  'Credit note not found.': 'Nota di credito non trovata.',
  'Credit notes require an ISSUED invoice.':
    'Le note di credito richiedono una fattura ISSUED.',
  'Credit notes TTC ({x}) exceed invoice TTC ({x}).':
    'Le note di credito TTC ({x}) superano il totale TTC della fattura ({x}).',
  'CRITICAL dual-control requires a distinct second approver.':
    'Il doppio controllo CRITICAL richiede un secondo approvatore distinto.',
  'CRITICAL plan requires a second distinct approver before apply.':
    "Un piano CRITICAL richiede un secondo approvatore distinto prima dell'applicazione.",
  'currentPassword is required to change password.':
    'currentPassword è obbligatorio per cambiare la password.',
  'Cursor does not belong to this list.':
    'Il cursore non appartiene a questa lista.',
  'Customer code already exists for this company.':
    'Il codice cliente esiste già per questa azienda.',
  'Customer is already blocked.': 'Il cliente è già bloccato.',
  'Customer is blocked — confirm denied.':
    'Il cliente è bloccato — conferma negata.',
  'Customer is blocked.': 'Il cliente è bloccato.',
  'Customer is inactive — confirm denied.':
    'Il cliente è inattivo — conferma negata.',
  'Customer is inactive.': 'Il cliente è inattivo.',
  'Customer is not blocked.': 'Il cliente non è bloccato.',
  'Customer not found': 'Cliente non trovato',
  'Customer not found for link.': 'Cliente non trovato per il collegamento.',
  'Customer not found for portal membership.':
    "Cliente non trovato per l'adesione al portale.",
  'Customer not found.': 'Cliente non trovato.',
  'Customer party is blocked — confirm denied.':
    'La controparte cliente è bloccata — conferma negata.',
  'Customer party is blocked.': "L'anagrafica cliente è bloccata.",
  'Customer version conflict.': 'Conflitto di versione del cliente.',
  'D304 = manifest LOCAL_FS only (restorable:false). Installable SOC backup = D305+.':
    'D304 = solo manifest LOCAL_FS (restorable:false). Backup SOC installabile = D305+.',
  'Debit and credit must be finite and non-negative.':
    'Dare e avere devono essere finiti e non negativi.',
  'Debit sum ({x}) must equal credit sum ({x}).':
    'La somma in dare ({x}) deve essere uguale alla somma in avere ({x}).',
  'Décaissement en cours de confirmation, patientez quelques secondes.':
    'Esborso in fase di conferma, attendi qualche secondo.',
  'Décaissement introuvable.': 'Esborso non trovato.',
  'Default tax code must be VAT.':
    'Il codice imposta predefinito deve essere VAT.',
  'Delivered qty must be between 0 and remaining qty ({x}) for line {x}.':
    'La quantità consegnata deve essere compresa tra 0 e la quantità residua ({x}) per la riga {x}.',
  'Delivery not found.': 'Consegna non trovata.',
  'Delivery round not found.': 'Giro di consegna non trovato.',
  'Delivery zone (CusZone) must belong to this company.':
    'La zona di consegna (CusZone) deve appartenere a questa azienda.',
  'Dependency unavailable — degraded stub path':
    'Dipendenza non disponibile — percorso stub degradato',
  'Dernière commande confirmée ({x}) il y a {x} j — aucune commande ouverte.':
    'Ultimo ordine confermato ({x}) {x} giorni fa — nessun ordine aperto.',
  'Destination is inside a selected source folder. Choose another destination.':
    "La destinazione si trova dentro una cartella di origine selezionata. Scegli un'altra destinazione.",
  'Destination not found.': 'Destinazione non trovata.',
  "Destructive reset scope '{x}' cannot execute":
    "L'ambito di reset distruttivo '{x}' non può essere eseguito",
  'Device not found.': 'Dispositivo non trovato.',
  'dlc must be YYYY-MM-DD.': 'dlc deve essere nel formato YYYY-MM-DD.',
  'Document kind code already exists for this company.':
    'Il codice tipo documento esiste già per questa società.',
  'Document kind code is required.':
    'Il codice del tipo di documento è obbligatorio.',
  'Document kind name is required.':
    'Il nome del tipo di documento è obbligatorio.',
  'Document kind not found.': 'Tipo di documento non trovato.',
  'Document not found.': 'Documento non trovato.',
  'documentType is required when level=DOCUMENT (stable type code, not instance id).':
    "documentType è obbligatorio quando level=DOCUMENT (codice tipo stabile, non l'id dell'istanza).",
  'Dossier synchronisé indisponible : {x}.':
    'Fascicolo sincronizzato non disponibile: {x}.',
  'Download artifact not ready.': 'Artefatto da scaricare non pronto.',
  'Download is limited to business folder archives (SPECIFIC_FOLDERS). System CONFIGURATION/DATABASE dumps are not downloadable.':
    'Il download è limitato agli archivi delle cartelle aziendali (SPECIFIC_FOLDERS). I dump CONFIGURATION/DATABASE di sistema non sono scaricabili.',
  'Driver (employee) not found for this company.':
    'Autista (dipendente) non trovato per questa azienda.',
  'Driver can only be assigned on READY or ASSIGNED shipments.':
    "L'autista può essere assegnato solo a spedizioni READY o ASSIGNED.",
  'Driver not found or inactive.': 'Autista non trovato o non attivo.',
  'driverLabel is required.': 'driverLabel è obbligatorio.',
  'Dual-control requires a distinct second approver.':
    'Il doppio controllo richiede un secondo approvatore distinto.',
  'Dunning already sent via provider.':
    'Sollecito già inviato tramite il provider.',
  'Dunning draft not found.': 'Bozza di sollecito non trovata.',
  'Duplicate FITID in file: {x}': 'FITID duplicato nel file: {x}',
  'Duplicate in-flight enqueue for idempotency key':
    'Accodamento duplicato in corso per la chiave di idempotenza',
  'Duplicate lineNo {x}.': 'lineNo duplicato: {x}.',
  'Duplicate order line {x}.': 'Riga ordine {x} duplicata.',
  'Duplicate order line in RMA.': "Riga d'ordine duplicata nell'RMA.",
  'E-mail avec PDF envoyé à {x}.': 'E-mail con PDF inviata a {x}.',
  'Email already exists.': "L'email esiste già.",
  'Email is required to provision Identity login.':
    "L'email è obbligatoria per creare l'accesso Identity.",
  'Employé introuvable dans cette société.':
    'Dipendente non trovato in questa società.',
  'Employé introuvable.': 'Dipendente non trovato.',
  'Employee bank account (RIB) is required on the fiche.':
    'Il conto bancario (RIB) del dipendente è obbligatorio sulla scheda.',
  'Employee must be ACTIVE.': 'Il dipendente deve essere ACTIVE.',
  'Employee not found for attestation link.':
    "Dipendente non trovato per il collegamento dell'attestato.",
  'Employee not found for link.': 'Dipendente non trovato per il collegamento.',
  'Employee not found.': 'Dipendente non trovato.',
  'Employee portal is not available.':
    'Il portale dipendenti non è disponibile.',
  'Empty CSV.': 'CSV vuoto.',
  'Empty OFX.': 'OFX vuoto.',
  'Encaissement en cours de confirmation, patientez quelques secondes.':
    'Incasso in fase di conferma, attendi qualche secondo.',
  'Encaissement introuvable.': 'Incasso non trovato.',
  'endDate must be on or after startDate.':
    'endDate deve essere uguale o successiva a startDate.',
  'Enregistre un bookmark local (versions modules / build) — pas un restore installable.':
    'Salva un bookmark locale (versioni moduli / build) — non un restore installabile.',
  'Entitlement status: {x}': "Stato dell'abilitazione: {x}",
  'Entry date is outside the selected fiscal period.':
    'La data di registrazione è fuori dal periodo fiscale selezionato.',
  'Envoi impossible : {x}': 'Invio impossibile: {x}',
  'Expertise slot {x} could not be resolved.':
    'Impossibile risolvere lo slot di perizia {x}.',
  'Expertise slots require PUT /api/v1/settings/expertise/:slotKey with human validation — not configuration-plan.':
    'Gli slot di expertise richiedono PUT /api/v1/settings/expertise/:slotKey con validazione manuale — non configuration-plan.',
  'Extension key "{x}" already exists for this company.':
    'La chiave di estensione "{x}" esiste già per questa azienda.',
  'Extension key is required.': "La chiave dell'estensione è obbligatoria.",
  'Extension not found for metadata link.':
    'Estensione non trovata per il collegamento ai metadati.',
  'Extension not found.': 'Estensione non trovata.',
  'Extension status transition {x} → {x} is not allowed.':
    "La transizione di stato dell'estensione {x} → {x} non è consentita.",
  'Facture fournisseur introuvable dans cette société.':
    'Fattura fornitore non trovata in questa società.',
  fairness_throttle: 'fairness_throttle',
  'Feature request not found.': 'Richiesta di funzionalità non trovata.',
  'Feature request status transition {x} → {x} is not allowed.':
    'La transizione di stato {x} → {x} della richiesta di funzionalità non è consentita.',
  'FEFO allocation qty does not cover issue qty.':
    'La quantità allocata in FEFO non copre la quantità da scaricare.',
  'Feuille caisses introuvable.': 'Foglio casse non trovato.',
  'Feuille déjà saisie par le quai — saisie portail bloquée.':
    'Foglio già inserito dal piazzale — inserimento dal portale bloccato.',
  'Feuille déjà validée — plus modifiable.':
    'Foglio già validato — non più modificabile.',
  'Feuille déjà validée pour ce livreur — plus modifiable.':
    'Foglio già validato per questo corriere — non più modificabile.',
  'Feuille déjà validée.': 'Foglio già validato.',
  'Feuille modifiée entre-temps — rechargez.':
    'Foglio modificato nel frattempo — ricarica.',
  'Feuille validée — suppression impossible.':
    'Foglio validato — eliminazione impossibile.',
  'Fichier image requis (champ « file »).':
    'File immagine richiesto (campo « file »).',
  'File exceeds max upload size ({x} bytes).':
    'Il file supera la dimensione massima di caricamento ({x} byte).',
  'File is required.': 'Il file è obbligatorio.',
  'File not found.': 'File non trovato.',
  'Finance GL entry {x} is {x}; POSTED required for source {x}:{x}.':
    'La registrazione GL finanziaria {x} è {x}; POSTED richiesto per la sorgente {x}:{x}.',
  'Finding not found: {x}': 'Rilievo non trovato: {x}',
  'findingId or scenarioId is required':
    'findingId o scenarioId è obbligatorio',
  'firstDueYm must be YYYY-MM.': 'firstDueYm deve essere nel formato YYYY-MM.',
  'Fiscal override version conflict.':
    "Conflitto di versione dell'override fiscale.",
  'Fiscal period not found.': 'Periodo fiscale non trovato.',
  'Fiscal profile version conflict.':
    'Conflitto di versione del profilo fiscale.',
  'Fiscal year not found.': 'Esercizio fiscale non trovato.',
  'FITID already imported: {x}': 'FITID già importato: {x}',
  'Fleet vehicle not found.': 'Veicolo della flotta non trovato.',
  'Folder already exists.': 'La cartella esiste già.',
  'Folder not readable': 'Cartella non leggibile',
  'Formats acceptés : JPEG, PNG, WebP.': 'Formati accettati: JPEG, PNG, WebP.',
  'Fournisseur introuvable dans cette société.':
    'Fornitore non trovato in questa società.',
  'from must be before or equal to to.':
    'from deve essere precedente o uguale a to.',
  'from must be before to.': 'from deve essere precedente a to.',
  'Fuel {x} is required, must be >= {x} and have at most 3 decimals.':
    'Il carburante {x} è obbligatorio, deve essere >= {x} e avere al massimo 3 decimali.',
  'Fuel card is not active.': 'La carta carburante non è attiva.',
  'Fuel card label already exists for this company.':
    "Esiste già un'etichetta di carta carburante per questa azienda.",
  'Fuel card not found.': 'Carta carburante non trovata.',
  'fuelFillType must be FULL or PARTIAL for fuel and omitted otherwise.':
    'fuelFillType deve essere FULL o PARTIAL per il carburante e omesso negli altri casi.',
  'Full cluster pg_restore is BLOCKED on shared AUTHORITY DB. Use a logical_company dump or staging (deferred).':
    'Il pg_restore completo del cluster è BLOCCATO sul DB AUTHORITY condiviso. Usa un dump logical_company o lo staging (differito).',
  'FULL_AUTO is not allowed in V0 (critical confirms stay human-gated).':
    'FULL_AUTO non è consentito in V0 (le conferme critiche restano a validazione umana).',
  'Génération PDF indisponible pour le moment.':
    'Generazione PDF non disponibile al momento.',
  'Header must include date and amount (montant). Optional: reference, counterparty, memo.':
    "L'intestazione deve includere data e importo (montant). Campi opzionali: reference, counterparty, memo.",
  'Idempotency key already used with a different payload':
    'Chiave di idempotenza già usata con un payload diverso',
  'Ignored line cannot be matched.':
    'Una riga ignorata non può essere abbinata.',
  'Impossible d’activer sans mot de passe (invitation ou saisie admin).':
    "Impossibile attivare senza password (invito o inserimento da parte dell'admin).",
  'inconsistent RAS amount': 'importo RAS incoerente',
  'Industry pack not found: {x}': 'Pacchetto di settore non trovato: {x}',
  'initialQty cannot be negative.': 'initialQty non può essere negativo.',
  'Installment count is too high for this amount.':
    'Il numero di rate è troppo alto per questo importo.',
  'Installments count must be between 1 and 36.':
    'Il numero di rate deve essere compreso tra 1 e 36.',
  'Instrument already matched to a bank line.':
    'Lo strumento è già abbinato a una riga bancaria.',
  'Instrument amount does not match statement line.':
    "L'importo dello strumento non corrisponde alla riga dell'estratto conto.",
  'Instrument is terminal.': 'Lo strumento è in stato terminale.',
  'Instrument not found.': 'Strumento non trovato.',
  'Instrument type must match payment method.':
    'Il tipo di strumento deve corrispondere al metodo di pagamento.',
  'Insufficient allocated lot quantity.':
    'Quantità di lotto allocata insufficiente.',
  'Insufficient available stock (on_hand - reserved).':
    'Scorte disponibili insufficienti (on_hand - reserved).',
  'Insufficient lot quantity for FEFO issue.':
    "Quantità di lotto insufficiente per l'emissione FEFO.",
  'Insufficient lot quantity.': 'Quantità di lotto insufficiente.',
  'Insufficient OPEN lot quantity for FEFO issue.':
    'Quantità insufficiente nel lotto OPEN per lo scarico FEFO.',
  'Insufficient OPEN lot quantity for FEFO reserve.':
    'Quantità insufficiente nei lotti OPEN per la prenotazione FEFO.',
  'Invalid asset status filter.': 'Filtro stato cespite non valido.',
  'Invalid asset status.': "Stato dell'immobilizzazione non valido.",
  'Invalid category.': 'Categoria non valida.',
  'Invalid channel.': 'Canale non valido.',
  'Invalid date: {x}': 'Data non valida: {x}',
  'Invalid date.': 'Data non valida.',
  'Invalid document link type.': 'Tipo di collegamento documento non valido.',
  'Invalid DTPOSTED: {x}': 'DTPOSTED non valido: {x}',
  'Invalid email or password.': 'Email o password non validi.',
  'Invalid entry date.': 'Data di registrazione non valida.',
  'Invalid expertValidatedAt.': 'expertValidatedAt non valido.',
  'Invalid history date window.':
    'Intervallo di date dello storico non valido.',
  'Invalid issue date.': 'Data di emissione non valida.',
  'Invalid line quantity, price, or discount.':
    'Quantità, prezzo o sconto della riga non validi.',
  'Invalid link type.': 'Tipo di collegamento non valido.',
  'Invalid log kind.': 'Tipo di log non valido.',
  'Invalid lot status.': 'Stato del lotto non valido.',
  'Invalid MFA configuration.': 'Configurazione MFA non valida.',
  'Invalid nextPreventiveAt date.': 'Data nextPreventiveAt non valida.',
  'Invalid non-zero amount: {x}': 'Importo non nullo non valido: {x}',
  'Invalid non-zero TRNAMT: {x}': 'TRNAMT non valido diverso da zero: {x}',
  'Invalid occurredAt.': 'occurredAt non valido.',
  'Invalid or expired MFA challenge.': 'Richiesta MFA non valida o scaduta.',
  'Invalid pairing code.': 'Codice di abbinamento non valido.',
  'Invalid payment method.': 'Metodo di pagamento non valido.',
  'Invalid paymentDate.': 'paymentDate non valido.',
  'Invalid portal role. Allowed: buyer, viewer, admin.':
    'Ruolo del portale non valido. Consentiti: buyer, viewer, admin.',
  'Invalid reading date.': 'Data di lettura non valida.',
  'Invalid return date.': 'Data di reso non valida.',
  'Invalid return quantity.': 'Quantità di reso non valida.',
  'Invalid roleCode.': 'roleCode non valido.',
  'Invalid status.': 'Stato non valido.',
  'Invalid Thunder CC layout payload.':
    'Payload del layout Thunder CC non valido.',
  'Invalid TOTP code.': 'Codice TOTP non valido.',
  'Invalid vehicle status filter.':
    'Filtro sullo stato del veicolo non valido.',
  'Invalid vehicle status.': 'Stato del veicolo non valido.',
  'Invalid visibility.': 'Visibilità non valida.',
  'Invalid work-order status filter.':
    "Filtro di stato dell'ordine di lavoro non valido.",
  'Invalid work-order type.': 'Tipo di ordine di lavoro non valido.',
  'Invitation invalide ou expirée.': 'Invito non valido o scaduto.',
  'Invoice cannot be cancelled in this status.':
    'La fattura non può essere annullata in questo stato.',
  'Invoice changed concurrently — reload.':
    'La fattura è cambiata nel frattempo — ricarica.',
  'Invoice has no lines to copy.': 'La fattura non ha righe da copiare.',
  'Invoice not found for link.': 'Fattura non trovata per il collegamento.',
  'Invoice not found.': 'Fattura non trovata.',
  'IRPP snapshot requires VALIDATED hr.irpp, brackets, wageBase, CNSS salarié, and family tax fields when abatement Prefs are VALIDATED.':
    'Lo snapshot IRPP richiede hr.irpp VALIDATED, scaglioni, wageBase, CNSS dipendente e campi fiscali per i familiari quando le Prefs di abbattimento sono VALIDATED.',
  'Issued invoice must be cancelled before deletion.':
    "La fattura emessa deve essere annullata prima dell'eliminazione.",
  'Job {x} cannot be acknowledged.': 'Il job {x} non può essere confermato.',
  'Job cannot be cancelled (status={x}).':
    'Il lavoro non può essere annullato (status={x}).',
  'Job not found': 'Job non trovato',
  'Job not found.': 'Job non trovato.',
  'Job title code already exists for this company.':
    'Il codice della qualifica esiste già per questa azienda.',
  'Job title code is required.': 'Il codice della qualifica è obbligatorio.',
  'Job title name is required.': 'Il nome della mansione è obbligatorio.',
  'Job title not found.': 'Qualifica non trovata.',
  'Journal AN introuvable — créez le journal des à-nouveaux.':
    'Journal AN non trovato — crea il giornale delle scritture di apertura.',
  'Journal de paie (SAL) introuvable.': 'Giornale paghe (SAL) non trovato.',
  'Journal des opérations diverses (OD) introuvable.':
    'Giornale delle operazioni diverse (OD) non trovato.',
  'Journal entry not found.': 'Registrazione di prima nota non trovata.',
  'Journal is inactive.': 'Il giornale è inattivo.',
  'Journal not found.': 'Giornale non trovato.',
  'Journal OD introuvable — créez le journal des opérations diverses.':
    'Journal OD non trovato — crea il giornale delle operazioni diverse.',
  'Justification is required for ALWAYS, NEVER and CONFIRM overrides.':
    'La giustificazione è obbligatoria per gli override ALWAYS, NEVER e CONFIRM.',
  "L'employé n'a pas d'adresse email (fiche HR ni compte utilisateur).":
    'Il dipendente non ha un indirizzo email (né scheda HR né account utente).',
  'La commande du raccourci doit contenir une opération, pas seulement un nombre.':
    "Il comando della scorciatoia deve contenere un'operazione, non solo un numero.",
  'La facture a changé. Rechargez-la avant de saisir la pesée.':
    'La fattura è cambiata. Ricaricala prima di inserire la pesata.',
  'last4 must contain exactly 4 digits.':
    'last4 deve contenere esattamente 4 cifre.',
  'Layout exceeds {x} widgets.': 'Il layout supera {x} widget.',
  'Le mot de passe doit faire au moins {x} caractères.':
    'La password deve contenere almeno {x} caratteri.',
  'Le numéro du chèque ou de la traite est obligatoire.':
    "Il numero dell'assegno o della cambiale è obbligatorio.",
  'Le raccourci « {x} » est déjà utilisé.':
    'La scorciatoia « {x} » è già in uso.',
  'Le raccourci tient en un mot (lettres, chiffres, _ . -).':
    'La scorciatoia deve essere una sola parola (lettere, cifre, _ . -).',
  'leadTimeDays must be >= 0.': 'leadTimeDays deve essere >= 0.',
  'legalName or partyId is required.': 'legalName o partyId è obbligatorio.',
  'Les préférences ont changé. Actualisez avant de les enregistrer à nouveau.':
    'Le preferenze sono cambiate. Aggiorna prima di salvarle di nuovo.',
  'Les raccourcis ont changé. Actualisez avant de les enregistrer à nouveau.':
    'Le scorciatoie sono cambiate. Aggiorna prima di salvarle di nuovo.',
  'License has expired.': 'La licenza è scaduta.',
  'License signature is invalid.': 'La firma della licenza non è valida.',
  'License signature mismatch (tamper detected).':
    'Firma della licenza non corrispondente (manomissione rilevata).',
  'Lien WhatsApp prêt — le PDF est dans la conversation/GED, WhatsApp ne joint pas de fichier.':
    'Link WhatsApp pronto — il PDF è nella conversazione/GED, WhatsApp non allega file.',
  'Limitez-vous à {x} raccourcis.': 'Limita a {x} scorciatoie.',
  'Line amountHt must be > 0.': 'amountHt della riga deve essere > 0.',
  'Line is not ignored.': 'La riga non è ignorata.',
  'lines is required.': 'lines è obbligatorio.',
  'Linked extension not found.': 'Estensione collegata non trovata.',
  'linkId is required for the selected link type.':
    'linkId è obbligatorio per il tipo di collegamento selezionato.',
  'linkType must be CLAIM, ORDER, SHIPMENT, CUSTOMER, HR_BULLETIN, HR_EMPLOYEE, HR_CONTRACT, or HR_ATTESTATION.':
    'linkType deve essere CLAIM, ORDER, SHIPMENT, CUSTOMER, HR_BULLETIN, HR_EMPLOYEE, HR_CONTRACT o HR_ATTESTATION.',
  'liters must be >= 0.': 'liters deve essere >= 0.',
  'litersInTank exceeds the tank capacity.':
    'litersInTank supera la capacità del serbatoio.',
  'Livreur (salarié) introuvable.': 'Corriere (dipendente) non trovato.',
  'Livreur introuvable dans cette société.':
    'Corriere non trovato in questa società.',
  'Locked backups cannot be deleted by retention/automation.':
    'I backup bloccati non possono essere eliminati da retention/automazione.',
  'LOCKED periods cannot change status.':
    'I periodi LOCKED non possono cambiare stato.',
  'Lost equipment cannot be acknowledged.':
    "L'attrezzatura smarrita non può essere confermata.",
  'Lot changed concurrently — retry.':
    'Lotto modificato in parallelo — riprova.',
  'Lot code already exists for this product/warehouse.':
    'Il codice lotto esiste già per questo prodotto/magazzino.',
  'Lot not found.': 'Lotto non trovato.',
  'lot.create': 'lot.create',
  'lotCode is required.': 'lotCode è obbligatorio.',
  'lotCode required when product.trackLot is enabled.':
    'lotCode è obbligatorio quando product.trackLot è abilitato.',
  'lotIn required for trackLot consumption ({x}).':
    'lotIn obbligatorio per il consumo trackLot ({x}).',
  'lotOut required when finished product has trackLot enabled.':
    'lotOut è obbligatorio quando il prodotto finito ha trackLot attivo.',
  'MAIN warehouse not found.': 'Magazzino MAIN non trovato.',
  'Match a customer before creating a draft order.':
    'Abbina un cliente prima di creare un ordine in bozza.',
  'Matricule already exists for this company.':
    'La matricola esiste già per questa azienda.',
  'Membership version conflict.': "Conflitto di versione dell'appartenenza.",
  'Message et pièce jointe envoyés dans la conversation portail.':
    'Messaggio e allegato inviati nella conversazione del portale.',
  'Message is not eligible for draft creation.':
    'Il messaggio non è idoneo alla creazione di una bozza.',
  'Metadata definition not found.': 'Definizione dei metadati non trovata.',
  'Metadata key "{x}" already exists for this company.':
    'La chiave di metadati "{x}" esiste già per questa azienda.',
  'Metadata key and moduleKey are required.':
    'La chiave dei metadati e moduleKey sono obbligatori.',
  'Metadata status transition {x} → {x} is not allowed.':
    'La transizione di stato dei metadati {x} → {x} non è consentita.',
  'missing CoA {x}': 'CoA {x} mancante',
  'missing CoA {x}/{x}': 'CoA mancante {x}/{x}',
  'missing CoA {x}/{x}/{x}': 'CoA mancante {x}/{x}/{x}',
  'Missing FITID.': 'FITID mancante.',
  'Missing line for product {x} on order {x}.':
    "Riga mancante per il prodotto {x} nell'ordine {x}.",
  'Missing optional dependencies: {x}': 'Dipendenze opzionali mancanti: {x}',
  'Module denied by entitlement stub: {x}':
    'Modulo negato dallo stub dei diritti: {x}',
  'Module disabled: {x}': 'Modulo disattivato: {x}',
  'Module not ENABLED for company': 'Modulo non ENABLED per la società',
  'Module not in entitlement allow-list: {x}':
    'Modulo non presente nella allow-list dei diritti: {x}',
  'Module not in process catalog':
    'Modulo non presente nel catalogo dei processi',
  'moduleKey, name and eventPattern are required':
    'moduleKey, name ed eventPattern sono obbligatori',
  'moqDefault must be >= 0.': 'moqDefault deve essere >= 0.',
  'Mot de passe : {x} caractères minimum.': 'Password: minimo {x} caratteri.',
  'Motif is required for RH events.':
    'La motivazione è obbligatoria per gli eventi RH.',
  'Mouvement caisses client introuvable.':
    'Movimento di cassa cliente non trovato.',
  'Multipart field "file" is required.':
    'Il campo multipart "file" è obbligatorio.',
  'negative RAS amount': 'importo RAS negativo',
  'NEVER requires source EXEMPTION, MANUAL_OVERRIDE or CLIENT_OVERRIDE.':
    'NEVER richiede la sorgente EXEMPTION, MANUAL_OVERRIDE o CLIENT_OVERRIDE.',
  'No <STMTTRN> transactions found.': 'Nessuna transazione <STMTTRN> trovata.',
  'no active journal': 'nessun giornale attivo',
  'No active tax rate for this code on the given date.':
    'Nessuna aliquota attiva per questo codice alla data indicata.',
  'No active warehouse available for orders.':
    'Nessun magazzino attivo disponibile per gli ordini.',
  'No agreed or prior price for this product — ask your ADV.':
    'Nessun prezzo concordato o precedente per questo prodotto — chiedi al tuo ADV.',
  'No allocation lines to apply.': 'Nessuna riga di allocazione da applicare.',
  'No cost rollup found for this product.':
    'Nessun rollup dei costi trovato per questo prodotto.',
  'no fiscal period covering entry date':
    'nessun periodo fiscale che copra la data di registrazione',
  'No folders selected.': 'Nessuna cartella selezionata.',
  'No invoice line for product {x}.':
    'Nessuna riga fattura per il prodotto {x}.',
  'No ISSUED invoice linked to this shipment.':
    'Nessuna fattura ISSUED collegata a questa spedizione.',
  'No license is configured on this instance.':
    'Nessuna licenza è configurata su questa istanza.',
  'No LOCAL_FS destination.': 'Nessuna destinazione LOCAL_FS.',
  'No N-1 snapshot on this plan (applied before D300 or empty).':
    'Nessuno snapshot N-1 su questo piano (applicato prima di D300 o vuoto).',
  'No Plan C handler registered': 'Nessun handler Plan C registrato',
  'no posted AP bill GL to reverse':
    'nessuna scrittura contabile di fattura AP registrata da stornare',
  'no posted invoice GL to reverse':
    'nessuna registrazione contabile di fattura registrata da stornare',
  'no posted payment GL to reverse':
    'nessuna registrazione GL di pagamento da stornare',
  'No scenario mapped for finding {x}':
    'Nessuno scenario associato al rilievo {x}',
  'No suggestion for this event context.':
    'Nessun suggerimento per questo contesto di evento.',
  NO_TEMPLATE: 'NO_TEMPLATE',
  'non-finite amount': 'importo non finito',
  'non-positive amount': 'importo non positivo',
  'Not an OFX statement (missing <OFX> / <STMTTRN>).':
    'Non è un estratto conto OFX (manca <OFX> / <STMTTRN>).',
  'Not enough PPE stock for this issue.':
    'Scorte DPI insufficienti per questo scarico.',
  'Numbering series not found for {x}/{x}.':
    'Serie di numerazione non trovata per {x}/{x}.',
  'Object storage is not available.':
    'Lo storage degli oggetti non è disponibile.',
  'odometerKm cannot be lower than the {x} reading.':
    'odometerKm non può essere inferiore alla lettura {x}.',
  'odometerKm must be >= 0.': 'odometerKm deve essere >= 0.',
  'One or more accounts not found.': 'Uno o più conti non trovati.',
  'One or more folders failed validation.':
    'Una o più cartelle non hanno superato la validazione.',
  'One or more products not found.': 'Uno o più prodotti non trovati.',
  'Only ACTIVE contracts can be edited.':
    'Solo i contratti ACTIVE possono essere modificati.',
  'Only ACTIVE employees can receive equipment.':
    'Solo i dipendenti ACTIVE possono ricevere attrezzature.',
  'Only active employees can request an advance.':
    'Solo i dipendenti attivi possono richiedere un anticipo.',
  'Only an issued invoice can be posted to accounting.':
    'Solo una fattura emessa può essere registrata in contabilità.',
  'Only APPROVED advances can be disbursed.':
    'Solo gli anticipi APPROVED possono essere erogati.',
  'Only confirmed orders can be shipped.':
    'Solo gli ordini confermati possono essere spediti.',
  'Only CONFIRMED transfer orders can export SEPA / pain.001.':
    'Solo gli ordini di bonifico CONFIRMED possono esportare SEPA / pain.001.',
  'Only DELIVERED shipments can be returned.':
    'Solo le spedizioni DELIVERED possono essere rese.',
  'Only DRAFT AP bills can be posted.':
    'Solo le fatture AP in stato DRAFT possono essere registrate.',
  'Only draft credit notes can be cancelled in V0.':
    'In V0 possono essere annullate solo le note di credito in bozza.',
  'Only DRAFT entries can be posted.':
    'Solo le registrazioni DRAFT possono essere contabilizzate.',
  'Only draft invoices can be updated.':
    'Solo le fatture in bozza possono essere aggiornate.',
  'Only draft orders can be confirmed.':
    'Solo gli ordini in bozza possono essere confermati.',
  'Only draft orders can be updated.':
    'Solo gli ordini in bozza possono essere aggiornati.',
  'Only DRAFT POs can be edited.':
    'Solo i PO in stato DRAFT possono essere modificati.',
  'Only draft products can be activated.':
    'Possono essere attivati solo i prodotti in bozza.',
  'Only draft quotes can be sent.':
    'Solo i preventivi in bozza possono essere inviati.',
  'Only draft quotes can be updated.':
    'Solo i preventivi in bozza possono essere aggiornati.',
  'Only DRAFT receipts can be edited.':
    'Solo le ricevute DRAFT possono essere modificate.',
  'Only DRAFT receipts can be posted.':
    'Solo le entrate merci DRAFT possono essere registrate.',
  'Only draft RMAs can be cancelled.':
    'Solo gli RMA in bozza possono essere annullati.',
  'Only draft RMAs can be posted.':
    'Possono essere registrate solo le RMA in bozza.',
  'Only draft RMAs can be updated.':
    'Solo gli RMA in bozza possono essere aggiornati.',
  'Only DRAFT transfer orders can be cancelled.':
    'Solo i trasferimenti DRAFT possono essere annullati.',
  'Only DRAFT transfer orders can be confirmed.':
    'Solo gli ordini di bonifico DRAFT possono essere confermati.',
  'Only DRAFT worksheets can be prepared.':
    'Solo i fogli di lavoro DRAFT possono essere preparati.',
  'Only ignored debit lines can post bank fees.':
    'Solo le righe di debito ignorate possono registrare spese bancarie.',
  'Only ISSUED equipment can be marked as lost.':
    'Solo le attrezzature ISSUED possono essere contrassegnate come smarrite.',
  'Only ISSUED equipment can be returned.':
    'Solo le attrezzature ISSUED possono essere restituite.',
  'Only OPEN or APPROVED suggestions can be converted.':
    'Solo i suggerimenti OPEN o APPROVED possono essere convertiti.',
  'Only OPEN promises can be cancelled.':
    'Solo le promesse OPEN possono essere annullate.',
  'Only OPEN suggestions can be {x}.':
    'Solo le proposte OPEN possono essere {x}.',
  'Only pending restore requests can be cancelled (got {x}).':
    'Solo le richieste di ripristino in sospeso possono essere annullate (ricevuto {x}).',
  'Only PLANNED work orders can be released.':
    'Solo gli ordini di lavoro PLANNED possono essere rilasciati.',
  'Only POSTED AP bills can be linked to a disbursement.':
    'Solo le fatture passive POSTED possono essere collegate a un esborso.',
  'Only POSTED AP disbursements can be matched.':
    'Solo gli esborsi fornitore POSTED possono essere abbinati.',
  'Only POSTED entries can be reversed.':
    'Solo le registrazioni POSTED possono essere stornate.',
  'Only posted payments can be allocated.':
    'Solo i pagamenti registrati possono essere allocati.',
  'Only POSTED payments can be matched.':
    'Solo i pagamenti POSTED possono essere abbinati.',
  'Only POSTED payments can be reversed.':
    'Solo i pagamenti POSTED possono essere stornati.',
  'Only PREPARED worksheets can be weighed.':
    'Solo i fogli di lavoro PREPARED possono essere pesati.',
  'Only READY or ASSIGNED shipments can be dispatched.':
    'Solo le spedizioni READY o ASSIGNED possono essere inviate.',
  'Only REQUESTED absences can be cancelled.':
    'Solo le assenze REQUESTED possono essere annullate.',
  'Only REQUESTED absences can be decided.':
    'Solo le assenze REQUESTED possono essere decise.',
  'Only REQUESTED advances can be approved.':
    'Solo gli anticipi REQUESTED possono essere approvati.',
  'Only REQUESTED advances can be rejected.':
    'Solo gli anticipi REQUESTED possono essere rifiutati.',
  'Only REQUESTED or APPROVED advances can be cancelled.':
    'Solo gli anticipi REQUESTED o APPROVED possono essere annullati.',
  'Only sent quotes can be converted (or already converted).':
    'Solo i preventivi inviati possono essere convertiti (o già convertiti).',
  'Only SUBMITTED declarations can be cancelled.':
    'Solo le dichiarazioni SUBMITTED possono essere annullate.',
  'Only SUBMITTED declarations can be reviewed.':
    'Solo le dichiarazioni SUBMITTED possono essere esaminate.',
  'Only SUGGESTED or PENDING_APPROVAL runs can be reviewed.':
    'Solo le esecuzioni SUGGESTED o PENDING_APPROVAL possono essere revisionate.',
  'Only the requester or a manager can cancel.':
    'Solo il richiedente o un responsabile può annullare.',
  'Only VERIFIED backups can be locked (got {x}).':
    'Solo i backup VERIFIED possono essere bloccati (ricevuto {x}).',
  'Only VERIFIED/LOCKED restorable backups can be restored (got {x}).':
    'Solo i backup ripristinabili VERIFIED/LOCKED possono essere ripristinati (ricevuto {x}).',
  'Only WEIGHED worksheets can be controlled.':
    'Solo i fogli di lavoro WEIGHED possono essere controllati.',
  'Open item is already closed.': 'La partita aperta è già chiusa.',
  'Open item missing after invoice issue.':
    "Partita aperta mancante dopo l'emissione della fattura.",
  'Open item must be OPEN or PARTIAL.':
    'La partita aperta deve essere OPEN o PARTIAL.',
  'Open item not found.': 'Partita aperta non trovata.',
  'Order {x} is not assigned to you.': "L'ordine {x} non ti è assegnato.",
  'Order {x} not found.': 'Ordine {x} non trovato.',
  'Order cannot be cancelled.': "L'ordine non può essere annullato.",
  'Order changed concurrently — reload.':
    "L'ordine è cambiato nel frattempo — ricarica.",
  'Order has no lines.': "L'ordine non ha righe.",
  'Order has no remaining qty to deliver.':
    "L'ordine non ha quantità residue da consegnare.",
  'Order line not on shipment order.':
    "Riga d'ordine non presente nell'ordine di spedizione.",
  'Order not found for link.': 'Ordine non trovato per il collegamento.',
  'Order not found.': 'Ordine non trovato.',
  'Order status changed during confirm.':
    "Lo stato dell'ordine è cambiato durante la conferma.",
  'Order status is {x}.': "Lo stato dell'ordine è {x}.",
  'Order with delivered quantity cannot be cancelled.':
    'Un ordine con quantità consegnata non può essere annullato.',
  'ORDER_REVIEW_HINT cannot pair with TAX_TEJ_PACK_PREPARED.':
    'ORDER_REVIEW_HINT non può essere abbinato a TAX_TEJ_PACK_PREPARED.',
  'ORDER_REVIEW_HINT requires SALES_DRAFT_ORDER_STALE trigger.':
    'ORDER_REVIEW_HINT richiede il trigger SALES_DRAFT_ORDER_STALE.',
  'outputQty must be positive.': 'outputQty deve essere positivo.',
  'packDate must be YYYY-MM-DD.':
    'packDate deve essere nel formato YYYY-MM-DD.',
  'Pairing code already used.': 'Codice di abbinamento già utilizzato.',
  'Pairing code invalid or expired.':
    'Codice di abbinamento non valido o scaduto.',
  'Pairing requires an AUTHORITY browser session.':
    "L'abbinamento richiede una sessione browser AUTHORITY.",
  'Party is not a customer party.': 'Il soggetto non è un cliente.',
  'Party is not a supplier party.': 'Il soggetto non è un fornitore.',
  'Party not found.': 'Soggetto non trovato.',
  'Path is not inside an admin-allowed root.':
    'Il percorso non si trova in una radice consentita agli amministratori.',
  'payloadKg exceeds vehicle capacityKg.':
    'payloadKg supera il capacityKg del veicolo.',
  'payloadKg must be >= 0.': 'payloadKg deve essere >= 0.',
  'Payment already matched to a bank line.':
    'Il pagamento è già abbinato a una riga bancaria.',
  'Payment amount does not match statement line.':
    "L'importo del pagamento non corrisponde alla riga dell'estratto conto.",
  'Payment currency must match the AP bill currency.':
    'La valuta del pagamento deve corrispondere alla valuta della fattura AP.',
  'Payment declaration not found.': 'Dichiarazione di pagamento non trovata.',
  'Payment gross amount exceeds the AP bill remaining balance.':
    "L'importo lordo del pagamento supera il saldo residuo della fattura passiva.",
  'Payment has no unallocated amount.':
    'Il pagamento non ha importi non allocati.',
  'Payment not allocatable.': 'Pagamento non allocabile.',
  'Payment not found.': 'Pagamento non trovato.',
  'PDF generation is limited to ACTIVE contracts.':
    'La generazione PDF è limitata ai contratti ACTIVE.',
  'PDF is available for DRAFT, SENT, or ACCEPTED quotes only.':
    'Il PDF è disponibile solo per i preventivi DRAFT, SENT o ACCEPTED.',
  'PDF is available for ISSUED invoices only.':
    'Il PDF è disponibile solo per le fatture ISSUED.',
  'periodLabel is required (max 64).': 'periodLabel è obbligatorio (max 64).',
  'periodYm must be YYYY-MM.': 'periodYm deve essere nel formato YYYY-MM.',
  'Permanent BLOCKED (REP-MODULE-BINARY-REPLACE-BLOCKED).':
    'BLOCKED permanente (REP-MODULE-BINARY-REPLACE-BLOCKED).',
  'Permanent BLOCKED (REP-SOURCE-REWRITE-BLOCKED).':
    'BLOCKED permanente (REP-SOURCE-REWRITE-BLOCKED).',
  'Permanent BLOCKED via Reset scopes.':
    'BLOCKED permanente tramite gli scope Reset.',
  pg_pool_pressure: 'pg_pool_pressure',
  'Photo must be an INTERNAL image linked to this employee.':
    "La foto deve essere un'immagine INTERNAL collegata a questo dipendente.",
  'Photo must be JPEG, PNG, WebP or GIF.':
    'La foto deve essere JPEG, PNG, WebP o GIF.',
  'Photo trop volumineuse (max 2 Mo).': 'Foto troppo grande (max 2 MB).',
  'Plan cannot be applied from {x}.':
    'Il piano non può essere applicato da {x}.',
  'Plan cannot be rejected from {x}.':
    'Il piano non può essere rifiutato a partire da {x}.',
  'Plan exceeds unallocated amount.': "Il piano supera l'importo non allocato.",
  'Plan has no patches to apply.': 'Il piano non ha patch da applicare.',
  'Plan must be APPLIED to rollback (got {x}).':
    'Il piano deve essere APPLIED per eseguire il rollback (ricevuto {x}).',
  'plannedQty must be positive.': 'plannedQty deve essere positivo.',
  'Plate already exists for this company.':
    'La targa esiste già per questa azienda.',
  'PO line not found: {x}': 'Riga PO non trovata: {x}',
  'PO requires at least one line.':
    "L'ordine di acquisto richiede almeno una riga.",
  'Portal membership not found.': 'Appartenenza al portale non trovata.',
  'Portal upload requires a CLAIM link.':
    'Il caricamento dal portale richiede un link CLAIM.',
  'Portals module is disabled for this company.':
    'Il modulo Portali è disattivato per questa azienda.',
  'Post conflict — retry.': 'Conflitto di registrazione — riprova.',
  'Post-restore health check failed.':
    'Controllo di integrità dopo il ripristino non riuscito.',
  'Posting requires active accounts in this company.':
    'La contabilizzazione richiede conti attivi in questa azienda.',
  'Posting requires an active journal in this company.':
    'La registrazione richiede un giornale attivo in questa società.',
  'PPE discharge PDF unavailable.': 'PDF di dismissione PPE non disponibile.',
  'PPE issue not found.': 'Emissione PPE non trovata.',
  'PPE item code already exists for this company.':
    'Il codice articolo PPE esiste già per questa azienda.',
  'PPE item code and name are required.':
    "Il codice e il nome dell'articolo PPE sono obbligatori.",
  'PPE item is inactive.': "L'articolo DPI è inattivo.",
  'PPE item not found.': 'Elemento PPE non trovato.',
  'Préférences invalides : enregistrez-les à nouveau.':
    'Preferenze non valide: salvale di nuovo.',
  'PREPARE_DUNNING_HINT cannot pair with TAX_TEJ_PACK_PREPARED.':
    'PREPARE_DUNNING_HINT non può essere abbinato a TAX_TEJ_PACK_PREPARED.',
  'PREPARE_DUNNING_HINT requires FINANCE_OVERDUE_OPEN_ITEMS trigger.':
    'PREPARE_DUNNING_HINT richiede il trigger FINANCE_OVERDUE_OPEN_ITEMS.',
  'Print template code already exists for this kind.':
    'Esiste già un codice modello di stampa per questo tipo.',
  'Print template code is required.':
    'Il codice del modello di stampa è obbligatorio.',
  'Print template name is required.':
    'Il nome del modello di stampa è obbligatorio.',
  'Print template not found or inactive.':
    'Template di stampa non trovato o inattivo.',
  'Print template not found.': 'Modello di stampa non trovato.',
  'Product not found for this line.': 'Prodotto non trovato per questa riga.',
  'Product not found or inactive.': 'Prodotto non trovato o inattivo.',
  'Product was modified by another request.':
    "Il prodotto è stato modificato da un'altra richiesta.",
  'PRODUCTION_NEED_HINT requires SALES_ORDER_CONFIRMED trigger.':
    'PRODUCTION_NEED_HINT richiede il trigger SALES_ORDER_CONFIRMED.',
  'Profile is disabled.': 'Il profilo è disattivato.',
  'Promise amount exceeds open amount.':
    "L'importo promesso supera l'importo aperto.",
  'Promise not found.': 'Promessa non trovata.',
  'Provide displayName, locale, timezone, avatarUrl, and/or password.':
    'Fornisci displayName, locale, timezone, avatarUrl e/o password.',
  'Provide exactly one of paymentId, instrumentId, or apPaymentId.':
    'Indica esattamente uno tra paymentId, instrumentId e apPaymentId.',
  'Provide lines or a positive amountTotal.':
    'Fornisci righe o un amountTotal positivo.',
  'Provide lines or copyFull:true.': 'Fornisci le righe oppure copyFull:true.',
  'Purchase order not found.': 'Ordine di acquisto non trovato.',
  'Qty exceeds remaining ordered qty for PO line {x}.':
    'La quantità supera la quantità ordinata residua della riga PO {x}.',
  'qty must be positive.': 'qty deve essere positivo.',
  'qtyDelta must be non-zero.': 'qtyDelta deve essere diverso da zero.',
  'qtyOrdered must be > 0.': 'qtyOrdered deve essere > 0.',
  'Quantity must be a finite number.':
    'La quantità deve essere un numero finito.',
  'Quantity must be positive.': 'La quantità deve essere positiva.',
  'Quote cannot be cancelled in its current status.':
    'Il preventivo non può essere annullato nello stato attuale.',
  'Quote changed concurrently — reload.':
    'Preventivo modificato in parallelo — ricarica.',
  'Quote has no lines.': 'Il preventivo non ha righe.',
  'Quote has no warehouse — set warehouse before convert.':
    'Il preventivo non ha un magazzino — imposta il magazzino prima della conversione.',
  'Quote not found for link.': 'Preventivo non trovato per il collegamento.',
  'Quote not found.': 'Preventivo non trovato.',
  'Raccourcis invalides : enregistrez-les à nouveau.':
    'Scorciatoie non valide: salvale di nuovo.',
  ram_pressure: 'ram_pressure',
  'RAS withholding would leave a non-positive net disbursement.':
    "La ritenuta RAS renderebbe l'esborso netto non positivo.",
  'rateBps must be between 0 and 10000.':
    'rateBps deve essere compreso tra 0 e 10000.',
  'Receipt not found.': 'Ricevuta non trovata.',
  'Receipt requires at least one line.':
    "L'entrata merci richiede almeno una riga.",
  'Réception {x} / PO {x}': 'Ricezione {x} / PO {x}',
  'Recipe is already active.': 'La ricetta è già attiva.',
  'Recipe not found.': 'Ricetta non trovata.',
  'Recommendation is {x}': 'La raccomandazione è {x}',
  'Recommendation not found': 'Raccomandazione non trovata',
  'Redis is not configured': 'Redis non è configurato',
  'Redis reconnect failed — PING did not return PONG':
    'Riconnessione a Redis non riuscita — PING non ha restituito PONG',
  'refType/refId required to pick or consume lots (prevents double FEFO).':
    'refType/refId obbligatori per prelevare o consumare i lotti (evita il doppio FEFO).',
  'Rejected/cancelled instruments cannot be matched.':
    'Gli strumenti rifiutati/annullati non possono essere abbinati.',
  'rejectReason is required when recording REJECTED.':
    'rejectReason è obbligatorio quando si registra REJECTED.',
  'Remove STUB_UNTIL_EXPERT from lawRef/notes — accountant must replace demo stubs with a real legal reference.':
    'Rimuovi STUB_UNTIL_EXPERT da lawRef/notes — il commercialista deve sostituire gli stub demo con un riferimento legale reale.',
  'Repair applied but verification failed for {x}':
    'Riparazione applicata ma verifica non riuscita per {x}',
  'Repair execution not found: {x}':
    'Esecuzione della riparazione non trovata: {x}',
  'requestedDate is required by company settings.':
    "requestedDate è obbligatorio in base alle impostazioni dell'azienda.",
  'Required dependencies not ENABLED: {x}':
    'Dipendenze obbligatorie non ENABLED: {x}',
  "Reset scope '{x}' is BLOCKED": "L'ambito di reset '{x}' è BLOCKED",
  "Reset scope '{x}' risk={x} cannot execute (SAFE|LOW only). Preview only.":
    "Il reset con ambito '{x}' risk={x} non può essere eseguito (solo SAFE|LOW). Solo anteprima.",
  'Reset scope {x} is BLOCKED for destructive execute':
    "L'ambito di reset {x} è BLOCKED per l'esecuzione distruttiva",
  'Restore BLOCKED: artifact is not installable (restorable:false).':
    "Ripristino BLOCKED: l'artefatto non è installabile (restorable:false).",
  'Restore request is not awaiting second approval (got {x}).':
    'La richiesta di ripristino non è in attesa della seconda approvazione (ricevuto {x}).',
  'Restore request must be DRY_VALIDATED before apply (got {x}).':
    "La richiesta di ripristino deve essere DRY_VALIDATED prima dell'applicazione (ricevuto {x}).",
  'Restore request not found.': 'Richiesta di ripristino non trovata.',
  'Restore request was already applied.':
    'La richiesta di restore è già stata applicata.',
  'result must be ACCEPTED or REJECTED.':
    'result deve essere ACCEPTED o REJECTED.',
  'Retour {x}': 'Reso {x}',
  'Retour fournisseur {x} / PO {x}': 'Reso fornitore {x} / PO {x}',
  'Retour grand format supérieur au solde client ({x}).':
    'Reso grande formato superiore al saldo cliente ({x}).',
  'Retour petit format supérieur au solde client ({x}).':
    'Reso piccolo formato superiore al saldo cliente ({x}).',
  'Return qty exceeds remaining delivered for line (max {x}).':
    'La quantità resa supera il consegnato residuo per la riga (max {x}).',
  'reverse failed': 'storno non riuscito',
  'reverse issue': 'storno emissione',
  'RMA {x} restock': 'Rifornimento RMA {x}',
  'RMA changed concurrently — reload.':
    "L'RMA è cambiato nel frattempo — ricarica.",
  'RMA has no lines.': "L'RMA non ha righe.",
  'RMA not found.': 'RMA non trovato.',
  'role or status is required.': 'role o status è obbligatorio.',
  'roleCode is required when level=ROLE.':
    'roleCode è obbligatorio quando level=ROLE.',
  'Rollback BLOCKED for execution {x}: snapshot refs are metadata-only. Use future SOC Recovery (signed artifact + DB backup), never GitHub reinstall.':
    "Rollback BLOCKED per l'esecuzione {x}: i riferimenti allo snapshot sono solo metadati. In futuro usa SOC Recovery (artefatto firmato + backup DB), mai la reinstallazione da GitHub.",
  'Round can only be attached on READY or ASSIGNED shipments.':
    'Puoi associare un giro solo alle spedizioni READY o ASSIGNED.',
  'Round includes perishable products — vehicle must be cold.':
    'Il giro include prodotti deperibili — il veicolo deve essere refrigerato.',
  'Round not found.': 'Round non trovato.',
  'Rule cycle detected: {x}': 'Rilevato un ciclo di regole: {x}',
  'Rule not found: {x}': 'Regola non trovata: {x}',
  'Sales order for shipment not found.':
    'Ordine di vendita della spedizione non trovato.',
  'Sales order not found for customer.':
    'Ordine di vendita non trovato per il cliente.',
  'Sales order not found.': 'Ordine di vendita non trovato.',
  'SALES_ORDER_CONFIRMED pairs with PRODUCTION_NEED_HINT or NOTIFY only.':
    'SALES_ORDER_CONFIRMED si abbina solo a PRODUCTION_NEED_HINT o NOTIFY.',
  'Salubrita Word template missing on server.':
    'Modello Word Salubrita mancante sul server.',
  'Scan failed: {x}': 'Scansione non riuscita: {x}',
  'Scenario {x} has no allowlisted executor — diagnose/plan only':
    'Lo scenario {x} non ha un executor in allow-list — solo diagnosi/pianificazione',
  'Scenario {x} risk={x} is plan/dry-run only (SAFE|LOW required for execute)':
    "Lo scenario {x} risk={x} è solo piano/dry-run (SAFE|LOW richiesto per l'esecuzione)",
  'Section de relevé invalide : {x} (attendu : MOUVEMENTS ou INVOICES).':
    "Sezione dell'estratto conto non valida: {x} (atteso: MOUVEMENTS o INVOICES).",
  "Session environment '{x}' does not match host '{x}'.":
    "L'ambiente della sessione '{x}' non corrisponde all'host '{x}'.",
  'Session not found.': 'Sessione non trovata.',
  'Session password is required for live repair execute.':
    "La password di sessione è obbligatoria per l'esecuzione della riparazione live.",
  'Session password is required for reset execute.':
    'La password di sessione è obbligatoria per eseguire il reset.',
  'Session password is required to apply restore.':
    'La password di sessione è obbligatoria per applicare il ripristino.',
  'Session password is required to approve restore.':
    'La password di sessione è obbligatoria per approvare il ripristino.',
  'Session password is required to request restore.':
    'La password della sessione è obbligatoria per richiedere il restore.',
  'Setting {x} could not be resolved.':
    "Impossibile risolvere l'impostazione {x}.",
  'Settings cannot override permission keys.':
    'Le impostazioni non possono sovrascrivere le chiavi di autorizzazione.',
  'Seul un écart en attente d’approbation peut être approuvé.':
    'Solo uno scostamento in attesa di approvazione può essere approvato.',
  'Seuls les comptes Invité peuvent être renvoyés.':
    'Solo gli account Ospite possono ricevere un nuovo invito.',
  'shelfLifeDays must be a positive integer (ex. 7, 30, 60).':
    'shelfLifeDays deve essere un numero intero positivo (es. 7, 30, 60).',
  'Shipment cannot be completed from current status.':
    'La spedizione non può essere completata dallo stato attuale.',
  'Shipment cannot be failed from current status.':
    'La spedizione non può essere impostata come fallita dallo stato attuale.',
  'Shipment not found for link.': 'Spedizione non trovata per il collegamento.',
  'Shipment not found.': 'Spedizione non trovata.',
  'Shipment status changed during complete.':
    'Lo stato della spedizione è cambiato durante il completamento.',
  'Shipment status changed during fail.':
    'Lo stato della spedizione è cambiato durante il fallimento.',
  'shipmentId does not belong to the given orderId.':
    "shipmentId non appartiene all'orderId indicato.",
  'Signal not found': 'Segnale non trovato',
  'Site access denied for this user assignment.':
    'Accesso al sito negato per questa assegnazione utente.',
  'Site code already exists for this company.':
    'Esiste già un codice sede per questa azienda.',
  'Site limit reached ({x}).': 'Limite di siti raggiunto ({x}).',
  'Site must belong to this company.':
    'Il sito deve appartenere a questa società.',
  'Site not found for this company.': 'Sede non trovata per questa azienda.',
  'siteId (tenancy) is required when level=SITE.':
    'siteId (tenancy) è obbligatorio quando level=SITE.',
  'SKU already exists for this company.':
    'Lo SKU esiste già per questa azienda.',
  'SMTP non configuré : renseignez les paramètres email dans les Préférences.':
    'SMTP non configurato: inserisci i parametri email nelle Preferenze.',
  'SMTP non configuré (Préférences → Envois).':
    'SMTP non configurato (Preferenze → Invii).',
  'SMTP non configuré. Renseignez host (et auth) dans Envois, puis Enregistrer.':
    'SMTP non configurato. Inserisci host (e auth) in Invii, poi Salva.',
  'Snapshot restore is BLOCKED: metadata-only bookmarks cannot reinstall code or DB. Use future SOC Recovery with signed artifacts.':
    'Il restore dello snapshot è BLOCCATO: i bookmark di soli metadati non possono reinstallare codice o DB. Usa il futuro SOC Recovery con artefatti firmati.',
  'Solde {x} TND ≥ limite {x} TND.': 'Saldo {x} TND ≥ limite {x} TND.',
  'Solde à {x} % de la limite ({x} / {x} TND).':
    'Saldo al {x} % del limite ({x} / {x} TND).',
  'Soldes nuls — rien à reporter.': 'Saldi a zero — nulla da riportare.',
  'Source invoice must be ISSUED.': 'La fattura di origine deve essere ISSUED.',
  'Source invoice not found.': 'Fattura di origine non trovata.',
  'Source order has no lines to reorder.':
    "L'ordine di origine non ha righe da riordinare.",
  'Specific folder backup is disabled. Enable in Préférences → Sauvegarde.':
    'Il backup delle cartelle specifiche è disattivato. Abilitalo in Preferenze → Backup.',
  'Stalled job requeued by watchdog':
    'Job bloccato rimesso in coda dal watchdog',
  'Stalled job without idempotency key':
    'Job bloccato senza chiave di idempotenza',
  'Statement line already matched.':
    "La riga dell'estratto conto è già abbinata.",
  'Statement line amount must be non-zero.':
    "L'importo della riga dell'estratto conto deve essere diverso da zero.",
  'Statement line is not matched.':
    "La riga dell'estratto conto non è abbinata.",
  'Statement line not found.': "Riga dell'estratto conto non trovata.",
  'Statement spans several currencies ({x}) — filter or convert first.':
    "L'estratto conto copre più valute ({x}) — filtra o converti prima.",
  'Stock balance changed concurrently — retry.':
    'Giacenza modificata in parallelo — riprova.',
  'Stock policy not found.': 'Politica di stock non trovata.',
  'Stock quantities cannot be negative.':
    'Le quantità di magazzino non possono essere negative.',
  'subject and description are required.':
    'subject e description sono obbligatori.',
  'Suggestion not found.': 'Proposta non trovata.',
  'Suivez vos commandes, livraisons, factures, créances et pièces partagées.':
    'Segui i tuoi ordini, consegne, fatture, crediti e documenti condivisi.',
  'Super Admin MFA is not enrolled.': "L'MFA del Super Admin non è attivata.",
  'Super Admin MFA verification required.':
    'Richiesta la verifica MFA del Super Admin.',
  'Supplement code already exists': 'Il codice supplemento esiste già',
  'Supplement not found': 'Supplemento non trovato',
  'Supplier code already exists.': 'Il codice fornitore esiste già.',
  'Supplier is {x}; PO creation is blocked.':
    'Il fornitore è {x}; la creazione del PO è bloccata.',
  'Supply-chain / drift — permanent BLOCKED (REP-CODE-GITHUB-REINSTALL-BLOCKED).':
    'Catena di fornitura / drift — BLOCKED permanente (REP-CODE-GITHUB-REINSTALL-BLOCKED).',
  'Tax catalog missing EXO code — seed Tunisia VAT catalog.':
    'Catalogo fiscale senza codice EXO — inizializza il catalogo IVA Tunisia.',
  'Tax rate not found.': 'Aliquota fiscale non trovata.',
  'TEJ local export not found.': 'Esportazione locale TEJ non trovata.',
  'TEJ Prefs must be VALIDATED before generating a local draft. No invented params.':
    'Le preferenze TEJ devono essere VALIDATED prima di generare una bozza locale. Nessun parametro inventato.',
  'Tej result requires TRANSMITTED (got {x}).':
    'Il risultato Tej richiede TRANSMITTED (ricevuto {x}).',
  'TEJ_IMPORT_HINT requires TAX_TEJ_PACK_PREPARED trigger.':
    'TEJ_IMPORT_HINT richiede il trigger TAX_TEJ_PACK_PREPARED.',
  'Template not found': 'Modello non trovato',
  'The cash disbursement is not confirmed yet.':
    "L'esborso di cassa non è ancora confermato.",
  'This expertise slot is read-only (use Tax Engine for TVA).':
    'Questo slot expertise è in sola lettura (usa Tax Engine per TVA).',
  'Thunder module hooks registry alive':
    'Registro degli hook del modulo Thunder attivo',
  'title is required.': 'title è obbligatorio.',
  'Title is required.': 'Il titolo è obbligatorio.',
  'Tournée introuvable.': 'Giro non trovato.',
  'Transfer order not found.': 'Ordine di trasferimento non trovato.',
  'Typed confirmation {x} is required to apply restore.':
    'Per applicare il restore è necessaria la conferma digitata {x}.',
  'Typed confirmation CONFIRM is required for reset execute.':
    'La conferma digitata CONFIRM è obbligatoria per eseguire il reset.',
  'Un bénéficiaire est requis (fournisseur, employé, client ou nom libre).':
    'È richiesto un beneficiario (fornitore, dipendente, cliente o nome libero).',
  'Un client est requis pour comptabiliser l’encaissement.':
    "Serve un cliente per contabilizzare l'incasso.",
  'Un livreur est requis pour un encaissement remis par un livreur.':
    'È richiesto un corriere per un incasso consegnato da un corriere.',
  'Une facture annulée ne peut pas recevoir de pesée.':
    'Una fattura annullata non può ricevere una pesatura.',
  'unitPriceHt must be a non-negative number.':
    'unitPriceHt deve essere un numero non negativo.',
  'Unknown job type: {x}': 'Tipo di job sconosciuto: {x}',
  'Unknown label value(s): {x}': 'Valori etichetta sconosciuti: {x}',
  'Unknown module: {x}': 'Modulo sconosciuto: {x}',
  'Unknown or disabled reference {x}/{x}.':
    'Riferimento sconosciuto o disattivato {x}/{x}.',
  'Unknown or non-writable setting key: {x}.':
    'Chiave di impostazione sconosciuta o non modificabile: {x}.',
  'Unknown order line {x}.': 'Riga ordine {x} sconosciuta.',
  'Unknown product line(s) for order {x}.':
    "Righe prodotto sconosciute per l'ordine {x}.",
  'Unknown reset scope: {x}': 'Ambito di reset sconosciuto: {x}',
  'Unknown role: {x}': 'Ruolo sconosciuto: {x}',
  'Unknown scan depth: {x}': 'Profondità di scansione sconosciuta: {x}',
  'Unknown scenario: {x}': 'Scenario sconosciuto: {x}',
  'Unknown signature: {x}': 'Firma sconosciuta: {x}',
  'Unmatch before ignoring.': "Rimuovi l'abbinamento prima di ignorare.",
  'Unsupported dump mode for live apply: {x}':
    "Modalità dump non supportata per l'applicazione live: {x}",
  'URL photo : uniquement https://…': 'URL foto: solo https://…',
  'User already assigned to this company.':
    'Utente già assegnato a questa azienda.',
  'User already has an active portal membership for this customer.':
    "L'utente ha già un'appartenenza attiva al portale per questo cliente.",
  'User already linked to employee {x}.':
    "L'utente è già collegato al dipendente {x}.",
  'User limit reached ({x}).': 'Limite utenti raggiunto ({x}).',
  'User must be an Identity account assigned to this company.':
    "L'utente deve essere un account Identity assegnato a questa azienda.",
  'User not found in this company.': 'Utente non trovato in questa azienda.',
  'valueLabel and lawRef are required — never invent rates.':
    'valueLabel e lawRef sono obbligatori — non inventare mai le aliquote.',
  'VAT code required (or pick a product with default / stub TVA19).':
    'Codice IVA obbligatorio (oppure scegli un prodotto con default / stub TVA19).',
  'VAT code required (or stub TVA19).':
    'Codice IVA obbligatorio (o stub TVA19).',
  'VAT tax code is not applicable for this AP line.':
    'Il codice IVA non è applicabile a questa riga AP.',
  'VAT tax code is not applicable for this line.':
    'Il codice IVA non è applicabile per questa riga.',
  'Vehicle code already exists for this company.':
    'Esiste già un codice veicolo per questa azienda.',
  'Vehicle must be ACTIVE to assign.':
    "Il veicolo deve essere ACTIVE per l'assegnazione.",
  'Vehicle not found.': 'Veicolo non trovato.',
  'Vehicle version conflict.': 'Conflitto di versione del veicolo.',
  'Véhicule actif introuvable.': 'Veicolo attivo non trovato.',
  'vendorName is required (or link a POSTED AP bill).':
    'vendorName è obbligatorio (oppure collega una fattura AP POSTED).',
  'vendorName is required (or link a supplier).':
    'vendorName è obbligatorio (oppure collega un fornitore).',
  'Version conflict.': 'Conflitto di versione.',
  'WA inbox message not found.':
    'Messaggio non trovato nella posta in arrivo WA.',
  'Warehouse code already exists for this company.':
    'Il codice magazzino esiste già per questa azienda.',
  'Warehouse not found.': 'Magazzino non trovato.',
  'webhook.echo stub registered (no ingress yet)':
    'stub webhook.echo registrato (nessun ingress ancora)',
  'Withholding not found.': 'Ritenuta non trovata.',
  'WO {x} consumption': 'Consumo WO {x}',
  'WO {x} output': 'Output WO {x}',
  'Work order is already done.': "L'ordine di lavoro è già completato.",
  'Work order must be RELEASED or IN_PROGRESS to declare.':
    "L'ordine di lavoro deve essere RELEASED o IN_PROGRESS per dichiarare.",
  'Work order not found for worksheet link.':
    'Ordine di lavoro non trovato per il collegamento al foglio di lavoro.',
  'Work order not found.': 'Ordine di lavoro non trovato.',
  'Worksheet {x} already {x}.': 'Il foglio di lavoro {x} è già {x}.',
  'Worksheet line {x} not found.': 'Riga {x} del foglio di lavoro non trovata.',
  'Worksheet not found.': 'Foglio di lavoro non trovato.',
  'Yield outside allowed band (10%–200% of planned).':
    "Resa fuori dall'intervallo consentito (10%–200% del pianificato).",
  'Zero-amount lines cannot be matched.':
    'Le righe con importo zero non possono essere abbinate.',
  'Zone code already exists for this company.':
    'Esiste già un codice zona per questa azienda.',
  'Zone not found for this company.': 'Zona non trovata per questa azienda.',
};
