export const DOC_SEAL_ERROR_CODES = {
  INVALID_INPUT: 'DOCSEAL.INVALID_INPUT',
  NOT_FOUND: 'DOCSEAL.NOT_FOUND',
  SIGNATURE_INVALID: 'DOCSEAL.SIGNATURE_INVALID',
  ALREADY_VOIDED: 'DOCSEAL.ALREADY_VOIDED',
  AMBIGUOUS: 'DOCSEAL.AMBIGUOUS',
} as const;

export type DocSealErrorCode =
  (typeof DOC_SEAL_ERROR_CODES)[keyof typeof DOC_SEAL_ERROR_CODES];

export const DOC_SEAL_STATUSES = {
  VALID: 'VALID',
  VOIDED: 'VOIDED',
} as const;

export const DOC_SEAL_VISIBILITIES = {
  PUBLIC: 'PUBLIC',
  AUTHENTICATED: 'AUTHENTICATED',
} as const;

/** Types scellés — un par famille de document métier émis en PDF. */
export const DOC_SEAL_TYPES = {
  INVOICE: 'INVOICE',
  CREDIT_NOTE: 'CREDIT_NOTE',
  STATEMENT: 'STATEMENT',
  QUOTE: 'QUOTE',
  PREPARATION_SHEET: 'PREPARATION_SHEET',
  TRANSFER_ORDER: 'TRANSFER_ORDER',
  BULLETIN: 'BULLETIN',
  CONTRACT: 'CONTRACT',
  ATTESTATION: 'ATTESTATION',
  PPE_DISCHARGE: 'PPE_DISCHARGE',
  CASH_RECEIPT: 'CASH_RECEIPT',
  CASH_DISBURSEMENT: 'CASH_DISBURSEMENT',
  DELIVERY_NOTE: 'DELIVERY_NOTE',
  SALUBRITY_CERT: 'SALUBRITY_CERT',
  DOCUMENT: 'DOCUMENT',
} as const;

/** Préférences (scope COMPANY, table set_value). */
export const DOC_SEAL_SETTING_KEYS = {
  defaultVisibility: 'doc.seal.default.visibility',
  verifyBaseUrl: 'doc.seal.verify_base_url',
} as const;

export const DOC_SEAL_DEFAULTS = {
  visibility: DOC_SEAL_VISIBILITIES.PUBLIC,
  verifyBaseUrl: '',
} as const;

/** Préfixe du payload signé encodé dans le QR : AUTH1~<c8>~<n°>~<sig16>. */
export const DOC_SEAL_PAYLOAD_PREFIX = 'AUTH1';

export const DOC_SEAL_MAX_PAYLOAD_LENGTH = 2048;

export const DOC_SEAL_PAYLOAD_RE =
  /^AUTH1~([0-9a-f]{8})~([^~\s?"']{1,120})~([0-9a-f]{16})$/i;

export const DOC_SEAL_ARTIFACT_PAYLOAD_RE =
  /^AUTH2~([0-9a-f]{8})~([^~\s?"']{1,120})~([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})~([0-9a-f]{16})$/i;

export const DOC_SEAL_TYPE_LABELS_FR: Record<string, string> = {
  INVOICE: 'Facture',
  CREDIT_NOTE: 'Avoir',
  STATEMENT: 'Relevé de compte',
  QUOTE: 'Devis',
  PREPARATION_SHEET: 'Fiche de préparation',
  TRANSFER_ORDER: 'Ordre de virement',
  BULLETIN: 'Bulletin de paie',
  CONTRACT: 'Contrat',
  ATTESTATION: 'Attestation',
  PPE_DISCHARGE: 'Décharge EPI',
  CASH_RECEIPT: 'Reçu de caisse',
  CASH_DISBURSEMENT: 'Décaissement',
  DELIVERY_NOTE: 'Bon de livraison',
  SALUBRITY_CERT: 'Certificat de salubrité',
  DOCUMENT: 'Document',
};
