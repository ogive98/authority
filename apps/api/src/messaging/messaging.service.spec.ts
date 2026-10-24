import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  DocLinkType,
  DocVisibility,
  MsgSenderKind,
  MsgThreadKind,
} from '@prisma/client';
import { MessagingService } from './messaging.service';

describe('MessagingService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const employeeId = '22222222-2222-2222-2222-222222222222';
  const customerId = '33333333-3333-3333-3333-333333333333';
  const threadId = '44444444-4444-4444-4444-444444444444';
  const userId = '55555555-5555-5555-5555-555555555555';
  const attachmentId = '66666666-6666-6666-6666-666666666666';

  function build() {
    const prisma: any = {
      msgThread: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: threadId }),
        update: jest.fn().mockResolvedValue({ id: threadId }),
      },
      msgMessage: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      hrEmployee: { findFirst: jest.fn(), findMany: jest.fn() },
      cusCustomer: { findFirst: jest.fn(), findMany: jest.fn() },
      docDocument: { findFirst: jest.fn() },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    prisma.$transaction.mockImplementation((ops: Promise<unknown>[]) =>
      Promise.all(ops),
    );
    const documents: any = {
      createFromUpload: jest.fn(),
      getDownloadUrl: jest.fn(),
    };
    return {
      prisma,
      documents,
      service: new MessagingService(prisma, documents),
    };
  }

  it('lists threads with target labels and unread count', async () => {
    const { prisma, service } = build();
    const lastMessageAt = new Date('2026-10-24T06:00:00.000Z');
    prisma.msgThread.findMany.mockResolvedValue([
      {
        id: threadId,
        kind: MsgThreadKind.EMPLOYEE,
        employeeId,
        customerId: null,
        subject: 'Tournée',
        lastMessageAt,
        employee: { matricule: 'EMP-1', displayName: 'Sami' },
        customer: null,
        messages: [
          {
            body: 'Bonjour',
            senderKind: MsgSenderKind.EMPLOYEE,
            createdAt: lastMessageAt,
          },
        ],
        _count: { messages: 3 },
      },
    ]);

    const result = await service.listThreads(companyId);

    expect(result.items[0]).toMatchObject({
      targetId: employeeId,
      targetLabel: 'Sami',
      targetSubtitle: 'EMP-1',
      lastMessagePreview: 'Bonjour',
      unreadCount: 3,
    });
  });

  it('refuses an employee thread when the employee has no portal account', async () => {
    const { prisma, service } = build();
    prisma.hrEmployee.findFirst.mockResolvedValue(null);

    await expect(
      service.createThread(companyId, {
        kind: MsgThreadKind.EMPLOYEE,
        employeeId,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses a customer thread without an active portal membership', async () => {
    const { prisma, service } = build();
    prisma.cusCustomer.findFirst.mockResolvedValue(null);

    await expect(
      service.createThread(companyId, {
        kind: MsgThreadKind.CUSTOMER,
        customerId,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects a message whose sender does not match the thread kind', async () => {
    const { prisma, service } = build();
    prisma.msgThread.findFirst.mockResolvedValue({
      id: threadId,
      kind: MsgThreadKind.CUSTOMER,
    });

    await expect(
      service.postMessage(companyId, threadId, {
        senderKind: MsgSenderKind.EMPLOYEE,
        senderUserId: userId,
        senderName: 'Sami',
        body: 'Bonjour',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('marks only counterpart messages as read', async () => {
    const { prisma, service } = build();
    prisma.msgThread.findFirst.mockResolvedValue({
      id: threadId,
      kind: MsgThreadKind.EMPLOYEE,
    });

    const result = await service.markRead(
      companyId,
      threadId,
      MsgSenderKind.STAFF,
    );

    expect(result.updated).toBe(2);
    expect(prisma.msgMessage.updateMany).toHaveBeenCalledWith({
      where: {
        threadId,
        readAt: null,
        senderKind: { not: MsgSenderKind.STAFF },
      },
      data: { readAt: expect.any(Date) },
    });
  });

  it('creates the employee thread on the first portal message', async () => {
    const { prisma, service } = build();
    const createdAt = new Date('2026-10-24T07:00:00.000Z');
    prisma.hrEmployee.findFirst.mockResolvedValue({ id: employeeId });
    prisma.msgThread.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: threadId, kind: MsgThreadKind.EMPLOYEE });
    prisma.msgThread.create.mockResolvedValue({ id: threadId });
    prisma.msgMessage.create.mockResolvedValue({
      id: 'message-1',
      senderKind: MsgSenderKind.EMPLOYEE,
      senderName: 'Sami',
      body: 'Je suis disponible.',
      createdAt,
    });

    const result = await service.sendPortalMessage(
      companyId,
      MsgThreadKind.EMPLOYEE,
      employeeId,
      {
        senderUserId: userId,
        senderName: 'Sami',
        body: ' Je suis disponible. ',
      },
    );

    expect(prisma.msgThread.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          companyId,
          kind: MsgThreadKind.EMPLOYEE,
          employeeId,
          customerId: null,
        }),
      }),
    );
    expect(result).toMatchObject({
      body: 'Je suis disponible.',
      senderKind: MsgSenderKind.EMPLOYEE,
    });
  });

  it('rejects an empty message when no attachment is provided', async () => {
    const { service } = build();

    await expect(
      service.postMessage(companyId, threadId, {
        senderKind: MsgSenderKind.STAFF,
        senderUserId: userId,
        senderName: 'Staff',
        body: '   ',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stores an attachment-only message with the customer scope check', async () => {
    const { prisma, service } = build();
    prisma.msgThread.findFirst.mockResolvedValue({
      id: threadId,
      kind: MsgThreadKind.CUSTOMER,
      customerId,
      employeeId: null,
    });
    prisma.docDocument.findFirst.mockResolvedValue({ id: attachmentId });
    prisma.msgMessage.create.mockResolvedValue({
      id: 'message-attachment',
      senderKind: MsgSenderKind.STAFF,
      senderName: 'Staff',
      body: '',
      createdAt: new Date('2026-10-24T08:00:00.000Z'),
      attachment: {
        id: attachmentId,
        title: 'BL signé',
        mime: 'application/pdf',
        size: BigInt(2048),
      },
    });

    const result = await service.postMessage(companyId, threadId, {
      senderKind: MsgSenderKind.STAFF,
      senderUserId: userId,
      senderName: 'Staff',
      body: '',
      attachmentDocumentId: attachmentId,
    });

    expect(prisma.docDocument.findFirst).toHaveBeenCalledWith({
      where: {
        id: attachmentId,
        companyId,
        deletedAt: null,
        customerId,
      },
      select: { id: true },
    });
    expect(result.attachment).toEqual({
      documentId: attachmentId,
      title: 'BL signé',
      mime: 'application/pdf',
      size: '2048',
    });
  });

  it('rejects an attachment outside the customer conversation scope', async () => {
    const { prisma, service } = build();
    prisma.msgThread.findFirst.mockResolvedValue({
      id: threadId,
      kind: MsgThreadKind.CUSTOMER,
      customerId,
      employeeId: null,
    });
    prisma.docDocument.findFirst.mockResolvedValue(null);

    await expect(
      service.postMessage(companyId, threadId, {
        senderKind: MsgSenderKind.STAFF,
        senderUserId: userId,
        senderName: 'Staff',
        body: 'Voici le document.',
        attachmentDocumentId: attachmentId,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uploads a customer attachment into the portal GED', async () => {
    const { prisma, documents, service } = build();
    prisma.msgThread.findFirst.mockResolvedValue({
      id: threadId,
      kind: MsgThreadKind.CUSTOMER,
      customerId,
      employeeId: null,
    });
    documents.createFromUpload.mockResolvedValue({
      id: attachmentId,
      title: 'BL signé',
      mime: 'application/pdf',
      size: '1024',
    });

    const result = await service.uploadAttachment(companyId, threadId, userId, {
      buffer: Buffer.from('pdf'),
      mimetype: 'application/pdf',
      originalname: 'bl-signe.pdf',
    });

    expect(documents.createFromUpload).toHaveBeenCalledWith(
      companyId,
      userId,
      expect.anything(),
      {
        title: 'bl-signe',
        visibility: DocVisibility.CUSTOMER_PORTAL,
        linkType: DocLinkType.CUSTOMER,
        linkId: customerId,
      },
    );
    expect(result).toEqual({
      documentId: attachmentId,
      title: 'BL signé',
      mime: 'application/pdf',
      size: '1024',
    });
  });
});
