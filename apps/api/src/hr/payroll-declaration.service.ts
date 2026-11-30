import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { round3 } from '../tax/tax.service';
import { currentPeriodYm, normalizePeriodYm } from './cnss-calc';
import { HR_ERROR_CODES } from './hr.constants';
import { HrException } from './hr.exception';

export type PayrollDeclarationKind = 'CNSS' | 'IRPP';

export type PayrollDeclarationLineDto = {
  bulletinId: string;
  number: string;
  employeeId: string;
  employeeName: string;
  matricule: string | null;
  contractNumber: string;
  wageBase: number;
  cnssEmployee: number;
  cnssEmployer: number;
  irppMonthly: number;
  netPaid: number;
};

export type PayrollDeclarationTotalsDto = {
  count: number;
  wageBase: number;
  cnssEmployee: number;
  cnssEmployer: number;
  irppMonthly: number;
  netPaid: number;
};

export type PayrollDeclarationDto = {
  kind: PayrollDeclarationKind;
  periodYm: string;
  currency: 'TND';
  lines: PayrollDeclarationLineDto[];
  totals: PayrollDeclarationTotalsDto;
};

/**
 * P4 — Déclarations périodiques CNSS / IRPP dérivées des bulletins persistés.
 * Ce sont des états internes de contrôle, pas la transmission officielle TEJ.
 */
@Injectable()
export class PayrollDeclarationService {
  constructor(private readonly prisma: PrismaService) {}

  async declaration(
    companyId: string,
    kind: PayrollDeclarationKind,
    periodYmRaw?: string,
  ): Promise<PayrollDeclarationDto> {
    const periodYm = this.requirePeriod(periodYmRaw);
    const rows = await this.prisma.hrBulletin.findMany({
      where: { companyId, periodYm, deletedAt: null },
      include: {
        employee: { select: { displayName: true, matricule: true } },
        contract: { select: { number: true } },
      },
      orderBy: [
        { employee: { displayName: 'asc' } },
        { contract: { number: 'asc' } },
      ],
    });

    const lines: PayrollDeclarationLineDto[] = rows.map((row) => {
      const netPay = Number(row.netPay);
      const advanceDeduction = Number(row.advanceDeduction);
      return {
        bulletinId: row.id,
        number: row.number,
        employeeId: row.employeeId,
        employeeName: row.employee.displayName,
        matricule: row.employee.matricule ?? null,
        contractNumber: row.contract.number,
        wageBase: Number(row.wageBase),
        cnssEmployee: Number(row.cnssEmployeeAmount),
        cnssEmployer: Number(row.cnssEmployerAmount),
        irppMonthly: Number(row.irppMonthly),
        netPaid:
          row.netPaid != null
            ? Number(row.netPaid)
            : round3(netPay - advanceDeduction),
      };
    });

    const totals = lines.reduce<PayrollDeclarationTotalsDto>(
      (acc, line) => ({
        count: acc.count + 1,
        wageBase: round3(acc.wageBase + line.wageBase),
        cnssEmployee: round3(acc.cnssEmployee + line.cnssEmployee),
        cnssEmployer: round3(acc.cnssEmployer + line.cnssEmployer),
        irppMonthly: round3(acc.irppMonthly + line.irppMonthly),
        netPaid: round3(acc.netPaid + line.netPaid),
      }),
      {
        count: 0,
        wageBase: 0,
        cnssEmployee: 0,
        cnssEmployer: 0,
        irppMonthly: 0,
        netPaid: 0,
      },
    );

    return { kind, periodYm, currency: 'TND', lines, totals };
  }

  async declarationCsv(
    companyId: string,
    kind: PayrollDeclarationKind,
    periodYmRaw?: string,
  ): Promise<{ filename: string; csv: string }> {
    const data = await this.declaration(companyId, kind, periodYmRaw);
    const header =
      kind === 'CNSS'
        ? [
            'Bulletin',
            'Matricule',
            'Employe',
            'Contrat',
            'Base TND',
            'CNSS salarie TND',
            'CNSS employeur TND',
            'Total CNSS TND',
          ]
        : [
            'Bulletin',
            'Matricule',
            'Employe',
            'Contrat',
            'Base TND',
            'IRPP mensuel TND',
            'Net a payer TND',
          ];
    const rows: string[][] = data.lines.map((line) =>
      kind === 'CNSS'
        ? [
            line.number,
            line.matricule ?? '',
            line.employeeName,
            line.contractNumber,
            fmt(line.wageBase),
            fmt(line.cnssEmployee),
            fmt(line.cnssEmployer),
            fmt(round3(line.cnssEmployee + line.cnssEmployer)),
          ]
        : [
            line.number,
            line.matricule ?? '',
            line.employeeName,
            line.contractNumber,
            fmt(line.wageBase),
            fmt(line.irppMonthly),
            fmt(line.netPaid),
          ],
    );
    const total =
      kind === 'CNSS'
        ? [
            'TOTAL',
            '',
            `${data.totals.count} bulletins`,
            '',
            fmt(data.totals.wageBase),
            fmt(data.totals.cnssEmployee),
            fmt(data.totals.cnssEmployer),
            fmt(round3(data.totals.cnssEmployee + data.totals.cnssEmployer)),
          ]
        : [
            'TOTAL',
            '',
            `${data.totals.count} bulletins`,
            '',
            fmt(data.totals.wageBase),
            fmt(data.totals.irppMonthly),
            fmt(data.totals.netPaid),
          ];
    const csv = [header, ...rows, total]
      .map((row) => row.map(csvCell).join(';'))
      .join('\r\n');
    return {
      filename: `declaration-${kind.toLowerCase()}-${data.periodYm}.csv`,
      csv: `\uFEFF${csv}\r\n`,
    };
  }

  private requirePeriod(periodYmRaw?: string): string {
    const normalized = periodYmRaw ? normalizePeriodYm(periodYmRaw) : null;
    if (periodYmRaw && !normalized) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_INVALID_PERIOD,
        'periodYm must be YYYY-MM.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return normalized ?? currentPeriodYm();
  }
}

function fmt(value: number): string {
  return value.toFixed(3);
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
