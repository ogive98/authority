import { HrPpeIssueStatus, Prisma } from '@prisma/client';
import { HR_ERROR_CODES, HR_EVENT_TYPES } from './hr.constants';
import { HrPpeService } from './hr-ppe.service';

describe('HrPpeService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const employeeId = '22222222-2222-2222-2222-222222222222';
  const itemId = '33333333-3333-3333-3333-333333333333';
  const issueId = '44444444-4444-4444-4444-444444444444';
  const userId = '55555555-5555-5555-5555-555555555555';

  const employee = {
    id: employeeId,
    matricule: 'E-001',
    displayName: 'Amine Ben Ali',
    status: 'ACTIVE',
  };

  function item(overrides: Record<string, unknown> = {}) {
    return {
      id: itemId,
      companyId,
      code: 'BOTTE-42',
      name: 'Bottes de sécurité',
      category: 'FOOTWEAR',
      size: '42',
      unit: 'PAIRE',
      onHand: new Prisma.Decimal('10.000'),
      minQty: new Prisma.Decimal('2.000'),
      unitCost: new Prisma.Decimal('45.000'),
      active: true,
      version: 0,
      createdAt: new Date('2026-11-01T10:00:00.000Z'),
      updatedAt: new Date('2026-11-01T10:00:00.000Z'),
      deletedAt: null,
      ...overrides,
    };
  }

  function issueRow(overrides: Record<string, unknown> = {}) {
    return {
      id: issueId,
      companyId,
      employeeId,
      itemId,
      quantity: new Prisma.Decimal('2.000'),
      issuedAt: new Date('2026-11-05T00:00:00.000Z'),
      condition: 'NEW',
      status: HrPpeIssueStatus.ISSUED,
      returnedAt: null as Date | null,
      returnCondition: null as string | null,
      acknowledgedAt: null as Date | null,
      acknowledgedByName: null as string | null,
      dischargeDocumentId: null as string | null,
      unitCost: new Prisma.Decimal('45.000'),
      glEntryId: 'entry-1' as string | null,
      glEntryNumber: 'OD-2026-0001' as string | null,
      glSkipReason: null as string | null,
      notes: null as string | null,
      createdByUserId: userId,
      version: 1,
      createdAt: new Date('2026-11-05T09:00:00.000Z'),
      updatedAt: new Date('2026-11-05T09:00:00.000Z'),
      deletedAt: null,
      employee: {
        displayName: employee.displayName,
        matricule: employee.matricule,
      },
      item: {
        code: 'BOTTE-42',
        name: 'Bottes de sécurité',
        size: '42',
        unit: 'PAIRE',
      },
      ...overrides,
    };
  }

  function build() {
    const prisma = {
      hrEmployee: { findFirst: jest.fn().mockResolvedValue(employee) },
      hrPpeItem: {
        findFirst: jest.fn().mockResolvedValue(item()),
        findMany: jest.fn().mockResolvedValue([item()]),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      hrPpeReceipt: { create: jest.fn() },
      hrPpeIssue: {
        findFirst: jest.fn().mockResolvedValue(issueRow()),
        findMany: jest.fn().mockResolvedValue([issueRow()]),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) =>
          issueRow(data),
        ),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) =>
          issueRow(data),
        ),
      },
      $transaction: jest.fn(
        async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
          fn(prisma),
      ),
    };

    const accAccount = {
      findFirst: jest.fn(async ({ where }: { where: { code: string } }) => ({
        id: where.code === '31' ? 'acc-31' : 'acc-6063',
        code: where.code,
      })),
    };
    const accJournal = {
      findFirst: jest.fn().mockResolvedValue({ id: 'j-od' }),
    };
    const accFiscalPeriod = {
      findFirst: jest.fn().mockResolvedValue({ id: 'period-1' }),
    };
    Object.assign(prisma, { accAccount, accJournal, accFiscalPeriod });

    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'entry-1' }),
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'entry-1', number: 'OD-2026-0001' }),
    };
    const glMapping = {
      resolve: jest.fn().mockResolvedValue({
        ppeExpense: '6063',
        ppeStock: '31',
      }),
    };
    const dischargePdf = {
      generateAndPersist: jest.fn().mockResolvedValue({
        documentId: 'doc-1',
        buffer: Buffer.from(''),
        filename: 'd.pdf',
      }),
    };

    const service = new HrPpeService(
      prisma as never,
      outbox as never,
      accounting as never,
      glMapping as never,
      dischargePdf as never,
    );
    return { service, prisma, outbox, accounting, glMapping, dischargePdf };
  }

  it('issues PPE, decrements stock and posts Dr 6063 / Cr 31', async () => {
    const { service, prisma, accounting, outbox } = build();

    const result = await service.createIssue(companyId, userId, {
      employeeId,
      itemId,
      quantity: 2,
      issuedAt: '2026-11-05',
    });

    expect(prisma.hrPpeItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: itemId,
          onHand: { gte: expect.anything() },
        }),
        data: expect.objectContaining({
          onHand: { decrement: expect.anything() },
        }),
      }),
    );
    const [, dto] = accounting.createEntry.mock.calls[0];
    expect(dto.sourceType).toBe('hr_ppe_issue');
    expect(dto.lines).toEqual([
      expect.objectContaining({ accountId: 'acc-6063', debit: 90, credit: 0 }),
      expect.objectContaining({ accountId: 'acc-31', debit: 0, credit: 90 }),
    ]);
    expect(accounting.postEntry).toHaveBeenCalledWith(
      companyId,
      'entry-1',
      expect.anything(),
    );
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: HR_EVENT_TYPES.PPE_ISSUED }),
    );
    expect(result.glEntryNumber).toBe('OD-2026-0001');
    expect(result.amount).toBe('90.000');
  });

  it('refuses an issue when stock is insufficient', async () => {
    const { service, prisma, accounting } = build();
    prisma.hrPpeItem.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.createIssue(companyId, userId, {
        employeeId,
        itemId,
        quantity: 99,
        issuedAt: '2026-11-05',
      }),
    ).rejects.toMatchObject({
      response: { code: HR_ERROR_CODES.PPE_STOCK_INSUFFICIENT },
    });
    expect(prisma.hrPpeIssue.create).not.toHaveBeenCalled();
    expect(accounting.createEntry).not.toHaveBeenCalled();
  });

  it('skips accounting when the item has no unit cost', async () => {
    const { service, prisma, accounting } = build();
    prisma.hrPpeItem.findFirst.mockResolvedValue(item({ unitCost: null }));

    const result = await service.createIssue(companyId, userId, {
      employeeId,
      itemId,
      quantity: 1,
      issuedAt: '2026-11-05',
    });

    expect(accounting.createEntry).not.toHaveBeenCalled();
    expect(result.glSkipReason).toContain('Coût unitaire');
  });

  it('returns equipment, restores stock and reverses the entry', async () => {
    const { service, prisma, accounting } = build();

    await service.returnIssue(companyId, userId, issueId, {
      returnedAt: '2026-11-07',
      condition: 'WORN',
    });

    expect(prisma.hrPpeItem.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: itemId },
        data: expect.objectContaining({
          onHand: { increment: expect.anything() },
        }),
      }),
    );
    const [, dto] = accounting.createEntry.mock.calls[0];
    expect(dto.sourceType).toBe('hr_ppe_return');
    expect(dto.sourceId).toBe(issueId);
    expect(dto.lines).toEqual([
      expect.objectContaining({ accountId: 'acc-31', debit: 90, credit: 0 }),
      expect.objectContaining({ accountId: 'acc-6063', debit: 0, credit: 90 }),
    ]);
  });

  it('refuses to return an issue that is no longer ISSUED', async () => {
    const { service, prisma } = build();
    prisma.hrPpeIssue.findFirst.mockResolvedValue(
      issueRow({ status: HrPpeIssueStatus.RETURNED }),
    );

    await expect(
      service.returnIssue(companyId, userId, issueId, {
        returnedAt: '2026-11-07',
      }),
    ).rejects.toMatchObject({
      response: { code: HR_ERROR_CODES.PPE_ISSUE_INVALID_STATUS },
    });
  });

  it('acknowledges only the employee own issue and archives the discharge', async () => {
    const { service, prisma, dischargePdf } = build();
    prisma.hrPpeIssue.findFirst.mockResolvedValue(issueRow());

    const result = await service.acknowledgeForEmployee(
      companyId,
      employeeId,
      issueId,
      employeeId,
    );

    expect(prisma.hrPpeIssue.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: issueId, companyId, employeeId }),
      }),
    );
    expect(dischargePdf.generateAndPersist).toHaveBeenCalledWith(
      companyId,
      employeeId,
      issueId,
    );
    expect(result.dischargeDocumentId).toBe('doc-1');
  });

  it('rejects acknowledgement for an issue owned by another employee', async () => {
    const { service, prisma } = build();
    prisma.hrPpeIssue.findFirst.mockResolvedValue(null);

    await expect(
      service.acknowledgeForEmployee(
        companyId,
        employeeId,
        issueId,
        employeeId,
      ),
    ).rejects.toMatchObject({
      response: { code: HR_ERROR_CODES.PPE_ISSUE_NOT_FOUND },
    });
  });
});
