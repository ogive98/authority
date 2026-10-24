import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CusCustomerStatus,
  DocLinkType,
  DocVisibility,
  HrEmployeeStatus,
  IamLifecycleStatus,
  MsgSenderKind,
  MsgThreadKind,
  type Prisma,
} from '@prisma/client';
import { DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';

const THREAD_INCLUDE = {
  employee: { select: { matricule: true, displayName: true } },
  customer: {
    select: { code: true, party: { select: { legalName: true } } },
  },
  messages: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: {
      body: true,
      senderKind: true,
      createdAt: true,
      attachmentDocumentId: true,
    },
  },
  _count: {
    select: {
      messages: {
        where: { readAt: null, senderKind: { not: MsgSenderKind.STAFF } },
      },
    },
  },
} satisfies Prisma.MsgThreadInclude;

type ThreadRow = Prisma.MsgThreadGetPayload<{ include: typeof THREAD_INCLUDE }>;

export type MessagingViewer = MsgSenderKind;

export type MessageAttachmentDto = {
  documentId: string;
  title: string;
  mime: string;
  size: string;
};

export type MessageDto = {
  id: string;
  senderKind: MsgSenderKind;
  senderName: string | null;
  body: string;
  createdAt: string;
  attachment: MessageAttachmentDto | null;
};

const MESSAGE_INCLUDE = {
  attachment: { select: { id: true, title: true, mime: true, size: true } },
} satisfies Prisma.MsgMessageInclude;

type MessageRow = Prisma.MsgMessageGetPayload<{
  include: typeof MESSAGE_INCLUDE;
}>;

function toMessage(row: MessageRow): MessageDto {
  return {
    id: row.id,
    senderKind: row.senderKind,
    senderName: row.senderName,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    attachment: row.attachment
      ? {
          documentId: row.attachment.id,
          title: row.attachment.title,
          mime: row.attachment.mime,
          size: row.attachment.size.toString(),
        }
      : null,
  };
}

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
  ) {}

  private toThreadSummary(row: ThreadRow) {
    const isEmployee = row.kind === MsgThreadKind.EMPLOYEE;
    const last = row.messages[0] ?? null;
    return {
      id: row.id,
      kind: row.kind,
      targetId: (isEmployee ? row.employeeId : row.customerId) ?? '',
      targetLabel: isEmployee
        ? (row.employee?.displayName ?? 'Employé')
        : (row.customer?.party.legalName ?? row.customer?.code ?? 'Client'),
      targetSubtitle: isEmployee
        ? (row.employee?.matricule ?? null)
        : (row.customer?.code ?? null),
      subject: row.subject,
      lastMessageAt: row.lastMessageAt.toISOString(),
      lastMessagePreview: last
        ? last.body.slice(0, 120) ||
          (last.attachmentDocumentId ? 'Pièce jointe' : null)
        : null,
      lastSenderKind: last?.senderKind ?? null,
      unreadCount: row._count.messages,
    };
  }

  async listThreads(
    companyId: string,
    filters: { kind?: MsgThreadKind; q?: string } = {},
  ) {
    const q = filters.q?.trim();
    const items = await this.prisma.msgThread.findMany({
      where: {
        companyId,
        ...(filters.kind ? { kind: filters.kind } : {}),
        ...(q
          ? {
              OR: [
                { subject: { contains: q, mode: 'insensitive' } },
                {
                  employee: {
                    displayName: { contains: q, mode: 'insensitive' },
                  },
                },
                {
                  employee: { matricule: { contains: q, mode: 'insensitive' } },
                },
                { customer: { code: { contains: q, mode: 'insensitive' } } },
                {
                  customer: {
                    party: { legalName: { contains: q, mode: 'insensitive' } },
                  },
                },
              ],
            }
          : {}),
      },
      include: THREAD_INCLUDE,
      orderBy: { lastMessageAt: 'desc' },
      take: 200,
    });
    return { items: items.map((row) => this.toThreadSummary(row)) };
  }

  async listRecipients(companyId: string, kind: MsgThreadKind) {
    if (kind === MsgThreadKind.EMPLOYEE) {
      const rows = await this.prisma.hrEmployee.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: HrEmployeeStatus.ACTIVE,
          userId: { not: null },
        },
        select: { id: true, displayName: true, matricule: true },
        orderBy: { displayName: 'asc' },
        take: 500,
      });
      return {
        items: rows.map((row) => ({
          id: row.id,
          label: row.displayName,
          subtitle: row.matricule,
        })),
      };
    }

    const rows = await this.prisma.cusCustomer.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: CusCustomerStatus.ACTIVE,
        portalMemberships: { some: { status: IamLifecycleStatus.ACTIVE } },
      },
      select: {
        id: true,
        code: true,
        party: { select: { legalName: true } },
      },
      orderBy: { code: 'asc' },
      take: 500,
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        label: row.party.legalName,
        subtitle: row.code,
      })),
    };
  }

  async createThread(
    companyId: string,
    input: {
      kind: MsgThreadKind;
      employeeId?: string;
      customerId?: string;
      subject?: string;
    },
  ) {
    const subject = input.subject?.trim() || null;
    const thread = await this.getOrCreateTargetThread(
      companyId,
      input.kind,
      input.kind === MsgThreadKind.EMPLOYEE
        ? input.employeeId
        : input.customerId,
      subject,
    );
    const row = await this.prisma.msgThread.findUniqueOrThrow({
      where: { id: thread.id },
      include: THREAD_INCLUDE,
    });
    return this.toThreadSummary(row);
  }

  async listMessages(companyId: string, threadId: string) {
    await this.assertThread(companyId, threadId);
    return this.messagesOf(threadId);
  }

  async postMessage(
    companyId: string,
    threadId: string,
    input: {
      senderKind: MessagingViewer;
      senderUserId: string | null;
      senderName: string | null;
      body: string;
      attachmentDocumentId?: string | null;
    },
  ) {
    const body = input.body?.trim() ?? '';
    const attachmentDocumentId = input.attachmentDocumentId?.trim() || null;
    if (!body && !attachmentDocumentId) {
      throw new BadRequestException('Le message est vide.');
    }
    if (body.length > 4000) {
      throw new BadRequestException('Message limité à 4000 caractères.');
    }

    const thread = await this.assertThread(companyId, threadId);
    if (
      (input.senderKind === MsgSenderKind.EMPLOYEE &&
        thread.kind !== MsgThreadKind.EMPLOYEE) ||
      (input.senderKind === MsgSenderKind.CUSTOMER &&
        thread.kind !== MsgThreadKind.CUSTOMER)
    ) {
      throw new BadRequestException('Type de conversation incompatible.');
    }

    if (attachmentDocumentId) {
      const doc = await this.prisma.docDocument.findFirst({
        where: {
          id: attachmentDocumentId,
          companyId,
          deletedAt: null,
          ...(thread.kind === MsgThreadKind.CUSTOMER
            ? { customerId: thread.customerId }
            : {}),
        },
        select: { id: true },
      });
      if (!doc) {
        throw new BadRequestException(
          'Pièce jointe introuvable pour cette conversation.',
        );
      }
    }

    const [message] = await this.prisma.$transaction([
      this.prisma.msgMessage.create({
        data: {
          companyId,
          threadId,
          senderKind: input.senderKind,
          senderUserId: input.senderUserId,
          senderName: input.senderName,
          body,
          attachmentDocumentId,
        },
        include: MESSAGE_INCLUDE,
      }),
      this.prisma.msgThread.update({
        where: { id: threadId },
        data: { lastMessageAt: new Date() },
      }),
    ]);
    return toMessage(message);
  }

  /**
   * D341 — upload a local file for the thread. Customer threads publish to the
   * portal GED; employee threads store an internal HR-linked document.
   */
  async uploadAttachment(
    companyId: string,
    threadId: string,
    actorUserId: string,
    file: { buffer: Buffer; mimetype: string; originalname?: string },
    title?: string,
  ): Promise<MessageAttachmentDto> {
    const thread = await this.assertThread(companyId, threadId);
    const isCustomer = thread.kind === MsgThreadKind.CUSTOMER;
    if (isCustomer && !thread.customerId) {
      throw new BadRequestException('Conversation client incomplète.');
    }
    if (!isCustomer && !thread.employeeId) {
      throw new BadRequestException('Conversation employé incomplète.');
    }

    return this.createAttachmentDocument(companyId, actorUserId, file, {
      isCustomer,
      targetId: (isCustomer ? thread.customerId : thread.employeeId)!,
      title,
    });
  }

  /** Portal upload — target is the signed-in employee or customer. */
  async uploadPortalAttachment(
    companyId: string,
    kind: MsgThreadKind,
    targetId: string,
    actorUserId: string,
    file: { buffer: Buffer; mimetype: string; originalname?: string },
    title?: string,
  ): Promise<MessageAttachmentDto> {
    return this.createAttachmentDocument(companyId, actorUserId, file, {
      isCustomer: kind === MsgThreadKind.CUSTOMER,
      targetId,
      title,
    });
  }

  private async createAttachmentDocument(
    companyId: string,
    actorUserId: string,
    file: { buffer: Buffer; mimetype: string; originalname?: string },
    opts: { isCustomer: boolean; targetId: string; title?: string },
  ): Promise<MessageAttachmentDto> {
    const original = file.originalname?.trim() || 'piece-jointe';
    const fallback =
      original
        .replace(/\.[^.]+$/, '')
        .trim()
        .slice(0, 200) || 'Pièce jointe';
    const doc = await this.documents.createFromUpload(
      companyId,
      actorUserId,
      file,
      {
        title: opts.title?.trim() || fallback,
        visibility: opts.isCustomer
          ? DocVisibility.CUSTOMER_PORTAL
          : DocVisibility.INTERNAL,
        linkType: opts.isCustomer
          ? DocLinkType.CUSTOMER
          : DocLinkType.HR_EMPLOYEE,
        linkId: opts.targetId,
      },
    );
    return {
      documentId: doc.id,
      title: doc.title,
      mime: doc.mime,
      size: doc.size,
    };
  }

  /** Signed URL for a message attachment — staff scope. */
  async getAttachmentUrl(
    companyId: string,
    threadId: string,
    messageId: string,
  ) {
    const message = await this.prisma.msgMessage.findFirst({
      where: { id: messageId, threadId, companyId },
      select: { attachmentDocumentId: true },
    });
    if (!message?.attachmentDocumentId) {
      throw new NotFoundException('Pièce jointe introuvable.');
    }
    return this.documents.getDownloadUrl(
      companyId,
      message.attachmentDocumentId,
    );
  }

  /** Signed URL for a message attachment — portal scope (own thread only). */
  async getPortalAttachmentUrl(
    companyId: string,
    kind: MsgThreadKind,
    targetId: string,
    messageId: string,
  ) {
    const thread = await this.prisma.msgThread.findFirst({
      where:
        kind === MsgThreadKind.EMPLOYEE
          ? { companyId, employeeId: targetId }
          : { companyId, customerId: targetId },
      select: { id: true },
    });
    if (!thread) {
      throw new NotFoundException('Conversation introuvable.');
    }
    return this.getAttachmentUrl(companyId, thread.id, messageId);
  }

  async markRead(companyId: string, threadId: string, viewer: MessagingViewer) {
    await this.assertThread(companyId, threadId);
    const result = await this.prisma.msgMessage.updateMany({
      where: {
        threadId,
        readAt: null,
        senderKind: { not: viewer },
      },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  async unreadTotal(companyId: string, viewer: MessagingViewer) {
    const count = await this.prisma.msgMessage.count({
      where: {
        companyId,
        readAt: null,
        senderKind: { not: viewer },
      },
    });
    return { total: count };
  }

  async getConversation(
    companyId: string,
    kind: MsgThreadKind,
    targetId: string,
  ) {
    const thread = await this.prisma.msgThread.findFirst({
      where:
        kind === MsgThreadKind.EMPLOYEE
          ? { companyId, employeeId: targetId }
          : { companyId, customerId: targetId },
      select: { id: true, subject: true },
    });
    if (!thread) {
      return { threadId: null, subject: null, messages: [] as MessageDto[] };
    }
    const { items } = await this.messagesOf(thread.id);
    return { threadId: thread.id, subject: thread.subject, messages: items };
  }

  async sendPortalMessage(
    companyId: string,
    kind: MsgThreadKind,
    targetId: string,
    input: {
      senderUserId: string;
      senderName: string;
      body: string;
      attachmentDocumentId?: string | null;
    },
  ) {
    const thread = await this.getOrCreateTargetThread(
      companyId,
      kind,
      targetId,
    );
    return this.postMessage(companyId, thread.id, {
      senderKind:
        kind === MsgThreadKind.EMPLOYEE
          ? MsgSenderKind.EMPLOYEE
          : MsgSenderKind.CUSTOMER,
      senderUserId: input.senderUserId,
      senderName: input.senderName,
      body: input.body,
      attachmentDocumentId: input.attachmentDocumentId,
    });
  }

  /** D341 — staff dispatch into the customer conversation (GED attachment). */
  async sendStaffMessageToCustomer(
    companyId: string,
    customerId: string,
    input: {
      senderUserId: string | null;
      senderName: string | null;
      body: string;
      attachmentDocumentId?: string | null;
    },
  ) {
    const thread = await this.getOrCreateTargetThread(
      companyId,
      MsgThreadKind.CUSTOMER,
      customerId,
    );
    return this.postMessage(companyId, thread.id, {
      senderKind: MsgSenderKind.STAFF,
      senderUserId: input.senderUserId,
      senderName: input.senderName,
      body: input.body,
      attachmentDocumentId: input.attachmentDocumentId,
    });
  }

  async markPortalRead(
    companyId: string,
    kind: MsgThreadKind,
    targetId: string,
  ) {
    const thread = await this.prisma.msgThread.findFirst({
      where:
        kind === MsgThreadKind.EMPLOYEE
          ? { companyId, employeeId: targetId }
          : { companyId, customerId: targetId },
      select: { id: true },
    });
    if (!thread) return { updated: 0 };
    return this.markRead(
      companyId,
      thread.id,
      kind === MsgThreadKind.EMPLOYEE
        ? MsgSenderKind.EMPLOYEE
        : MsgSenderKind.CUSTOMER,
    );
  }

  private async messagesOf(threadId: string) {
    const rows = await this.prisma.msgMessage.findMany({
      where: { threadId },
      orderBy: { createdAt: 'asc' },
      take: 500,
      include: MESSAGE_INCLUDE,
    });
    return { items: rows.map((row) => toMessage(row)) };
  }

  private async assertThread(companyId: string, threadId: string) {
    const thread = await this.prisma.msgThread.findFirst({
      where: { id: threadId, companyId },
      select: {
        id: true,
        kind: true,
        customerId: true,
        employeeId: true,
      },
    });
    if (!thread) {
      throw new NotFoundException('Conversation introuvable.');
    }
    return thread;
  }

  private async getOrCreateTargetThread(
    companyId: string,
    kind: MsgThreadKind,
    targetId: string | undefined,
    subject: string | null = null,
  ) {
    if (!targetId) {
      throw new BadRequestException(
        kind === MsgThreadKind.EMPLOYEE
          ? 'employeeId requis.'
          : 'customerId requis.',
      );
    }

    if (kind === MsgThreadKind.EMPLOYEE) {
      const employee = await this.prisma.hrEmployee.findFirst({
        where: {
          id: targetId,
          companyId,
          deletedAt: null,
          status: HrEmployeeStatus.ACTIVE,
          userId: { not: null },
        },
        select: { id: true },
      });
      if (!employee) {
        throw new NotFoundException(
          'Employé introuvable ou sans compte portail.',
        );
      }
    } else {
      const customer = await this.prisma.cusCustomer.findFirst({
        where: {
          id: targetId,
          companyId,
          deletedAt: null,
          status: CusCustomerStatus.ACTIVE,
          portalMemberships: { some: { status: IamLifecycleStatus.ACTIVE } },
        },
        select: { id: true },
      });
      if (!customer) {
        throw new NotFoundException(
          'Client introuvable ou sans accès portail actif.',
        );
      }
    }

    const existing = await this.prisma.msgThread.findFirst({
      where:
        kind === MsgThreadKind.EMPLOYEE
          ? { companyId, employeeId: targetId }
          : { companyId, customerId: targetId },
      select: { id: true },
    });
    if (existing) {
      if (subject) {
        await this.prisma.msgThread.update({
          where: { id: existing.id },
          data: { subject },
        });
      }
      return existing;
    }

    return this.prisma.msgThread.create({
      data: {
        companyId,
        kind,
        employeeId: kind === MsgThreadKind.EMPLOYEE ? targetId : null,
        customerId: kind === MsgThreadKind.CUSTOMER ? targetId : null,
        subject,
      },
      select: { id: true },
    });
  }
}
