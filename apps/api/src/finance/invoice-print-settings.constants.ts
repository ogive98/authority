/** Editable invoice print copy only — never used to calculate penalties or taxes. */
export const INVOICE_PRINT_SETTING_KEYS = {
  terms: 'finance.invoice.print.terms',
  healthNotice: 'finance.invoice.print.health_notice',
  claimsNotice: 'finance.invoice.print.claims_notice',
  taxNotice: 'finance.invoice.print.tax_notice',
} as const;

export type InvoicePrintTexts = {
  terms: string;
  healthNotice: string;
  claimsNotice: string;
  taxNotice: string;
};

/** Model wording, subject to human review; not a legal certification. */
export const INVOICE_PRINT_DEFAULTS: InvoicePrintTexts = {
  terms:
    "Le défaut de paiement entraîne de plein droit l'exigibilité d'une pénalité de 10 % des sommes dues, majorées des frais, ainsi qu'un intérêt de retard de 12 % l'an et la suspension de l'exécution des commandes.\n" +
    'Toute réclamation sur marchandise vendue est irrecevable après 48 heures de la livraison.\n' +
    "La signature du client sur la présente emporte acceptation des présentes conditions et acceptation expresse tant de la facture que de la marchandise, sans aucune réserve. Toutes les contestations relèveront de la compétence exclusive du tribunal de TUNIS. La signature de l'acheteur emporte acceptation de ces termes.",
  healthNotice:
    'Tous nos produits sont testés et certifiés dans les règles de la santé',
  claimsNotice:
    'Toute réclamation sur marchandise vendue est irrecevable après 48 heures de la livraison.',
  taxNotice: 'Le montant final de la facture inclut toutes les taxes',
};
