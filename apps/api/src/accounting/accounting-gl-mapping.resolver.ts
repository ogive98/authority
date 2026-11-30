import { Injectable } from '@nestjs/common';
import { SetLevel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ensureSetDefsOnce } from '../settings/set-def-ensure';
import { buildScopeKey } from '../settings/settings.constants';
import {
  ACCOUNTING_SETTING_DEFAULTS,
  ACCOUNTING_SETTING_KEYS,
  type GlMappingCodes,
} from './accounting.constants';

const SETTING_META: Record<
  (typeof ACCOUNTING_SETTING_KEYS)[keyof typeof ACCOUNTING_SETTING_KEYS],
  string
> = {
  [ACCOUNTING_SETTING_KEYS.AR]:
    'Code compte GL pour les créances clients (Finance→GL)',
  [ACCOUNTING_SETTING_KEYS.BANK]:
    'Code compte GL pour la banque (Finance→GL paiement)',
  [ACCOUNTING_SETTING_KEYS.CASH]:
    'Code compte GL pour la caisse (encaissements — D328)',
  [ACCOUNTING_SETTING_KEYS.REVENUE]:
    'Code compte GL pour les revenus (Finance→GL facture)',
  [ACCOUNTING_SETTING_KEYS.VAT]:
    'Code compte GL pour la TVA collectée (taxe enregistrée uniquement)',
  [ACCOUNTING_SETTING_KEYS.AP]:
    'Code compte GL pour les fournisseurs (facture / règlement)',
  [ACCOUNTING_SETTING_KEYS.PAYROLL]:
    'Code compte GL pour la paie à payer (décaissement salaires)',
  [ACCOUNTING_SETTING_KEYS.EMPLOYEE_ADVANCE]:
    'Code compte GL pour les avances sur salaire en cours (défaut 425)',
  [ACCOUNTING_SETTING_KEYS.ADVANCE]:
    'Code compte GL pour les avances / remboursements (décaissement)',
  [ACCOUNTING_SETTING_KEYS.EXPENSE]:
    'Code compte GL pour les charges fournisseurs / achats (tels qu’enregistrés)',
  [ACCOUNTING_SETTING_KEYS.BANK_FEE]:
    'Code compte GL pour les frais bancaires (défaut 627)',
  [ACCOUNTING_SETTING_KEYS.SALES_JOURNAL]:
    'Code journal ventes pour la comptabilisation des factures clients',
  [ACCOUNTING_SETTING_KEYS.BANK_JOURNAL]:
    'Code journal banque pour la comptabilisation des paiements, frais bancaires et règlements fournisseurs',
  [ACCOUNTING_SETTING_KEYS.CASH_JOURNAL]:
    'Code journal caisse pour la comptabilisation des encaissements (D328)',
  [ACCOUNTING_SETTING_KEYS.PURCHASES_JOURNAL]:
    'Code journal achats pour la comptabilisation des factures fournisseurs',
  [ACCOUNTING_SETTING_KEYS.RAS]:
    'Code compte GL pour la RAS retenue sur règlement fournisseur (défaut 442)',
  [ACCOUNTING_SETTING_KEYS.VAT_INPUT]:
    'Code compte GL pour la TVA déductible sur factures fournisseurs (défaut 4366)',
  [ACCOUNTING_SETTING_KEYS.FODEC]:
    'Code compte GL pour la FODEC collectée sur ventes (défaut 4368)',
  [ACCOUNTING_SETTING_KEYS.TIMBRE]:
    'Code compte GL pour le timbre fiscal sur ventes (défaut 4368)',
  [ACCOUNTING_SETTING_KEYS.PPE_EXPENSE]:
    'Code compte GL pour la consommation EPI / vêtements de travail (défaut 6063)',
  [ACCOUNTING_SETTING_KEYS.PPE_STOCK]:
    'Compte GL de stock crédité à la sortie d’un EPI (défaut 31)',
  [ACCOUNTING_SETTING_KEYS.PAYROLL_EMPLOYER_CHARGES]:
    'Code compte GL des charges patronales de sécurité sociale (défaut 645)',
  [ACCOUNTING_SETTING_KEYS.PAYROLL_EXPENSE]:
    'Code compte GL des salaires bruts — charges de personnel (défaut 641)',
  [ACCOUNTING_SETTING_KEYS.PAYROLL_SOCIAL]:
    'Code compte GL des organismes sociaux — CNSS à payer (défaut 431)',
  [ACCOUNTING_SETTING_KEYS.PAYROLL_TAX]:
    'Code compte GL de l’État — IRPP sur salaires à payer (défaut 447)',
};

/**
 * Resolve Finance→GL account/journal codes (D179).
 * Order: company set_value → set_def.defaultJson → code defaults.
 */
@Injectable()
export class AccountingGlMappingResolver {
  constructor(private readonly prisma: PrismaService) {}

  /** Idempotent set_def rows so Prefs PUT works without re-seed. */
  async ensureDefinitions(): Promise<void> {
    await ensureSetDefsOnce(
      this.prisma,
      'accounting.gl',
      Object.values(ACCOUNTING_SETTING_KEYS).map((key) => ({
        key,
        valueType: 'string',
        defaultJson: ACCOUNTING_SETTING_DEFAULTS[key],
        description: SETTING_META[key],
      })),
    );
  }

  async resolve(companyId: string): Promise<GlMappingCodes> {
    await this.ensureDefinitions();
    const keys = Object.values(ACCOUNTING_SETTING_KEYS);
    const scopeKey = buildScopeKey(SetLevel.COMPANY, { companyId });
    const [values, defs] = await Promise.all([
      this.prisma.setValue.findMany({
        where: {
          defKey: { in: keys },
          scopeKey,
          deletedAt: null,
        },
      }),
      this.prisma.setDef.findMany({ where: { key: { in: keys } } }),
    ]);
    const byKey = new Map(values.map((v) => [v.defKey, v.valueJson]));
    const defByKey = new Map(defs.map((d) => [d.key, d.defaultJson]));

    const read = (key: keyof typeof ACCOUNTING_SETTING_DEFAULTS): string => {
      const raw = byKey.has(key)
        ? byKey.get(key)
        : defByKey.has(key)
          ? defByKey.get(key)
          : ACCOUNTING_SETTING_DEFAULTS[key];
      if (typeof raw === 'string' && raw.trim()) return raw.trim();
      return ACCOUNTING_SETTING_DEFAULTS[key];
    };

    return {
      ar: read(ACCOUNTING_SETTING_KEYS.AR),
      bank: read(ACCOUNTING_SETTING_KEYS.BANK),
      cash: read(ACCOUNTING_SETTING_KEYS.CASH),
      revenue: read(ACCOUNTING_SETTING_KEYS.REVENUE),
      vat: read(ACCOUNTING_SETTING_KEYS.VAT),
      ap: read(ACCOUNTING_SETTING_KEYS.AP),
      payroll: read(ACCOUNTING_SETTING_KEYS.PAYROLL),
      employeeAdvance: read(ACCOUNTING_SETTING_KEYS.EMPLOYEE_ADVANCE),
      advance: read(ACCOUNTING_SETTING_KEYS.ADVANCE),
      expense: read(ACCOUNTING_SETTING_KEYS.EXPENSE),
      bankFee: read(ACCOUNTING_SETTING_KEYS.BANK_FEE),
      salesJournal: read(ACCOUNTING_SETTING_KEYS.SALES_JOURNAL),
      bankJournal: read(ACCOUNTING_SETTING_KEYS.BANK_JOURNAL),
      cashJournal: read(ACCOUNTING_SETTING_KEYS.CASH_JOURNAL),
      purchasesJournal: read(ACCOUNTING_SETTING_KEYS.PURCHASES_JOURNAL),
      ras: read(ACCOUNTING_SETTING_KEYS.RAS),
      vatInput: read(ACCOUNTING_SETTING_KEYS.VAT_INPUT),
      fodec: read(ACCOUNTING_SETTING_KEYS.FODEC),
      timbre: read(ACCOUNTING_SETTING_KEYS.TIMBRE),
      ppeExpense: read(ACCOUNTING_SETTING_KEYS.PPE_EXPENSE),
      ppeStock: read(ACCOUNTING_SETTING_KEYS.PPE_STOCK),
      payrollEmployerCharges: read(
        ACCOUNTING_SETTING_KEYS.PAYROLL_EMPLOYER_CHARGES,
      ),
      payrollExpense: read(ACCOUNTING_SETTING_KEYS.PAYROLL_EXPENSE),
      payrollSocial: read(ACCOUNTING_SETTING_KEYS.PAYROLL_SOCIAL),
      payrollTax: read(ACCOUNTING_SETTING_KEYS.PAYROLL_TAX),
    };
  }

  /**
   * Human company Prefs override for `accounting.gl.bank` (D197).
   * Seed/default alone is NOT enough to reveal treasury balances.
   */
  async companyBankGlOverride(
    companyId: string,
  ): Promise<{ configured: boolean; code: string | null }> {
    await this.ensureDefinitions();
    const scopeKey = buildScopeKey(SetLevel.COMPANY, { companyId });
    const row = await this.prisma.setValue.findFirst({
      where: {
        defKey: ACCOUNTING_SETTING_KEYS.BANK,
        scopeKey,
        deletedAt: null,
      },
    });
    if (!row) return { configured: false, code: null };
    const code = typeof row.valueJson === 'string' ? row.valueJson.trim() : '';
    if (!code) return { configured: false, code: null };
    return { configured: true, code };
  }
}
