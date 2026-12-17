import { tunisDateIso } from "../common/tunis-date";
import { Injectable, Logger } from '@nestjs/common';
import type { FltVehicleLog, TaxCode } from '@prisma/client';
import { ApBillService } from '../finance/ap-bill.service';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_FUEL_VAT_PCT = 19;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

@Injectable()
export class FleetFuelAccountingService {
  private readonly logger = new Logger(FleetFuelAccountingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly apBills: ApBillService,
  ) {}

  /**
   * Posts one AP bill per fuel log (expense + deductible VAT + supplier debt).
   * Returns the bill id, or null when the log carries no positive amount.
   */
  async postFuelBill(
    companyId: string,
    log: FltVehicleLog,
    plate: string,
  ): Promise<string | null> {
    const amountTtc = log.amountTnd ? Number(log.amountTnd.toString()) : 0;
    if (log.kind !== 'FUEL' || !(amountTtc > 0)) return null;

    const vatRatePct =
      log.vatRatePct !== null
        ? Number(log.vatRatePct.toString())
        : DEFAULT_FUEL_VAT_PCT;
    const taxCode =
      vatRatePct > 0 ? await this.findTaxCode(companyId, vatRatePct) : null;
    const billDate = tunisDateIso(log.occurredAt);
    const label = `Carburant ${log.liters ? `${Number(log.liters.toString())} L — ` : ''}${plate}`;
    const vendorName =
      log.fuelStation?.trim() || `Station carburant — ${plate}`;

    const bill = taxCode
      ? await this.apBills.create(companyId, {
          vendorName,
          billDate,
          currency: 'TND',
          label,
          reference: `FLT-${log.id}`,
          lines: [
            {
              description: `Carburant — ${plate}`,
              amountHt: round3(amountTtc / (1 + vatRatePct / 100)),
              taxCodeId: taxCode.id,
            },
          ],
        })
      : await this.apBills.create(companyId, {
          vendorName,
          billDate,
          currency: 'TND',
          label,
          reference: `FLT-${log.id}`,
          amountTotal: round3(amountTtc),
        });

    await this.apBills.post(companyId, bill.id);
    this.logger.log(
      `Fuel log ${log.id} posted to AP bill ${bill.number} (${companyId})`,
    );
    return bill.id;
  }

  private async findTaxCode(
    companyId: string,
    vatRatePct: number,
  ): Promise<TaxCode | null> {
    const knownCode =
      vatRatePct === 19
        ? 'TVA19'
        : vatRatePct === 13
          ? 'TVA13'
          : vatRatePct === 7
            ? 'TVA7'
            : null;
    if (knownCode) {
      const exact = await this.prisma.taxCode.findFirst({
        where: { companyId, code: knownCode, deletedAt: null, active: true },
      });
      if (exact) return exact;
    }
    return this.prisma.taxCode.findFirst({
      where: {
        companyId,
        deletedAt: null,
        active: true,
        rates: {
          some: {
            rateBps: Math.round(vatRatePct * 100),
            status: 'VALIDATED',
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });
  }
}
