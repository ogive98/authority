import { ConflictException } from '@nestjs/common';
import { FinInvoiceStatus } from '@prisma/client';
import { DispatchService, normalizeWhatsAppPhone } from './dispatch.service';

describe('DispatchService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';
  const invoiceId = '33333333-3333-3333-3333-333333333333';
  const documentId = '44444444-4444-4444-4444-444444444444';
  const actor = {
    id: '55555555-5555-5555-5555-555555555555',
    displayName: 'Sami',
  };

  function build() {
    const prisma: any = {
      finInvoice: { findFirst: jest.fn() },
      docDocument: { findFirst: jest.fn() },
      cusCustomer: { findFirst: jest.fn() },
      orgCompany: { findFirst: jest.fn() },
    };
    const documents: any = {
      getContent: jest.fn(),
      createFromUpload: jest.fn(),
    };
    const invoicePdf: any = { generateAndPersist: jest.fn() };
    const statementPdf: any = { generateAndPersist: jest.fn() };
    const messaging: any = {
      sendStaffMessageToCustomer: jest.fn().mockResolvedValue({ id: 'msg-1' }),
    };
    const mail: any = {
      isConfigured: jest.fn().mockReturnValue(true),
      send: jest.fn().mockResolvedValue(undefined),
    };
    const inviteSettings: any = {
      resolve: jest.fn().mockResolvedValue({ smtp: {} }),
    };
    const inventory: any = { listSalubritaCertificate: jest.fn() };
    const pdfRenderer: any = {
      render: jest.fn().mockResolvedValue(Buffer.from('pdf')),
    };
    const service = new DispatchService(
      prisma,
      documents,
      invoicePdf,
      statementPdf,
      messaging,
      mail,
      inviteSettings,
      inventory,
      pdfRenderer,
    );
    return {
      prisma,
      documents,
      invoicePdf,
      statementPdf,
      messaging,
      mail,
      inviteSettings,
      inventory,
      pdfRenderer,
      service,
    };
  }

  function mockCustomer(prisma: any) {
    prisma.cusCustomer.findFirst.mockResolvedValue({
      id: customerId,
      code: 'C1',
      party: { legalName: 'Client A' },
      contacts: [
        { email: 'client@example.com', whatsapp: null, phone: '20 123 456' },
      ],
    });
    prisma.orgCompany.findFirst.mockResolvedValue({
      legalName: 'AUTHORITY',
      addressLine1: null,
      addressLine2: null,
      city: null,
    });
  }

  it('normalizes Tunisian WhatsApp numbers for wa.me', () => {
    expect(normalizeWhatsAppPhone('+216 20 123 456')).toBe('21620123456');
    expect(normalizeWhatsAppPhone('0021620123456')).toBe('21620123456');
    expect(normalizeWhatsAppPhone('20 123 456')).toBe('21620123456');
    expect(normalizeWhatsAppPhone('  ')).toBeNull();
  });

  it('refuses to send a draft invoice', async () => {
    const { prisma, service } = build();
    prisma.finInvoice.findFirst.mockResolvedValue({
      id: invoiceId,
      status: FinInvoiceStatus.DRAFT,
    });

    await expect(
      service.dispatchInvoice(companyId, actor, invoiceId, {
        channels: ['MESSAGING'],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('reuses the persisted invoice PDF instead of regenerating it', async () => {
    const { prisma, documents, invoicePdf, messaging, service } = build();
    prisma.finInvoice.findFirst.mockResolvedValue({
      id: invoiceId,
      number: 'FA-2026-0042',
      status: FinInvoiceStatus.ISSUED,
      currency: 'TND',
      amountTotal: { toString: () => '120.000' },
      dueDate: null,
      customerId,
      pdfDocumentId: documentId,
    });
    mockCustomer(prisma);
    documents.getContent.mockResolvedValue({ buffer: Buffer.from('pdf') });

    const result = await service.dispatchInvoice(companyId, actor, invoiceId, {
      channels: ['MESSAGING'],
    });

    expect(invoicePdf.generateAndPersist).not.toHaveBeenCalled();
    expect(messaging.sendStaffMessageToCustomer).toHaveBeenCalledWith(
      companyId,
      customerId,
      expect.objectContaining({ attachmentDocumentId: documentId }),
    );
    expect(result.documentId).toBe(documentId);
    expect(result.results[0]).toMatchObject({ channel: 'MESSAGING', ok: true });
  });

  it('reports SMTP_MISSING without failing the whole dispatch', async () => {
    const { prisma, documents, mail, service } = build();
    prisma.docDocument.findFirst.mockResolvedValue({
      id: documentId,
      number: 'DOC-0001',
      title: 'BL signé',
      mime: 'application/pdf',
      customerId,
    });
    mockCustomer(prisma);
    documents.getContent.mockResolvedValue({ buffer: Buffer.from('pdf') });
    mail.isConfigured.mockReturnValue(false);

    const result = await service.dispatchDocument(
      companyId,
      actor,
      documentId,
      {
        channels: ['EMAIL'],
      },
    );

    expect(result.results[0]).toMatchObject({
      channel: 'EMAIL',
      ok: false,
      code: 'SMTP_MISSING',
    });
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('refuses a GED document without a linked customer', async () => {
    const { prisma, service } = build();
    prisma.docDocument.findFirst.mockResolvedValue({
      id: documentId,
      number: 'DOC-0001',
      title: 'Interne',
      mime: 'application/pdf',
      customerId: null,
    });

    await expect(
      service.dispatchDocument(companyId, actor, documentId, {
        channels: ['MESSAGING'],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('deposits the salubrity certificate in the portal GED and conversation', async () => {
    const { prisma, documents, messaging, inventory, service } = build();
    mockCustomer(prisma);
    inventory.listSalubritaCertificate.mockResolvedValue({
      packDate: '2026-10-24',
      items: [
        {
          productSku: 'TOM-01',
          productName: 'Tomme',
          lotCode: 'LOT-1',
          productionDate: '2026-10-23',
          packDate: '2026-10-24',
          dlc: '2026-11-23',
          daysAfterPack: 0,
          shelfLifeDays: 30,
        },
      ],
    });
    documents.createFromUpload.mockResolvedValue({
      id: documentId,
      title: 'Certificat',
      mime: 'application/pdf',
      size: '1234',
    });

    const result = await service.dispatchSalubrita(companyId, actor, {
      packDate: '2026-10-24',
      customerIds: [customerId],
      channels: ['MESSAGING'],
    });

    expect(documents.createFromUpload).toHaveBeenCalledWith(
      companyId,
      actor.id,
      expect.anything(),
      expect.objectContaining({
        visibility: 'CUSTOMER_PORTAL',
        linkType: 'CUSTOMER',
        linkId: customerId,
      }),
    );
    expect(messaging.sendStaffMessageToCustomer).toHaveBeenCalledWith(
      companyId,
      customerId,
      expect.objectContaining({ attachmentDocumentId: documentId }),
    );
    expect(result.results[0]).toMatchObject({
      channel: 'MESSAGING',
      ok: true,
      detail: { sent: 1, failed: 0 },
    });
  });

  it('returns a wa.me link for the WhatsApp channel', async () => {
    const { prisma, documents, service } = build();
    prisma.docDocument.findFirst.mockResolvedValue({
      id: documentId,
      number: 'DOC-0001',
      title: 'BL signé',
      mime: 'application/pdf',
      customerId,
    });
    mockCustomer(prisma);
    documents.getContent.mockResolvedValue({ buffer: Buffer.from('pdf') });

    const result = await service.dispatchDocument(
      companyId,
      actor,
      documentId,
      {
        channels: ['WHATSAPP'],
      },
    );

    expect(result.whatsappUrls).toHaveLength(1);
    expect(result.whatsappUrls[0]).toMatch(
      /^https:\/\/wa\.me\/21620123456\?text=/,
    );
    expect(result.results[0]).toMatchObject({ channel: 'WHATSAPP', ok: true });
  });
});
