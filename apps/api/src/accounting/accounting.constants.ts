export const ACCOUNTING_ERROR_CODES = {
  NOT_FOUND: 'ACC.NOT_FOUND',
  ACCOUNT_NOT_FOUND: 'ACC.ACCOUNT_NOT_FOUND',
  JOURNAL_NOT_FOUND: 'ACC.JOURNAL_NOT_FOUND',
  PERIOD_NOT_FOUND: 'ACC.PERIOD_NOT_FOUND',
  YEAR_NOT_FOUND: 'ACC.YEAR_NOT_FOUND',
  ENTRY_NOT_FOUND: 'ACC.ENTRY_NOT_FOUND',
  INVALID_STATUS: 'ACC.INVALID_STATUS',
  PERIOD_CLOSED: 'ACC.PERIOD_CLOSED',
  UNBALANCED: 'ACC.UNBALANCED',
  INVALID_LINE: 'ACC.INVALID_LINE',
  DUPLICATE_CODE: 'ACC.DUPLICATE_CODE',
  IMMUTABLE: 'ACC.IMMUTABLE',
  ACCOUNT_INACTIVE: 'ACC.ACCOUNT_INACTIVE',
} as const;

export type AccountingErrorCode =
  (typeof ACCOUNTING_ERROR_CODES)[keyof typeof ACCOUNTING_ERROR_CODES];

export const ACCOUNTING_EVENT_TYPES = {
  ACCOUNT_CREATED: 'accounting.account.created.v1',
  ENTRY_POSTED: 'accounting.entry.posted.v1',
} as const;

/** Seed / posting defaults — codes are data, not invented tax rates. */
export const DEFAULT_GL_CODES = {
  ar: '411',
  bank: '512',
  /** Caisse — cash receipts (D328). */
  cash: '53',
  revenue: '701',
  /** TVA collectée — code compte, pas un taux. */
  vat: '4367',
  /** Fournisseurs — AP liability (D273). */
  ap: '401',
  /** Personnel — rémunérations dues (disbursement salary). */
  payroll: '421',
  /** Personnel — avances et acomptes (salary advance outstanding). */
  employeeAdvance: '425',
  /** Fournisseurs débiteurs — avances et remboursements. */
  advance: '409',
  /** Clients — effets à recevoir. */
  effects: '413',
  /** Achats / charges — AP bill expense (D273). */
  expense: '601',
  /** Charges de personnel — paie. */
  payrollExpense: '641',
  /** Charges patronales de sécurité sociale (paie). */
  payrollEmployerCharges: '645',
  /** Organismes sociaux — CNSS à payer (paie). */
  payrollSocial: '431',
  /** État — impôts sur les salaires (IRPP) à payer. */
  payrollTax: '447',
  salesJournal: 'VEN',
  bankJournal: 'BQ',
  /** Journal de caisse — cash receipts (D328). */
  cashJournal: 'CAI',
  purchasesJournal: 'ACH',
  /** Journal de paie. */
  payrollJournal: 'SAL',
  /** Opérations diverses (régularisations, extournes manuelles). */
  miscJournal: 'OD',
  /** À-nouveaux — report des soldes d'ouverture. */
  openingJournal: 'AN',
  /** Bank fee expense — frais et commissions bancaires. */
  bankFee: '627',
  /** RAS withheld payable — État, impôts retenus à la source. */
  ras: '442',
  /** VAT deductible (AP) — TVA déductible. */
  vatInput: '4366',
  /** FODEC collectée — État, autres impôts et taxes à payer. */
  fodec: '4368',
  /** Timbre fiscal — même compte d'État que la FODEC. */
  timbre: '4368',
  /** Stocks — bilan. */
  stock: '31',
  /** Fournitures d'entretien et petit équipement — EPI / tenues. */
  ppeExpense: '6063',
  /** Variation des stocks — résultat. */
  stockVariation: '6037',
  /** Immobilisations corporelles. */
  fixedAssets: '21',
  /** Amortissements des immobilisations. */
  accumulatedDepreciation: '28',
  /** Dotations aux amortissements. */
  depreciationExpense: '681',
} as const;

/** Company prefs — CoA / journal codes for Finance→GL (D179/D180/D193/D273). */
export const ACCOUNTING_SETTING_KEYS = {
  AR: 'accounting.gl.ar',
  BANK: 'accounting.gl.bank',
  /** Cash account for cash receipts (D328). */
  CASH: 'accounting.gl.cash',
  REVENUE: 'accounting.gl.revenue',
  VAT: 'accounting.gl.vat',
  AP: 'accounting.gl.ap',
  /** Personnel — rémunérations dues. */
  PAYROLL: 'accounting.gl.payroll',
  /** Personnel — avances et acomptes (avances sur salaire). */
  EMPLOYEE_ADVANCE: 'accounting.gl.employee_advance',
  /** Avances et remboursements. */
  ADVANCE: 'accounting.gl.advance',
  EXPENSE: 'accounting.gl.expense',
  /** Bank charges / frais — empty until human (D193). */
  BANK_FEE: 'accounting.gl.bank_fee',
  SALES_JOURNAL: 'accounting.gl.sales_journal',
  BANK_JOURNAL: 'accounting.gl.bank_journal',
  /** Cash journal for cash receipts (D328). */
  CASH_JOURNAL: 'accounting.gl.cash_journal',
  PURCHASES_JOURNAL: 'accounting.gl.purchases_journal',
  /** RAS withheld payable — empty until human (D275). */
  RAS: 'accounting.gl.ras',
  /** VAT deductible on AP bills — empty until human (D276). */
  VAT_INPUT: 'accounting.gl.vat_input',
  /** FODEC collected on sales — empty until human (D336). */
  FODEC: 'accounting.gl.fodec',
  /** Timbre fiscal on sales — empty until human (D336). */
  TIMBRE: 'accounting.gl.timbre',
  /** Charge EPI / tenues (sortie de stock valorisée). */
  PPE_EXPENSE: 'accounting.gl.ppe_expense',
  /** Compte de stock EPI. */
  PPE_STOCK: 'accounting.gl.ppe_stock',
  /** Charges patronales de sécurité sociale (645). */
  PAYROLL_EMPLOYER_CHARGES: 'accounting.gl.payroll_employer_charges',
  /** Charges de personnel — salaires bruts (641). */
  PAYROLL_EXPENSE: 'accounting.gl.payroll_expense',
  /** Organismes sociaux — CNSS à payer (431). */
  PAYROLL_SOCIAL: 'accounting.gl.payroll_social',
  /** État — IRPP sur salaires à payer (447). */
  PAYROLL_TAX: 'accounting.gl.payroll_tax',
} as const;

export const ACCOUNTING_SETTING_DEFAULTS: Record<
  (typeof ACCOUNTING_SETTING_KEYS)[keyof typeof ACCOUNTING_SETTING_KEYS],
  string
> = {
  [ACCOUNTING_SETTING_KEYS.AR]: DEFAULT_GL_CODES.ar,
  [ACCOUNTING_SETTING_KEYS.BANK]: DEFAULT_GL_CODES.bank,
  [ACCOUNTING_SETTING_KEYS.CASH]: DEFAULT_GL_CODES.cash,
  [ACCOUNTING_SETTING_KEYS.REVENUE]: DEFAULT_GL_CODES.revenue,
  [ACCOUNTING_SETTING_KEYS.VAT]: DEFAULT_GL_CODES.vat,
  [ACCOUNTING_SETTING_KEYS.AP]: DEFAULT_GL_CODES.ap,
  [ACCOUNTING_SETTING_KEYS.PAYROLL]: DEFAULT_GL_CODES.payroll,
  [ACCOUNTING_SETTING_KEYS.EMPLOYEE_ADVANCE]: DEFAULT_GL_CODES.employeeAdvance,
  [ACCOUNTING_SETTING_KEYS.ADVANCE]: DEFAULT_GL_CODES.advance,
  [ACCOUNTING_SETTING_KEYS.EXPENSE]: DEFAULT_GL_CODES.expense,
  [ACCOUNTING_SETTING_KEYS.BANK_FEE]: DEFAULT_GL_CODES.bankFee,
  [ACCOUNTING_SETTING_KEYS.SALES_JOURNAL]: DEFAULT_GL_CODES.salesJournal,
  [ACCOUNTING_SETTING_KEYS.BANK_JOURNAL]: DEFAULT_GL_CODES.bankJournal,
  [ACCOUNTING_SETTING_KEYS.CASH_JOURNAL]: DEFAULT_GL_CODES.cashJournal,
  [ACCOUNTING_SETTING_KEYS.PURCHASES_JOURNAL]:
    DEFAULT_GL_CODES.purchasesJournal,
  [ACCOUNTING_SETTING_KEYS.RAS]: DEFAULT_GL_CODES.ras,
  [ACCOUNTING_SETTING_KEYS.VAT_INPUT]: DEFAULT_GL_CODES.vatInput,
  [ACCOUNTING_SETTING_KEYS.FODEC]: DEFAULT_GL_CODES.fodec,
  [ACCOUNTING_SETTING_KEYS.TIMBRE]: DEFAULT_GL_CODES.timbre,
  [ACCOUNTING_SETTING_KEYS.PPE_EXPENSE]: DEFAULT_GL_CODES.ppeExpense,
  [ACCOUNTING_SETTING_KEYS.PPE_STOCK]: DEFAULT_GL_CODES.stock,
  [ACCOUNTING_SETTING_KEYS.PAYROLL_EMPLOYER_CHARGES]:
    DEFAULT_GL_CODES.payrollEmployerCharges,
  [ACCOUNTING_SETTING_KEYS.PAYROLL_EXPENSE]: DEFAULT_GL_CODES.payrollExpense,
  [ACCOUNTING_SETTING_KEYS.PAYROLL_SOCIAL]: DEFAULT_GL_CODES.payrollSocial,
  [ACCOUNTING_SETTING_KEYS.PAYROLL_TAX]: DEFAULT_GL_CODES.payrollTax,
};

export type GlMappingCodes = {
  ar: string;
  bank: string;
  /** Caisse (D328). */
  cash: string;
  revenue: string;
  vat: string;
  ap: string;
  /** Personnel — rémunérations dues (disbursement salary). */
  payroll: string;
  /** Personnel — avances et acomptes (salary advance outstanding). */
  employeeAdvance: string;
  /** Fournisseurs débiteurs — avances / remboursements. */
  advance: string;
  expense: string;
  /** Empty string until Prefs seat filled. */
  bankFee: string;
  salesJournal: string;
  bankJournal: string;
  /** Journal de caisse (D328). */
  cashJournal: string;
  purchasesJournal: string;
  /** Empty string until Prefs seat filled — never invent RAS CoA. */
  ras: string;
  /** Empty until Prefs — never invent input VAT CoA. */
  vatInput: string;
  /** Empty until Prefs — never invent FODEC CoA (D336). */
  fodec: string;
  /** Empty until Prefs — never invent timbre CoA (D336). */
  timbre: string;
  /** Charge EPI / tenues. */
  ppeExpense: string;
  /** Compte de stock EPI. */
  ppeStock: string;
  /** Charges patronales de sécurité sociale. */
  payrollEmployerCharges: string;
  /** Charges de personnel — salaires bruts. */
  payrollExpense: string;
  /** Organismes sociaux — CNSS à payer. */
  payrollSocial: string;
  /** État — IRPP sur salaires à payer. */
  payrollTax: string;
};
