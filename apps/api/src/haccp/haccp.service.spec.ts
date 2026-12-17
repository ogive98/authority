import { PrismaService } from '../prisma/prisma.service';
import { HaccpService } from './haccp.service';

describe('HaccpService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const year = new Date().getFullYear();

  function build() {
    const prisma = {
      hcpCcp: { findMany: jest.fn(), create: jest.fn() },
      hcpRecord: { findMany: jest.fn(), create: jest.fn() },
      hcpAudit: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
    };
    const service = new HaccpService(prisma as unknown as PrismaService);
    return { prisma, service };
  }

  it('listCcps scopes to company', async () => {
    const { prisma, service } = build();
    prisma.hcpCcp.findMany.mockResolvedValue([]);
    await service.listCcps(companyId);
    expect(prisma.hcpCcp.findMany).toHaveBeenCalledWith({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('createCcp forwards the definition with company', async () => {
    const { prisma, service } = build();
    prisma.hcpCcp.create.mockResolvedValue({ id: 'ccp1' });
    await service.createCcp(companyId, {
      code: 'CCP-01',
      name: 'Pasteurisation',
      criticalLimit: '72',
      unit: '°C',
    });
    expect(prisma.hcpCcp.create).toHaveBeenCalledWith({
      data: {
        companyId,
        code: 'CCP-01',
        name: 'Pasteurisation',
        criticalLimit: '72',
        unit: '°C',
      },
    });
  });

  it('listRecords filters by ccpId only when provided', async () => {
    const { prisma, service } = build();
    prisma.hcpRecord.findMany.mockResolvedValue([]);

    await service.listRecords(companyId);
    expect(prisma.hcpRecord.findMany).toHaveBeenLastCalledWith({
      where: { companyId },
      orderBy: { recordedAt: 'desc' },
      take: 100,
    });

    await service.listRecords(companyId, 'ccp1');
    expect(prisma.hcpRecord.findMany).toHaveBeenLastCalledWith({
      where: { companyId, ccpId: 'ccp1' },
      orderBy: { recordedAt: 'desc' },
      take: 100,
    });
  });

  it('createRecord parses the numeric value and the timestamp', async () => {
    const { prisma, service } = build();
    prisma.hcpRecord.create.mockResolvedValue({ id: 'r1' });

    await service.createRecord(companyId, {
      ccpId: 'ccp1',
      value: '73.5',
      inSpec: true,
      recordedBy: 'u1',
      recordedAt: '2026-12-17T08:30:00.000Z',
      notes: 'OK',
    });

    expect(prisma.hcpRecord.create).toHaveBeenCalledWith({
      data: {
        companyId,
        ccpId: 'ccp1',
        value: 73.5,
        inSpec: true,
        recordedBy: 'u1',
        recordedAt: new Date('2026-12-17T08:30:00.000Z'),
        notes: 'OK',
      },
    });
  });

  it('createAudit numbers sequentially and defaults to PLANNED', async () => {
    const { prisma, service } = build();
    prisma.hcpAudit.count.mockResolvedValue(0);
    prisma.hcpAudit.create.mockResolvedValue({ id: 'a1' });

    await service.createAudit(companyId, {
      auditDate: '2026-12-20',
      auditor: 'u1',
    });

    expect(prisma.hcpAudit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId,
        number: `HCP-AUD-${year}-0001`,
        auditDate: new Date('2026-12-20'),
        auditor: 'u1',
        status: 'PLANNED',
      }),
    });
  });
});
