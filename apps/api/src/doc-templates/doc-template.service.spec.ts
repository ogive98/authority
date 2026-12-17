import { BadRequestException } from '@nestjs/common';
import { PdfRendererService } from '../common/pdf-renderer.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildDefaultLayout, docTypeMeta } from './doc-template.metadata';
import { DocTemplateService } from './doc-template.service';

describe('DocTemplateService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const meta = docTypeMeta('INVOICE')!;
  const layout = buildDefaultLayout(meta);

  function build() {
    const prisma = {
      docTemplate: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        upsert: jest.fn(),
        deleteMany: jest.fn(),
      },
    };
    const pdfRenderer = { render: jest.fn() };
    const service = new DocTemplateService(
      prisma as unknown as PrismaService,
      pdfRenderer as unknown as PdfRendererService,
    );
    return { prisma, pdfRenderer, service };
  }

  it('list returns a default template for every doc type when nothing is stored', async () => {
    const { prisma, service } = build();
    prisma.docTemplate.findMany.mockResolvedValue([]);

    const result = await service.list(companyId);

    expect(prisma.docTemplate.findMany).toHaveBeenCalledWith({
      where: { companyId },
      orderBy: { updatedAt: 'desc' },
    });
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.every((i) => i.template.isDefault)).toBe(true);
    const invoice = result.items.find((i) => i.meta.docType === 'INVOICE');
    expect(invoice?.template.version).toBe(0);
  });

  it('getOne rejects an unknown document type', async () => {
    const { prisma, service } = build();
    await expect(service.getOne(companyId, 'NOT_A_DOC')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.docTemplate.findUnique).not.toHaveBeenCalled();
  });

  it('getOne normalizes a stored template', async () => {
    const { prisma, service } = build();
    prisma.docTemplate.findUnique.mockResolvedValue({
      name: 'Facture maison',
      layoutJson: layout,
      active: true,
      version: 3,
      updatedAt: new Date('2026-12-17T09:00:00.000Z'),
    });

    const result = await service.getOne(companyId, 'invoice');

    expect(result.meta.docType).toBe('INVOICE');
    expect(result.template.isDefault).toBe(false);
    expect(result.template.name).toBe('Facture maison');
    expect(result.template.version).toBe(3);
    expect(result.template.layoutJson.blocks.length).toBe(layout.blocks.length);
  });

  it('save rejects a layout without blocks', async () => {
    const { prisma, service } = build();
    await expect(
      service.save(companyId, 'INVOICE', { layoutJson: { blocks: [] } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.docTemplate.upsert).not.toHaveBeenCalled();
  });

  it('save upserts the template with company and type keys', async () => {
    const { prisma, service } = build();
    prisma.docTemplate.upsert.mockResolvedValue({
      name: 'Facture maison',
      layoutJson: layout,
      active: true,
      version: 1,
      updatedAt: new Date(),
    });

    const result = await service.save(companyId, 'invoice', {
      layoutJson: layout,
      name: '  Facture maison  ',
    });

    const call = prisma.docTemplate.upsert.mock.calls[0][0];
    expect(call.where).toEqual({
      companyId_docType: { companyId, docType: 'INVOICE' },
    });
    expect(call.create).toEqual(
      expect.objectContaining({
        companyId,
        docType: 'INVOICE',
        name: 'Facture maison',
        active: true,
        version: 1,
      }),
    );
    expect(call.update).toEqual(
      expect.objectContaining({
        name: 'Facture maison',
        version: { increment: 1 },
      }),
    );
    expect(call.update).not.toHaveProperty('active');
    expect(result.template.version).toBe(1);
  });

  it('reset deletes stored templates and returns the default view', async () => {
    const { prisma, service } = build();
    prisma.docTemplate.deleteMany.mockResolvedValue({ count: 1 });

    const result = await service.reset(companyId, 'INVOICE');

    expect(prisma.docTemplate.deleteMany).toHaveBeenCalledWith({
      where: { companyId, docType: 'INVOICE' },
    });
    expect(result.template.isDefault).toBe(true);
  });

  it('preview returns rendered HTML for the default or provided layout', () => {
    const { service } = build();
    const result = service.preview('INVOICE', layout);
    expect(result.meta.docType).toBe('INVOICE');
    expect(result.html).toContain('<');
  });

  it('resolveHtml falls back for unknown types and inactive or missing templates', async () => {
    const { prisma, service } = build();
    const fallback = '<p>historique</p>';

    await expect(
      service.resolveHtml(companyId, 'UNKNOWN', fallback, {}),
    ).resolves.toBe(fallback);
    expect(prisma.docTemplate.findUnique).not.toHaveBeenCalled();

    prisma.docTemplate.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.resolveHtml(companyId, 'INVOICE', fallback, {}),
    ).resolves.toBe(fallback);

    prisma.docTemplate.findUnique.mockResolvedValueOnce({
      active: false,
      layoutJson: layout,
    });
    await expect(
      service.resolveHtml(companyId, 'INVOICE', fallback, {}),
    ).resolves.toBe(fallback);
  });

  it('resolveHtml renders the active custom template and swallows errors', async () => {
    const { prisma, service } = build();
    const fallback = '<p>historique</p>';

    prisma.docTemplate.findUnique.mockResolvedValueOnce({
      active: true,
      layoutJson: layout,
    });
    const html = await service.resolveHtml(companyId, 'INVOICE', fallback, {
      __docPayload: { fields: { invoiceNumber: 'FA-2026-0001' }, lines: [] },
    });
    expect(html).not.toBe(fallback);
    expect(html).toContain('<');

    prisma.docTemplate.findUnique.mockRejectedValueOnce(new Error('db down'));
    await expect(
      service.resolveHtml(companyId, 'INVOICE', fallback, {}),
    ).resolves.toBe(fallback);
  });

  it('previewPdf delegates rendering to PdfRendererService', async () => {
    const { pdfRenderer, service } = build();
    const pdf = Buffer.from('%PDF-1.4');
    pdfRenderer.render.mockResolvedValue(pdf);

    await expect(service.previewPdf('INVOICE', layout)).resolves.toBe(pdf);
    expect(pdfRenderer.render).toHaveBeenCalledWith(expect.any(String));
  });
});
