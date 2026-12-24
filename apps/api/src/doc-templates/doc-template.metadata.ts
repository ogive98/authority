import {
  DOC_SEAL_TYPE_LABELS_FR,
  DOC_SEAL_TYPES,
} from '../doc-seal/doc-seal.constants';
import {
  defaultDocPage,
  type DocBlock,
  type DocFieldDef,
  type DocLayout,
  type DocLineColumnDef,
  type DocTypeMeta,
} from './doc-template.types';

const f = (key: string, label: string, sample: string): DocFieldDef => ({
  key,
  label,
  sample,
});

const c = (
  key: string,
  label: string,
  sample: string,
  align: 'left' | 'center' | 'right' = 'left',
  widthPct?: number,
): DocLineColumnDef => ({ key, label, sample, align, widthPct });

const COMPANY = (): DocFieldDef[] => [
  f('companyName', 'Société', 'Fattorie Covelli SARL'),
  f('companyAddress', 'Adresse société', 'Zone Industrielle, 2080 Ariana'),
  f('companyPhone', 'Téléphone société', '+216 71 000 000'),
  f('companyEmail', 'Email société', 'contact@covelli.tn'),
  f('companyTaxId', 'Matricule fiscal société', '1234567/A/M/000'),
];

const IDENTITY = {
  docTitle: f('docTitle', 'Titre du document', 'Document'),
  docNumber: f('docNumber', 'N° document', 'DOC-2026-0001'),
  docDate: f('docDate', 'Date document', '16/12/2026'),
  currency: f('currency', 'Devise', 'TND'),
};

const LINE_NO = c('lineNo', 'N°', '1', 'center', 5);
const SKU = c('sku', 'Code', 'PRD-014', 'left', 10);
const LOTE = c('lot', 'Lot', 'L261216', 'left', 8);
const UOM = c('uom', 'U.M', 'kg', 'center', 6);
const QTY = c('qty', 'Qté', '12,000', 'right', 8);
const DESCRIPTION = c(
  'description',
  'Désignation',
  'Mozzarella fior di latte',
  'left',
  30,
);

export const DOC_TYPE_METADATA: Record<string, DocTypeMeta> = {
  [DOC_SEAL_TYPES.INVOICE]: {
    docType: DOC_SEAL_TYPES.INVOICE,
    label: DOC_SEAL_TYPE_LABELS_FR.INVOICE,
    description: 'Facture de vente avec lignes, TVA, timbre et net à payer.',
    domain: 'Finance & ventes',
    accent: '#1d4ed8',
    partyKey: 'customerName',
    summaryKeys: [
      'amountHt',
      'amountTax',
      'amountFodec',
      'amountTimbre',
      'amountTotal',
      'amountPaid',
      'netToPay',
    ],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      f('dueDate', 'Échéance', '15/01/2027'),
      IDENTITY.currency,
      ...COMPANY(),
      f('customerName', 'Client', 'SARL Bella Distribution'),
      f('customerCode', 'Code client', 'CL-0042'),
      f('customerTaxId', 'Matricule fiscal client', '9876543/B/M/000'),
      f('customerPaymentTerms', 'Conditions de règlement', '30 jours'),
      f('customerAddress', 'Adresse client', '12 Rue du Marché, Tunis'),
      f('orderNumber', 'N° commande', 'BC-2026-0087'),
      f('shipmentNumber', 'N° expédition', 'BL-2026-0031'),
      f('status', 'Statut', 'VALIDEE'),
      f('notes', 'Notes', 'Marchandise livrée conforme au bon de commande.'),
      f('amountHt', 'Total HT', '1 280,000'),
      f('amountTax', 'Total TVA', '243,200'),
      f('amountFodec', 'FODEC', '0,000'),
      f('amountTimbre', 'Timbre', '1,000'),
      f('amountTotal', 'Total TTC', '1 524,200'),
      f('amountPaid', 'Déjà réglé', '0,000'),
      f('netToPay', 'Net à payer', '1 524,200'),
    ],
    lineColumns: [
      LINE_NO,
      SKU,
      DESCRIPTION,
      UOM,
      QTY,
      LOTE,
      c('unitPriceHt', 'P.U. HT', '106,667', 'right', 9),
      c('discountPct', 'Remise %', '0', 'right', 7),
      c('unitNet', 'Prix net', '106,667', 'right', 9),
      c('amountHt', 'Montant HT', '1 280,000', 'right', 10),
      c('taxCode', 'TVA', 'TVA19', 'center', 6),
      c('amountTax', 'Montant TVA', '243,200', 'right', 9),
    ],
    sampleLines: [
      {
        lineNo: '1',
        sku: 'PRD-014',
        description: 'Mozzarella fior di latte',
        uom: 'kg',
        qty: '8,000',
        lot: 'L261216',
        unitPriceHt: '106,667',
        discountPct: '0',
        unitNet: '106,667',
        amountHt: '853,336',
        taxCode: 'TVA19',
        amountTax: '162,134',
      },
      {
        lineNo: '2',
        sku: 'PRD-027',
        description: 'Ricotta de brebis',
        uom: 'kg',
        qty: '4,000',
        lot: 'L261215',
        unitPriceHt: '106,666',
        discountPct: '0',
        unitNet: '106,666',
        amountHt: '426,664',
        taxCode: 'TVA19',
        amountTax: '81,066',
      },
    ],
    signatureLeft: 'Signature du client',
    signatureRight: 'Cachet et signature — {{companyName}}',
  },

  [DOC_SEAL_TYPES.CREDIT_NOTE]: {
    docType: DOC_SEAL_TYPES.CREDIT_NOTE,
    label: DOC_SEAL_TYPE_LABELS_FR.CREDIT_NOTE,
    description:
      'Avoir rattaché à une facture, avec imputation sur compte client.',
    domain: 'Finance & ventes',
    accent: '#b45309',
    partyKey: 'customerName',
    summaryKeys: [
      'amountHt',
      'amountTax',
      'amountTotal',
      'amountAppliedToAr',
      'amountUnapplied',
    ],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      f('invoiceNumber', 'Facture origine', 'FA-2026-00124'),
      f('invoiceDate', 'Date facture origine', '16/12/2026'),
      IDENTITY.currency,
      ...COMPANY(),
      f('customerName', 'Client', 'SARL Bella Distribution'),
      f('customerCode', 'Code client', 'CL-0042'),
      f('customerTaxId', 'Matricule fiscal client', '9876543/B/M/000'),
      f('reason', 'Motif de l’avoir', 'Retour marchandise non conforme'),
      f('notes', 'Notes', 'Avoir émis après contrôle qualité.'),
      f('amountHt', 'Total HT', '320,000'),
      f('amountTax', 'Total TVA', '60,800'),
      f('amountTotal', 'Total TTC', '380,800'),
      f('amountAppliedToAr', 'Imputé sur compte client', '380,800'),
      f('amountUnapplied', 'Non imputé', '0,000'),
    ],
    lineColumns: [
      LINE_NO,
      c('description', 'Désignation', 'Mozzarella fior di latte', 'left', 34),
      c('qty', 'Qté', '3,000', 'right', 10),
      c('unitPriceHt', 'P.U. HT', '106,667', 'right', 12),
      c('taxCode', 'TVA', 'TVA19', 'center', 8),
      c('amountHt', 'Montant HT', '320,000', 'right', 12),
      c('amountTax', 'Montant TVA', '60,800', 'right', 12),
      c('amountTtc', 'Montant TTC', '380,800', 'right', 12),
    ],
    sampleLines: [
      {
        lineNo: '1',
        description: 'Mozzarella fior di latte',
        qty: '3,000',
        unitPriceHt: '106,667',
        taxCode: 'TVA19',
        amountHt: '320,000',
        amountTax: '60,800',
        amountTtc: '380,800',
      },
    ],
    signatureLeft: 'Signature du client',
    signatureRight: 'Cachet et signature — {{companyName}}',
  },

  [DOC_SEAL_TYPES.STATEMENT]: {
    docType: DOC_SEAL_TYPES.STATEMENT,
    label: DOC_SEAL_TYPE_LABELS_FR.STATEMENT,
    description:
      'Relevé de compte client : mouvements, débits, crédits et solde.',
    domain: 'Finance & ventes',
    accent: '#0f766e',
    partyKey: 'customerName',
    summaryKeys: [
      'openingBalance',
      'totalDebit',
      'totalCredit',
      'closingBalance',
    ],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      ...COMPANY(),
      f('customerName', 'Client', 'SARL Bella Distribution'),
      f('customerCode', 'Code client', 'CL-0042'),
      f('customerTaxId', 'Matricule fiscal client', '9876543/B/M/000'),
      f('periodFrom', 'Période du', '01/11/2026'),
      f('periodTo', 'Période au', '30/11/2026'),
      IDENTITY.currency,
      f('openingBalance', 'Solde d’ouverture', '1 200,000'),
      f('totalDebit', 'Total débit', '1 524,200'),
      f('totalCredit', 'Total crédit', '1 200,000'),
      f('closingBalance', 'Solde de clôture', '1 524,200'),
      f('section', 'Section', 'Relevé complet'),
    ],
    lineColumns: [
      c('date', 'Date', '16/12/2026', 'left', 11),
      c('kind', 'Nature', 'Facture', 'left', 12),
      c('number', 'N°', 'FA-2026-00124', 'left', 15),
      c('label', 'Libellé', 'Facture de vente', 'left', 30),
      c('debit', 'Débit', '1 524,200', 'right', 10),
      c('credit', 'Crédit', '0,000', 'right', 10),
      c('balance', 'Solde', '1 524,200', 'right', 12),
    ],
    sampleLines: [
      {
        date: '16/12/2026',
        kind: 'Facture',
        number: 'FA-2026-00124',
        label: 'Facture de vente',
        debit: '1 524,200',
        credit: '0,000',
        balance: '1 524,200',
      },
      {
        date: '14/12/2026',
        kind: 'Paiement',
        number: 'ENC-2026-00061',
        label: 'Virement bancaire',
        debit: '0,000',
        credit: '1 200,000',
        balance: '324,200',
      },
    ],
    signatureLeft: 'Établi par — {{companyName}}',
    signatureRight: 'Accusé de réception client',
  },

  [DOC_SEAL_TYPES.QUOTE]: {
    docType: DOC_SEAL_TYPES.QUOTE,
    label: DOC_SEAL_TYPE_LABELS_FR.QUOTE,
    description: 'Devis commercial avec lignes, remises et validité.',
    domain: 'Finance & ventes',
    accent: '#6d28d9',
    partyKey: 'customerName',
    summaryKeys: ['amountTotal', 'validUntil'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      f('validUntil', 'Valable jusqu’au', '15/01/2027'),
      IDENTITY.currency,
      ...COMPANY(),
      f('customerName', 'Client', 'SARL Bella Distribution'),
      f('customerCode', 'Code client', 'CL-0042'),
      f('notes', 'Notes', 'TVA non applicable sur ce devis.'),
      f('amountTotal', 'Total', '2 450,000'),
    ],
    lineColumns: [
      LINE_NO,
      c('description', 'Désignation', 'Mozzarella fior di latte', 'left', 40),
      c('qty', 'Qté', '20,000', 'right', 10),
      c('unitPrice', 'P.U.', '106,667', 'right', 14),
      c('discountPct', 'Remise %', '0', 'right', 10),
      c('lineTotal', 'Total ligne', '2 133,340', 'right', 16),
    ],
    sampleLines: [
      {
        lineNo: '1',
        description: 'Mozzarella fior di latte',
        qty: '20,000',
        unitPrice: '106,667',
        discountPct: '0',
        lineTotal: '2 133,340',
      },
      {
        lineNo: '2',
        description: 'Ricotta de brebis',
        qty: '3,000',
        unitPrice: '105,553',
        discountPct: '0',
        lineTotal: '316,659',
      },
    ],
    signatureLeft: 'Bon pour accord — client',
    signatureRight: 'Cachet et signature — {{companyName}}',
  },

  [DOC_SEAL_TYPES.PREPARATION_SHEET]: {
    docType: DOC_SEAL_TYPES.PREPARATION_SHEET,
    label: DOC_SEAL_TYPE_LABELS_FR.PREPARATION_SHEET,
    description: 'Feuille de préparation par livreur et par client.',
    domain: 'Logistique & traçabilité',
    accent: '#0369a1',
    partyKey: 'driver',
    summaryKeys: ['ordersCount', 'driversCount', 'date'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      f('date', 'Date de préparation', '16/12/2026'),
      f('mode', 'Mode', 'Feuille générale'),
      f('driversCount', 'Livreurs', '1'),
      f('ordersCount', 'Commandes confirmées', '2'),
      f('notes', 'Consignes', 'Vérifier la chaîne du froid avant chargement.'),
    ],
    lineColumns: [
      c('driver', 'Livreur', 'Karim Ben Salah', 'left', 14),
      c('orderNumber', 'N° commande', 'BC-2026-0087', 'left', 13),
      c('customer', 'Client', 'Bella Distribution', 'left', 20),
      c('sku', 'Code', 'PRD-014', 'left', 9),
      c('product', 'Produit', 'Mozzarella fior di latte', 'left', 18),
      c('qty', 'Qté', '12,000', 'right', 7),
      c('uom', 'U.M', 'kg', 'center', 5),
      c('availableQty', 'Stock dispo', '40,000', 'right', 8),
      c('requestedDate', 'Souhaitée', '16/12/2026', 'center', 9),
    ],
    sampleLines: [
      {
        driver: 'Karim Ben Salah',
        orderNumber: 'BC-2026-0087',
        customer: 'Bella Distribution',
        sku: 'PRD-014',
        product: 'Mozzarella fior di latte',
        qty: '12,000',
        uom: 'kg',
        availableQty: '40,000',
        requestedDate: '16/12/2026',
      },
    ],
    signatureLeft: 'Préparateur — visa',
    signatureRight: 'Livreur — visa',
  },

  [DOC_SEAL_TYPES.TRANSFER_ORDER]: {
    docType: DOC_SEAL_TYPES.TRANSFER_ORDER,
    label: DOC_SEAL_TYPE_LABELS_FR.TRANSFER_ORDER,
    description: 'Ordre de virement bancaire lié à un bulletin de paie.',
    domain: 'RH & paie',
    accent: '#7c3aed',
    partyKey: 'beneficiaryName',
    summaryKeys: ['amount', 'currency', 'periodYm', 'status'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      f('status', 'Statut', 'CONFIRME'),
      f('amount', 'Montant', '1 245,600'),
      f('currency', 'Devise', 'TND'),
      f('periodYm', 'Période', '2026-12'),
      f('bulletinNumber', 'N° bulletin', 'PAIE-2026-12-0014'),
      f('beneficiaryName', 'Bénéficiaire', 'Haithem Hammami'),
      f('matricule', 'Matricule', 'EMP-0007'),
      f('bankName', 'Banque bénéficiaire', 'BIAT'),
      f('bankAgency', 'Agence bénéficiaire', 'Ariana Centre'),
      f('bankAccount', 'Compte bénéficiaire', '08 123 456789 01'),
      f('companyBankLabel', 'Banque société', 'Amen Banque'),
      f('companyBankRib', 'RIB société', '08 999 123456 02'),
      f('apPaymentNumber', 'Règlement Finance', 'VIR-2026-0009'),
      f('companyName', 'Société', 'Fattorie Covelli SARL'),
      f('confirmedAt', 'Confirmé le', '16/12/2026 09:30'),
    ],
    lineColumns: [],
    sampleLines: [],
    signatureLeft: 'Émission — {{companyName}}',
    signatureRight: 'Autorisation — banque',
  },

  [DOC_SEAL_TYPES.BULLETIN]: {
    docType: DOC_SEAL_TYPES.BULLETIN,
    label: DOC_SEAL_TYPE_LABELS_FR.BULLETIN,
    description: 'Bulletin de paie : base, CNSS, IRPP, avances et net payé.',
    domain: 'RH & paie',
    accent: '#15803d',
    partyKey: 'employeeName',
    summaryKeys: [
      'wageBase',
      'cnssEmployeeAmount',
      'irppMonthly',
      'netPay',
      'netPaid',
    ],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      f('periodYm', 'Période', '2026-12'),
      f('employeeName', 'Salarié', 'Haithem Hammami'),
      f('matricule', 'Matricule', 'EMP-0007'),
      f('contractNumber', 'N° contrat', 'CT-2026-0012'),
      IDENTITY.currency,
      f('wageBase', 'Salaire de base', '1 500,000'),
      f('cnssEmployeeAmount', 'CNSS salarié', '136,500'),
      f('cnssEmployerAmount', 'CNSS employeur', '176,250'),
      f('irppMonthly', 'IRPP mensuel', '117,900'),
      f('advanceDeduction', 'Retenue avances', '0,000'),
      f('netPay', 'Net à payer', '1 245,600'),
      f('netPaid', 'Net payé', '1 245,600'),
      f('annualTaxableBeforeAbat', 'Base imposable annuelle', '18 000,000'),
      f('abatChefAnnual', 'Abattement chef de famille', '300,000'),
      f('abatEnfantAnnual', 'Abattement enfants', '0,000'),
      f('abatTotalAnnual', 'Abattement total', '300,000'),
      f('companyName', 'Société', 'Fattorie Covelli SARL'),
    ],
    lineColumns: [],
    sampleLines: [],
    signatureLeft: 'Signature du salarié',
    signatureRight: 'Cachet et signature — {{companyName}}',
  },

  [DOC_SEAL_TYPES.CONTRACT]: {
    docType: DOC_SEAL_TYPES.CONTRACT,
    label: DOC_SEAL_TYPE_LABELS_FR.CONTRACT,
    description:
      'Contrat de travail : identité, poste, période et rémunération.',
    domain: 'RH & paie',
    accent: '#1e40af',
    partyKey: 'employeeName',
    summaryKeys: [
      'contractNumber',
      'contractType',
      'startDate',
      'endDate',
      'wageBase',
    ],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      f('companyName', 'Société', 'Fattorie Covelli SARL'),
      f('vatNumber', 'Matricule fiscal', '1234567/A/M/000'),
      f('employeeName', 'Salarié', 'Haithem Hammami'),
      f('matricule', 'Matricule', 'EMP-0007'),
      f('cinNo', 'CIN', '09123456'),
      f('cnssNo', 'N° CNSS', '12345678'),
      f('jobTitle', 'Poste', 'Responsable production'),
      f('department', 'Département', 'Production'),
      f('contractNumber', 'N° contrat', 'CT-2026-0012'),
      f('contractType', 'Type de contrat', 'CDI'),
      f('startDate', 'Date de début', '01/12/2026'),
      f('endDate', 'Date de fin', '—'),
      f('wageRef', 'Référence salaire', 'Échelle A1'),
      f('wageBase', 'Salaire de base', '1 500,000'),
      f('address', 'Adresse salarié', '12 Rue des Oliviers, Ariana'),
      f('bankName', 'Banque', 'BIAT'),
      f('bankAgency', 'Agence', 'Ariana Centre'),
      f('bankAccount', 'Compte bancaire', '08 123 456789 01'),
      f('hiredAt', 'Date d’embauche', '01/12/2026'),
      f('notes', 'Notes', 'Contrat soumis à la période d’essai légale.'),
    ],
    lineColumns: [],
    sampleLines: [],
    signatureLeft: 'Le salarié',
    signatureRight: 'Pour la société — {{companyName}}',
  },

  [DOC_SEAL_TYPES.ATTESTATION]: {
    docType: DOC_SEAL_TYPES.ATTESTATION,
    label: DOC_SEAL_TYPE_LABELS_FR.ATTESTATION,
    description: 'Attestation de travail délivrée à un salarié.',
    domain: 'RH & paie',
    accent: '#0e7490',
    partyKey: 'employeeName',
    summaryKeys: ['contractType', 'startDate', 'jobTitle'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      f('companyName', 'Société', 'Fattorie Covelli SARL'),
      f('vatNumber', 'Matricule fiscal', '1234567/A/M/000'),
      f('employeeName', 'Salarié', 'Haithem Hammami'),
      f('matricule', 'Matricule', 'EMP-0007'),
      f('cinNo', 'CIN', '09123456'),
      f('cnssNo', 'N° CNSS', '12345678'),
      f('jobTitle', 'Poste', 'Responsable production'),
      f('department', 'Département', 'Production'),
      f('contractType', 'Type de contrat', 'CDI'),
      f('contractNumber', 'N° contrat', 'CT-2026-0012'),
      f('startDate', 'Date de début', '01/12/2026'),
      f('endDate', 'Date de fin', '—'),
      f('hiredAt', 'Date d’embauche', '01/12/2026'),
      f(
        'notes',
        'Notes',
        'Attestation délivrée pour servir et valoir ce que de droit.',
      ),
    ],
    lineColumns: [],
    sampleLines: [],
    signatureLeft: 'Le salarié',
    signatureRight: 'La direction — {{companyName}}',
  },

  [DOC_SEAL_TYPES.PPE_DISCHARGE]: {
    docType: DOC_SEAL_TYPES.PPE_DISCHARGE,
    label: DOC_SEAL_TYPE_LABELS_FR.PPE_DISCHARGE,
    description: 'Décharge de remise d’équipement de protection individuelle.',
    domain: 'RH & paie',
    accent: '#c2410c',
    partyKey: 'employeeName',
    summaryKeys: ['itemLabel', 'quantity', 'issuedOn', 'condition'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      f('companyName', 'Société', 'Fattorie Covelli SARL'),
      f('employeeName', 'Salarié', 'Haithem Hammami'),
      f('matricule', 'Matricule', 'EMP-0007'),
      f('subtitle', 'Objet', 'Remise d’équipement à Haithem Hammami'),
      f('itemLabel', 'Article', 'EPI-04 — Blouse de travail'),
      f('quantity', 'Quantité', '2 pièce(s)'),
      f('issuedOn', 'Date de remise', '16/12/2026'),
      f('condition', 'État à la remise', 'Neuf'),
      f('notes', 'Notes', ''),
    ],
    lineColumns: [],
    sampleLines: [],
    signatureLeft: 'Signature du salarié',
    signatureRight: 'Cachet et signature — {{companyName}}',
  },

  [DOC_SEAL_TYPES.CASH_RECEIPT]: {
    docType: DOC_SEAL_TYPES.CASH_RECEIPT,
    label: DOC_SEAL_TYPE_LABELS_FR.CASH_RECEIPT,
    description: 'Reçu d’encaissement de caisse ou règlement client.',
    domain: 'Caisse',
    accent: '#047857',
    partyKey: 'payer',
    summaryKeys: ['amount', 'currency'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      ...COMPANY(),
      f('payer', 'Payeur', 'Client · SARL Bella Distribution'),
      f('amount', 'Montant', '1 200,000'),
      f('currency', 'Devise', 'TND'),
      f('notes', 'Notes', 'Règlement facture FA-2026-00124.'),
      f('footer', 'Mention pied de page', 'Document de gestion interne.'),
      f('signatureLabel', 'Libellé signature', 'Signature du client'),
    ],
    lineColumns: [],
    sampleLines: [],
    signatureLeft: 'Émetteur — {{companyName}}',
    signatureRight: '{{signatureLabel}}',
  },

  [DOC_SEAL_TYPES.CASH_DISBURSEMENT]: {
    docType: DOC_SEAL_TYPES.CASH_DISBURSEMENT,
    label: DOC_SEAL_TYPE_LABELS_FR.CASH_DISBURSEMENT,
    description: 'Bon de décaissement de caisse ou virement fournisseur.',
    domain: 'Caisse',
    accent: '#b91c1c',
    partyKey: 'beneficiary',
    summaryKeys: ['amount', 'currency'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      ...COMPANY(),
      f('beneficiary', 'Bénéficiaire', 'Fournisseur · SARL Atlas Emballage'),
      f('amount', 'Montant', '850,000'),
      f('currency', 'Devise', 'TND'),
      f('notes', 'Notes', 'Règlement bon de commande BC-2026-0071.'),
      f('footer', 'Mention pied de page', 'Document de gestion interne.'),
      f('signatureLabel', 'Libellé signature', 'Signature du bénéficiaire'),
    ],
    lineColumns: [],
    sampleLines: [],
    signatureLeft: 'Émetteur — {{companyName}}',
    signatureRight: '{{signatureLabel}}',
  },

  [DOC_SEAL_TYPES.DELIVERY_NOTE]: {
    docType: DOC_SEAL_TYPES.DELIVERY_NOTE,
    label: DOC_SEAL_TYPE_LABELS_FR.DELIVERY_NOTE,
    description: 'Bon de livraison avec quantités et lots.',
    domain: 'Logistique & traçabilité',
    accent: '#1d4ed8',
    partyKey: 'customerName',
    summaryKeys: ['status', 'orderNumber', 'shipmentNumber'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      ...COMPANY(),
      f('customerName', 'Client', 'SARL Bella Distribution'),
      f('customerAddress', 'Adresse livraison', '12 Rue du Marché, Tunis'),
      f('orderNumber', 'N° commande', 'BC-2026-0087'),
      f('shipmentNumber', 'N° expédition', 'BL-2026-0031'),
      f('status', 'Statut', 'A préparer'),
      f('notes', 'Notes', 'Livraison à froid.'),
    ],
    lineColumns: [LINE_NO, SKU, DESCRIPTION, UOM, QTY, LOTE],
    sampleLines: [
      {
        lineNo: '1',
        sku: 'PRD-014',
        description: 'Mozzarella fior di latte',
        uom: 'kg',
        qty: '12,000',
        lot: 'L261216',
      },
    ],
    signatureLeft: 'Livreur',
    signatureRight: 'Réception client',
  },

  [DOC_SEAL_TYPES.SALUBRITY_CERT]: {
    docType: DOC_SEAL_TYPES.SALUBRITY_CERT,
    label: DOC_SEAL_TYPE_LABELS_FR.SALUBRITY_CERT,
    description:
      'Certificat de salubrité des produits conditionnés à une date.',
    domain: 'Logistique & traçabilité',
    accent: '#0f766e',
    partyKey: 'packDate',
    summaryKeys: ['packDate', 'itemsCount'],
    fields: [
      f('docTitle', 'Titre du document', 'Certificat de salubrité'),
      f('docNumber', 'N° document', 'SALUB-2026-12-16'),
      f('docDate', 'Date document', '16/12/2026'),
      f('companyName', 'Société', 'Fattorie Covelli SARL'),
      f('companyAddress', 'Adresse société', 'Zone Industrielle, 2080 Ariana'),
      f('packDate', 'Date de conditionnement', '16/12/2026'),
      f('itemsCount', 'Nombre de produits', '2'),
      f(
        'intro',
        'Introduction',
        'Je certifie que les produits ci-dessous, conditionnés à la date indiquée, sont aptes à la consommation.',
      ),
    ],
    lineColumns: [
      c('productSku', 'Code produit', 'PRD-014', 'left', 14),
      c('productName', 'Désignation', 'Mozzarella fior di latte', 'left', 32),
      c('productionDate', 'Production', '15/12/2026', 'center', 13),
      c('packDate', 'Conditionnement', '16/12/2026', 'center', 14),
      c('dlc', 'DLC', '31/12/2026', 'center', 13),
      c('daysAfterPack', 'Jours après cond.', '15', 'right', 14),
    ],
    sampleLines: [
      {
        productSku: 'PRD-014',
        productName: 'Mozzarella fior di latte',
        productionDate: '15/12/2026',
        packDate: '16/12/2026',
        dlc: '31/12/2026',
        daysAfterPack: '15',
      },
    ],
    signatureLeft: 'Établi par — {{companyName}}',
    signatureRight: 'Visa vétérinaire',
  },

  [DOC_SEAL_TYPES.DOCUMENT]: {
    docType: DOC_SEAL_TYPES.DOCUMENT,
    label: DOC_SEAL_TYPE_LABELS_FR.DOCUMENT,
    description:
      'Document libre : courrier, note interne ou pièce personnalisée.',
    domain: 'Autres',
    accent: '#475569',
    partyKey: 'recipientName',
    summaryKeys: ['subject', 'docDate'],
    fields: [
      IDENTITY.docTitle,
      IDENTITY.docNumber,
      IDENTITY.docDate,
      ...COMPANY(),
      f('recipientName', 'Destinataire', 'À l’attention de la direction'),
      f('subject', 'Objet', 'Note de service'),
      f('body', 'Corps', 'Le présent document atteste les éléments suivants.'),
      f('notes', 'Notes', ''),
      f('footer', 'Mention pied de page', 'AUTHORITY — document interne.'),
    ],
    lineColumns: [],
    sampleLines: [],
    signatureLeft: 'Émetteur',
    signatureRight: 'Cachet et signature — {{companyName}}',
  },
};

export const DOC_DOMAINS = [
  'Finance & ventes',
  'RH & paie',
  'Logistique & traçabilité',
  'Caisse',
  'Autres',
];

export function docTypeMeta(docType: string): DocTypeMeta | null {
  return DOC_TYPE_METADATA[docType] ?? null;
}

export function sampleDocPayload(meta: DocTypeMeta): {
  fields: Record<string, string>;
  lines: Array<Record<string, string>>;
} {
  const fields: Record<string, string> = {};
  for (const def of meta.fields) fields[def.key] = def.sample;
  // Sensible display defaults when several document types share generic tokens.
  if (meta.fields.some((d) => d.key === 'docTitle')) {
    fields.docTitle =
      fields.docTitle === 'Document' ? meta.label : fields.docTitle;
  }
  return { fields, lines: meta.sampleLines };
}

export function buildDefaultLayout(meta: DocTypeMeta): DocLayout {
  const page = defaultDocPage(meta.accent);
  const fieldByKey = new Map(meta.fields.map((d) => [d.key, d]));
  const summarySet = new Set(meta.summaryKeys);
  const companyKeys = new Set([
    'companyName',
    'companyAddress',
    'companyPhone',
    'companyEmail',
    'companyTaxId',
  ]);
  const primary = [
    'companyName',
    'companyAddress',
    'docNumber',
    'docDate',
    meta.partyKey,
    ...meta.fields
      .map((d) => d.key)
      .filter(
        (k) =>
          !summarySet.has(k) &&
          !companyKeys.has(k) &&
          k !== 'docTitle' &&
          k !== 'docNumber' &&
          k !== 'docDate' &&
          k !== meta.partyKey &&
          k !== 'footer' &&
          k !== 'intro' &&
          k !== 'body',
      ),
  ].filter((k) => fieldByKey.has(k));
  const headItems = [...new Set(primary)].slice(0, 8).map((k) => ({
    label: fieldByKey.get(k)?.label ?? k,
    value: `{{${k}}}`,
    mono:
      [
        'docNumber',
        'docDate',
        'currency',
        'customerCode',
        'matricule',
      ].includes(k) || undefined,
  }));
  const blocks: DocBlock[] = [
    {
      id: 'blk-title',
      type: 'heading',
      text: '{{docTitle}}',
      level: 1,
      align: 'center',
      color: meta.accent,
    },
    { id: 'blk-fields-head', type: 'fields', columns: 2, items: headItems },
  ];
  if (meta.lineColumns.length) {
    blocks.push({
      id: 'blk-lines',
      type: 'table',
      source: 'lines',
      columns: meta.lineColumns.map((col) => ({
        key: col.key,
        label: col.label,
        align: col.align,
        widthPct: col.widthPct,
      })),
      rows: meta.sampleLines.map((line) =>
        meta.lineColumns.map((col) => String(line[col.key] ?? '')),
      ),
      showHeader: true,
      striped: true,
    });
  }
  const summaryItems = meta.summaryKeys
    .filter((k) => fieldByKey.has(k))
    .map((k) => ({
      label: fieldByKey.get(k)?.label ?? k,
      value: `{{${k}}}`,
      mono: true as const,
    }));
  if (summaryItems.length) {
    blocks.push({
      id: 'blk-summary',
      type: 'fields',
      columns: 2,
      items: summaryItems,
    });
  }
  blocks.push({
    id: 'blk-sign',
    type: 'signature',
    leftLabel: meta.signatureLeft,
    rightLabel: meta.signatureRight,
  });
  return { version: 1, page, blocks };
}
