import { PrismaService } from '../prisma/prisma.service';
import { LABELS_ERROR_CODES } from './labels.constants';
import { LabelsException } from './labels.exception';
import { LabelsService } from './labels.service';

describe('LabelsService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';

  function build() {
    const prisma = {
      lblTemplate: {
        findMany: jest.fn(),
        create: jest.fn(),
        findFirst: jest.fn(),
      },
      lblPrintLog: { findMany: jest.fn(), create: jest.fn() },
    };
    const service = new LabelsService(prisma as unknown as PrismaService);
    return { prisma, service };
  }

  it('renderLabel throws LBL.NOT_FOUND when template is missing for the company', async () => {
    const { prisma, service } = build();
    prisma.lblTemplate.findFirst.mockResolvedValue(null);

    await expect(
      service.renderLabel(companyId, { templateId: 't1' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: LABELS_ERROR_CODES.NOT_FOUND }),
    });
    await expect(
      service.renderLabel(companyId, { templateId: 't1' }),
    ).rejects.toBeInstanceOf(LabelsException);
    expect(prisma.lblTemplate.findFirst).toHaveBeenCalledWith({
      where: { id: 't1', companyId },
    });
    expect(prisma.lblPrintLog.create).not.toHaveBeenCalled();
  });

  it('renderLabel substitutes every placeholder and logs the print', async () => {
    const { prisma, service } = build();
    prisma.lblTemplate.findFirst.mockResolvedValue({
      id: 't1',
      zpl: '^FD{lot}^FS^FD{lot}^FS^FD{qty}^FS',
    });
    prisma.lblPrintLog.create.mockResolvedValue({ id: 'log1' });

    const result = await service.renderLabel(companyId, {
      templateId: 't1',
      lotId: 'lot-1',
      data: { lot: 'L-26-01', qty: 12 },
      printerName: 'Zebra',
    });

    expect(result.zpl).toBe('^FDL-26-01^FS^FDL-26-01^FS^FD12^FS');
    expect(prisma.lblPrintLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId,
        templateId: 't1',
        lotId: 'lot-1',
        data: { lot: 'L-26-01', qty: 12 },
        status: 'PRINTED',
        printerName: 'Zebra',
        printedAt: expect.any(Date),
      }),
    });
  });

  it('renderLabel leaves placeholders untouched when no data is given', async () => {
    const { prisma, service } = build();
    prisma.lblTemplate.findFirst.mockResolvedValue({
      id: 't1',
      zpl: '^FD{lot}^FS',
    });
    prisma.lblPrintLog.create.mockResolvedValue({ id: 'log1' });

    const result = await service.renderLabel(companyId, { templateId: 't1' });
    expect(result.zpl).toBe('^FD{lot}^FS');
  });

  it('listTemplates and listLogs scope to company', async () => {
    const { prisma, service } = build();
    prisma.lblTemplate.findMany.mockResolvedValue([]);
    prisma.lblPrintLog.findMany.mockResolvedValue([]);

    await service.listTemplates(companyId);
    await service.listLogs(companyId);

    expect(prisma.lblTemplate.findMany).toHaveBeenCalledWith({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
    expect(prisma.lblPrintLog.findMany).toHaveBeenCalledWith({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  });
});
