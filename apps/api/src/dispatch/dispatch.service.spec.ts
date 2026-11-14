import { ConflictException, NotFoundException } from '@nestjs/common';
import { DocLinkType, FinInvoiceStatus, Prisma } from '@prisma/client';
import { DispatchService, normalizeWhatsAppPhone } from './dispatch.service';

jest.mock('../load-env', () => ({}));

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
    const prisma = {
      finInvoice: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      docDocument: { findFirst: jest.fn() },
      cusCustomer: { findFirst: jest.fn() },
      orgCompany: { findFirst: jest.fn() },
    };
    const documents = {
      getContent: jest.fn(),
      createFromUpload: jest.fn(),
    };
    const invoicePdf = { generateAndPersist: jest.fn() };
    const statementPdf = { generateAndPersist: jest.fn() };
    const messaging = {
      sendStaffMessageToCustomer: jest.fn().mockResolvedValue({ id: 'msg-1' }),
    };
    const mail = {
      isConfigured: jest.fn().mockReturnValue(true),
      send: jest.fn().mockResolvedValue(undefined),
    };
    const inviteSettings = {
      resolve: jest.fn().mockResolvedValue({ smtp: {} }),
    };
    const inventory = { listSalubritaCertificate: jest.fn() };
    const pdfRenderer = {
      render: jest.fn().mockResolvedValue(Buffer.from('pdf')),
    };
    const creditNotePdf = {
      generateAndPersist: jest.fn(),
    };
    const service = new DispatchService(
      prisma as never,
      documents as never,
      invoicePdf as never,
      creditNotePdf as never,
      statementPdf as never,
      messaging as never,
      mail as never,
      inviteSettings as never,
      inventory as never,
      pdfRenderer as never,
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
      creditNotePdf,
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
      lines: [
        {
          id: 'line-1',
          companyId,
          lineType: 'PRODUCT',
          product: { companyId, weighAtInvoicing: false },
          weighedQty: null,
          weighedAt: null,
          weighedByUserId: null,
        },
      ],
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

  describe('pesée avant envoi', () => {
    type Route = 'facture' | 'GED' | 'PDF réutilisé';
    const weightError = {
      status: 409,
      response: expect.objectContaining({
        code: 'FINANCE.INVOICE_WEIGHT_REQUIRED',
      }),
    };

    function line(
      weighedQty: Prisma.Decimal | string | number | null | undefined = null,
    ) {
      return {
        id: 'line-1',
        companyId,
        lineType: 'PRODUCT',
        qty: new Prisma.Decimal(2),
        amountTtc: new Prisma.Decimal(120),
        product: { companyId, weighAtInvoicing: true },
        weighedQty,
        weighedAt: new Date('2026-10-29T10:00:00Z') as Date | null,
        weighedByUserId: actor.id as string | null,
      };
    }

    function setup(
      route: Route,
      lines: Array<Record<string, any>> = [line()],
    ) {
      const h = build();
      const invoice = {
        id: invoiceId,
        companyId,
        deletedAt: null,
        number: 'FA-2026-0042',
        status: FinInvoiceStatus.ISSUED as FinInvoiceStatus,
        currency: 'TND',
        amountTotal: new Prisma.Decimal(120),
        dueDate: null,
        customerId,
        pdfDocumentId: documentId as string | null,
        lines,
      };
      h.prisma.finInvoice.findFirst.mockImplementation(
        ({
          where,
        }: {
          where: { id: string; companyId: string; deletedAt: Date | null };
        }) =>
          Promise.resolve(
            where.id === invoiceId &&
            where.companyId === companyId &&
            where.deletedAt === null
              ? invoice
              : null,
          ),
      );
      h.prisma.finInvoice.findMany.mockResolvedValue(
        route === 'PDF réutilisé' ? [{ id: invoiceId }] : [],
      );
      h.prisma.docDocument.findFirst.mockResolvedValue({
        id: documentId,
        number: 'DOC-0001',
        title: 'Facture archivée',
        mime: 'application/pdf',
        customerId,
        linkType:
          route === 'GED' ? DocLinkType.FIN_INVOICE : DocLinkType.CUSTOMER,
        linkId: route === 'GED' ? invoiceId : customerId,
      });
      mockCustomer(h.prisma);
      h.documents.getContent.mockResolvedValue({
        buffer: Buffer.from('pdf simulé'),
      });
      h.invoicePdf.generateAndPersist.mockResolvedValue({
        documentId,
        buffer: Buffer.from('pdf simulé'),
      });
      return { ...h, invoice };
    }

    function invoke(h: ReturnType<typeof setup>, route: Route) {
      const input = {
        channels: ['MESSAGING', 'EMAIL', 'WHATSAPP'] as Array<
          'MESSAGING' | 'EMAIL' | 'WHATSAPP'
        >,
      };
      return route === 'facture'
        ? h.service.dispatchInvoice(companyId, actor, invoiceId, input)
        : h.service.dispatchDocument(companyId, actor, documentId, input);
    }

    function expectNoDispatch(h: ReturnType<typeof setup>) {
      expect(h.documents.getContent).not.toHaveBeenCalled();
      expect(h.documents.createFromUpload).not.toHaveBeenCalled();
      expect(h.invoicePdf.generateAndPersist).not.toHaveBeenCalled();
      expect(h.prisma.cusCustomer.findFirst).not.toHaveBeenCalled();
      expect(h.prisma.orgCompany.findFirst).not.toHaveBeenCalled();
      expect(h.messaging.sendStaffMessageToCustomer).not.toHaveBeenCalled();
      expect(h.mail.send).not.toHaveBeenCalled();
      expect(h.mail.isConfigured).not.toHaveBeenCalled();
      expect(h.inviteSettings.resolve).not.toHaveBeenCalled();
    }

    describe.each<Route>(['facture', 'GED', 'PDF réutilisé'])('%s', (route) => {
      it.each([
        { nom: 'absent', lines: [{ ...line(), weighedQty: undefined }] },
        { nom: 'null', lines: [line(null)] },
        { nom: 'vide', lines: [line('')] },
        { nom: 'zéro', lines: [line(0)] },
        { nom: 'partiel', lines: [line(3), { ...line(), id: 'line-2' }] },
        { nom: 'sans date', lines: [{ ...line(3), weighedAt: null }] },
        {
          nom: 'sans opérateur',
          lines: [{ ...line(3), weighedByUserId: null }],
        },
      ])(
        'bloque le poids $nom avant contenu, PDF, client et canaux',
        async ({ lines }) => {
          const h = setup(route, lines);
          await expect(invoke(h, route)).rejects.toMatchObject(weightError);
          expectNoDispatch(h);
          expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({
              where: { id: invoiceId, companyId, deletedAt: null },
              include: expect.objectContaining({ lines: expect.anything() }),
            }),
          );
        },
      );

      it.each(['complet', 'non pesable'])(
        'autorise %s avec canaux simulés et montants inchangés',
        async (state) => {
          const h = setup(
            route,
            state === 'complet'
              ? [
                  line(new Prisma.Decimal('3.125')),
                  { ...line(new Prisma.Decimal('0.250')), id: 'line-2' },
                ]
              : [
                  {
                    ...line(),
                    product: { companyId, weighAtInvoicing: false },
                  },
                ],
          );
          const before = JSON.stringify(h.invoice);
          const result = await invoke(h, route);
          expect(result.results).toEqual([
            expect.objectContaining({ channel: 'MESSAGING', ok: true }),
            expect.objectContaining({ channel: 'EMAIL', ok: true }),
            expect.objectContaining({ channel: 'WHATSAPP', ok: true }),
          ]);
          expect(result.whatsappUrls).toHaveLength(1);
          expect(h.messaging.sendStaffMessageToCustomer).toHaveBeenCalledTimes(
            1,
          );
          expect(h.mail.send).toHaveBeenCalledTimes(1);
          expect(JSON.stringify(h.invoice)).toBe(before);
          expect(h.invoicePdf.generateAndPersist).not.toHaveBeenCalled();
          const reads = h.prisma.finInvoice.findFirst.mock.invocationCallOrder;
          expect(reads[reads.length - 1]).toBeLessThan(
            h.documents.getContent.mock.invocationCallOrder[0],
          );
        },
      );

      it('refuse une facture liée absente, supprimée ou hors société', async () => {
        const h = setup(route, [line(2)]);
        h.prisma.finInvoice.findFirst.mockResolvedValue(null);
        await expect(invoke(h, route)).rejects.toBeInstanceOf(
          NotFoundException,
        );
        expectNoDispatch(h);
      });

      it.each([FinInvoiceStatus.DRAFT, FinInvoiceStatus.CANCELLED])(
        'refuse une facture %s même avec poids',
        async (status) => {
          const h = setup(route, [line(2)]);
          h.invoice.status = status;
          await expect(invoke(h, route)).rejects.toBeInstanceOf(
            ConflictException,
          );
          expectNoDispatch(h);
        },
      );
    });

    it('ne génère pas de PDF absent tant que le poids manque', async () => {
      const h = setup('facture');
      h.invoice.pdfDocumentId = null;
      await expect(invoke(h, 'facture')).rejects.toMatchObject(weightError);
      expectNoDispatch(h);
    });

    it('génère un PDF après pesée complète uniquement', async () => {
      const h = setup('facture', [line(2)]);
      h.invoice.pdfDocumentId = null;
      await expect(invoke(h, 'facture')).resolves.toMatchObject({ documentId });
      expect(h.invoicePdf.generateAndPersist).toHaveBeenCalledWith(
        companyId,
        actor.id,
        invoiceId,
      );
      expect(
        h.prisma.finInvoice.findFirst.mock.invocationCallOrder[1],
      ).toBeLessThan(
        h.invoicePdf.generateAndPersist.mock.invocationCallOrder[0],
      );
    });

    it('sélectionne les liens GED et cherche les références PDF dans la société', async () => {
      const h = setup('PDF réutilisé');
      await expect(invoke(h, 'PDF réutilisé')).rejects.toMatchObject(
        weightError,
      );
      expect(h.prisma.docDocument.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({ linkType: true, linkId: true }),
        }),
      );
      expect(h.prisma.finInvoice.findMany).toHaveBeenCalledWith({
        where: { companyId, pdfDocumentId: documentId },
        select: { id: true },
      });
      expectNoDispatch(h);
    });

    it('vérifie toutes les références même si le lien direct est déjà pesé', async () => {
      const h = setup('GED', [line(2)]);
      const otherInvoiceId = '66666666-6666-6666-6666-666666666666';
      h.prisma.finInvoice.findMany.mockResolvedValue([
        { id: invoiceId },
        { id: otherInvoiceId },
      ]);
      h.prisma.finInvoice.findFirst.mockImplementation(
        async ({ where }: { where: { id: string } }) =>
          where.id === invoiceId
            ? h.invoice
            : { ...h.invoice, id: otherInvoiceId, lines: [line()] },
      );
      await expect(invoke(h, 'GED')).rejects.toMatchObject(weightError);
      expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledTimes(2);
      expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: otherInvoiceId, companyId, deletedAt: null },
        }),
      );
      expectNoDispatch(h);
    });

    it('vérifie toutes les factures partageant un PDF sans lien facture direct', async () => {
      const h = setup('PDF réutilisé', [line(2)]);
      const otherInvoiceId = '66666666-6666-6666-6666-666666666666';
      h.prisma.finInvoice.findMany.mockResolvedValue([
        { id: invoiceId },
        { id: otherInvoiceId },
      ]);
      h.prisma.finInvoice.findFirst.mockImplementation(
        async ({ where }: { where: { id: string } }) =>
          where.id === invoiceId
            ? h.invoice
            : { ...h.invoice, id: otherInvoiceId, lines: [line()] },
      );
      await expect(invoke(h, 'PDF réutilisé')).rejects.toMatchObject(
        weightError,
      );
      expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledTimes(2);
      expectNoDispatch(h);
    });

    it('déduplique le lien direct et la référence PDF sans omettre la garde', async () => {
      const h = setup('GED', [line(2)]);
      h.prisma.finInvoice.findMany.mockResolvedValue([{ id: invoiceId }]);
      await expect(invoke(h, 'GED')).resolves.toMatchObject({ documentId });
      expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledTimes(1);
    });

    it('refuse un lien FIN_INVOICE sans identifiant', async () => {
      const h = setup('GED', [line(2)]);
      h.prisma.docDocument.findFirst.mockResolvedValue({
        id: documentId,
        customerId,
        linkType: DocLinkType.FIN_INVOICE,
        linkId: null,
      });
      await expect(invoke(h, 'GED')).rejects.toBeInstanceOf(ConflictException);
      expectNoDispatch(h);
    });

    it('ne garde pas un document sans référence facture', async () => {
      const h = setup('PDF réutilisé');
      h.prisma.finInvoice.findMany.mockResolvedValue([]);
      await expect(invoke(h, 'PDF réutilisé')).resolves.toMatchObject({
        documentId,
      });
      expect(h.prisma.finInvoice.findFirst).not.toHaveBeenCalled();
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
