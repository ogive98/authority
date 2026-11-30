import { Prisma } from '@prisma/client';
import { HR_ERROR_CODES } from './hr.constants';
import { PayrollDeclarationService } from './payroll-declaration.service';

const companyId = '11111111-1111-1111-1111-111111111111';

function bulletinRow(
  id: string,
  overrides: Partial<{
    netPaid: Prisma.Decimal | null;
    advanceDeduction: Prisma.Decimal;
  }> = {},
) {
  return {
    id,
    companyId,
    periodYm: '2026-11',
    employeeId: `employee-${id}`,
    contractId: `contract-${id}`,
    number: `BUL-2026-11-000${id}`,
    wageBase: new Prisma.Decimal('1000.000'),
    cnssEmployeeAmount: new Prisma.Decimal('91.700'),
    cnssEmployerAmount: new Prisma.Decimal('165.700'),
    irppMonthly: new Prisma.Decimal('50.000'),
    netPay: new Prisma.Decimal('858.300'),
    advanceDeduction: overrides.advanceDeduction ?? new Prisma.Decimal('0.000'),
    netPaid: overrides.netPaid ?? null,
    employee: { displayName: `Employé ${id}`, matricule: `M-${id}` },
    contract: { number: `CTR-${id}` },
  };
}

function build(rows: ReturnType<typeof bulletinRow>[]) {
  const prisma = {
    hrBulletin: { findMany: jest.fn().mockResolvedValue(rows) },
  };
  const service = new PayrollDeclarationService(prisma as never);
  return { prisma, service };
}

describe('PayrollDeclarationService', () => {
  it('builds CNSS declaration with line mapping and totals', async () => {
    const { service } = build([
      bulletinRow('1'),
      bulletinRow('2', { advanceDeduction: new Prisma.Decimal('100.000') }),
    ]);
    const out = await service.declaration(companyId, 'CNSS', '2026-11');
    expect(out.kind).toBe('CNSS');
    expect(out.lines).toHaveLength(2);
    expect(out.lines[0]).toMatchObject({
      bulletinId: '1',
      employeeName: 'Employé 1',
      matricule: 'M-1',
      contractNumber: 'CTR-1',
      wageBase: 1000,
      cnssEmployee: 91.7,
      cnssEmployer: 165.7,
      netPaid: 858.3,
    });
    expect(out.lines[1].netPaid).toBe(758.3);
    expect(out.totals).toEqual({
      count: 2,
      wageBase: 2000,
      cnssEmployee: 183.4,
      cnssEmployer: 331.4,
      irppMonthly: 100,
      netPaid: 1616.6,
    });
  });

  it('rejects invalid period', async () => {
    const { service } = build([]);
    await expect(
      service.declaration(companyId, 'IRPP', '2026-13'),
    ).rejects.toMatchObject({
      code: HR_ERROR_CODES.BULLETIN_INVALID_PERIOD,
      status: 400,
    });
  });

  it('exports CNSS CSV with header, lines and total', async () => {
    const { service } = build([bulletinRow('1')]);
    const out = await service.declarationCsv(companyId, 'CNSS', '2026-11');
    expect(out.filename).toBe('declaration-cnss-2026-11.csv');
    const lines = out.csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('"CNSS salarie TND"');
    expect(lines[0]).toContain('"CNSS employeur TND"');
    expect(lines[1]).toContain('"BUL-2026-11-0001"');
    expect(lines[2]).toContain('"TOTAL"');
    expect(lines[2]).toContain('"257.400"');
  });

  it('exports IRPP CSV with monthly tax and net columns', async () => {
    const { service } = build([bulletinRow('1')]);
    const out = await service.declarationCsv(companyId, 'IRPP', '2026-11');
    expect(out.filename).toBe('declaration-irpp-2026-11.csv');
    const lines = out.csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines[0]).toContain('"IRPP mensuel TND"');
    expect(lines[0]).toContain('"Net a payer TND"');
    expect(lines[1]).toContain('"50.000"');
    expect(lines[1]).toContain('"858.300"');
  });
});
