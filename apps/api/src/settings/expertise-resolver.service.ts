import { Injectable } from '@nestjs/common';
import { taxFromHt } from '../tax/tax.service';
import {
  EXPERTISE_CATALOG,
  isExpertiseWritableKey,
  type ExpertiseSlotKey,
  type ExpertiseSlotStatus,
} from './settings.constants';
import { SettingsService, type ExpertiseSlotDto } from './settings.service';

/**
 * Consumer API for Tax / Finance / Payroll (D092).
 * Returns null when PENDING — never invents rates.
 */
@Injectable()
export class ExpertiseResolverService {
  constructor(private readonly settings: SettingsService) {}

  async list(companyId: string) {
    return this.settings.listExpertise(companyId);
  }

  async getSlot(
    companyId: string,
    slotKey: string,
  ): Promise<ExpertiseSlotDto | null> {
    const catalog = await this.settings.listExpertise(companyId);
    return catalog.items.find((i) => i.key === slotKey) ?? null;
  }

  /**
   * Only VALIDATED slots with a non-empty value — safe for calculation consumers.
   */
  async getValidated(
    companyId: string,
    slotKey: ExpertiseSlotKey | (string & {}),
  ): Promise<ValidatedExpertise | null> {
    const slot = await this.getSlot(companyId, slotKey);
    if (!slot || slot.status !== 'VALIDATED') return null;
    if (!slot.valueSummary?.trim()) return null;
    return {
      key: slot.key,
      domain: slot.domain,
      label: slot.label,
      valueLabel: slot.valueSummary,
      lawRef: slot.lawRef,
      rateBps: slot.rateBps,
      amountMilli: slot.amountMilli,
      expertValidatedAt: slot.expertValidatedAt,
    };
  }

  /** Convenience: FODEC for invoicing — null if expert not yet entered. */
  async getFodec(companyId: string): Promise<ValidatedExpertise | null> {
    return this.getValidated(companyId, 'tax.fodec');
  }

  /** Convenience: timbre — null if expert not yet entered. */
  async getTimbre(companyId: string): Promise<ValidatedExpertise | null> {
    return this.getValidated(companyId, 'tax.timbre');
  }

  /** RAS (retenue à la source) — null unless Prefs VALIDATED (D246). */
  async getRas(companyId: string): Promise<ValidatedExpertise | null> {
    return this.getValidated(companyId, 'tax.ras');
  }

  /**
   * TEJ déclaration params — null unless Prefs VALIDATED (D246).
   * Never implies transmission API availability.
   */
  async getTej(companyId: string): Promise<ValidatedExpertise | null> {
    return this.getValidated(companyId, 'tax.tej');
  }

  /**
   * Preview RAS withholding on a base amount — 0 / applied:false when PENDING.
   * Does not invent rates; does not persist; no TEJ XML/transmission.
   */
  async previewRas(
    companyId: string,
    baseAmount: number,
  ): Promise<{
    applied: boolean;
    amount: number;
    rateBps: number | null;
    ras: ValidatedExpertise | null;
  }> {
    const ras = await this.getRas(companyId);
    if (
      !ras ||
      ras.rateBps == null ||
      !Number.isFinite(baseAmount) ||
      baseAmount <= 0
    ) {
      return { applied: false, amount: 0, rateBps: null, ras };
    }
    const amount = taxFromHt(baseAmount, ras.rateBps);
    return { applied: true, amount, rateBps: ras.rateBps, ras };
  }

  /** HR contribution slots — all PENDING until expert (D195 split CNSS). */
  async getHrContributionSnapshot(companyId: string): Promise<{
    cnssEmployee: ValidatedExpertise | null;
    cnssEmployer: ValidatedExpertise | null;
    cnssCeiling: ValidatedExpertise | null;
    irpp: ValidatedExpertise | null;
    tfp: ValidatedExpertise | null;
    foprolos: ValidatedExpertise | null;
    pendingKeys: string[];
  }> {
    const [cnssEmployee, cnssEmployer, cnssCeiling, irpp, tfp, foprolos] =
      await Promise.all([
        this.getValidated(companyId, 'hr.cnss.employee'),
        this.getValidated(companyId, 'hr.cnss.employer'),
        this.getValidated(companyId, 'hr.cnss.ceiling'),
        this.getValidated(companyId, 'hr.irpp'),
        this.getValidated(companyId, 'hr.tfp'),
        this.getValidated(companyId, 'hr.foprolos'),
      ]);
    const validated = new Set(
      [cnssEmployee, cnssEmployer, cnssCeiling, irpp, tfp, foprolos]
        .filter(Boolean)
        .map((v) => v!.key),
    );
    const pendingKeys = EXPERTISE_CATALOG.filter(
      (s) =>
        isExpertiseWritableKey(s.key) &&
        s.domain === 'hr' &&
        !validated.has(s.key),
    ).map((s) => s.key);

    return {
      cnssEmployee,
      cnssEmployer,
      cnssCeiling,
      irpp,
      tfp,
      foprolos,
      pendingKeys,
    };
  }
}

export type ValidatedExpertise = {
  key: string;
  domain: string;
  label: string;
  valueLabel: string;
  lawRef: string | null;
  rateBps: number | null;
  amountMilli: number | null;
  expertValidatedAt: string | null;
};

export type { ExpertiseSlotStatus };
