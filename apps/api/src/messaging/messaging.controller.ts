import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MsgSenderKind, MsgThreadKind } from '@prisma/client';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { CurrentTenancy } from '../organization/organization.decorators';
import { TenancyGuard } from '../organization/tenancy.guard';
import type { TenancyContext } from '../organization/organization.constants';
import { DEFAULT_MAX_UPLOAD_MB } from '../platform/platform.constants';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { RequirePermission } from '../permissions/permission.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import {
  CreateThreadDto,
  PostAttachmentDto,
  PostMessageDto,
} from './messaging.dto';
import { MessagingService } from './messaging.service';

const maxUploadBytes =
  Number(process.env.MAX_UPLOAD_MB ?? DEFAULT_MAX_UPLOAD_MB) * 1024 * 1024;

@Controller('api/v1/messaging')
@UseGuards(SessionGuard, TenancyGuard, PermissionGuard)
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Get('threads')
  @RequirePermission(PERMISSION_KEYS.messagingRead)
  listThreads(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('kind') kindRaw?: string,
    @Query('q') q?: string,
  ) {
    const kind =
      kindRaw === MsgThreadKind.CUSTOMER
        ? MsgThreadKind.CUSTOMER
        : kindRaw === MsgThreadKind.EMPLOYEE
          ? MsgThreadKind.EMPLOYEE
          : undefined;
    return this.messaging.listThreads(tenancy.companyId, { kind, q });
  }

  @Get('recipients')
  @RequirePermission(PERMISSION_KEYS.messagingRead)
  listRecipients(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('kind') kindRaw?: string,
  ) {
    return this.messaging.listRecipients(
      tenancy.companyId,
      kindRaw === MsgThreadKind.CUSTOMER
        ? MsgThreadKind.CUSTOMER
        : MsgThreadKind.EMPLOYEE,
    );
  }

  @Post('threads')
  @RequirePermission(PERMISSION_KEYS.messagingWrite)
  createThread(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateThreadDto,
  ) {
    return this.messaging.createThread(tenancy.companyId, dto);
  }

  @Get('threads/:id/messages')
  @RequirePermission(PERMISSION_KEYS.messagingRead)
  listMessages(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.messaging.listMessages(tenancy.companyId, id);
  }

  @Post('threads/:id/messages')
  @RequirePermission(PERMISSION_KEYS.messagingWrite)
  postMessage(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: { id: string; displayName: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PostMessageDto,
  ) {
    return this.messaging.postMessage(tenancy.companyId, id, {
      senderKind: MsgSenderKind.STAFF,
      senderUserId: user.id,
      senderName: user.displayName,
      body: dto.body,
      attachmentDocumentId: dto.attachmentDocumentId,
    });
  }

  @Post('threads/:id/attachments')
  @RequirePermission(PERMISSION_KEYS.messagingWrite)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: maxUploadBytes } }),
  )
  uploadAttachment(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile()
    file: { buffer: Buffer; mimetype: string; originalname?: string },
    @Body() dto: PostAttachmentDto,
  ) {
    return this.messaging.uploadAttachment(
      tenancy.companyId,
      id,
      user.id,
      file,
      dto.title,
    );
  }

  @Get('threads/:id/messages/:messageId/attachment')
  @RequirePermission(PERMISSION_KEYS.messagingRead)
  attachment(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ) {
    return this.messaging.getAttachmentUrl(tenancy.companyId, id, messageId);
  }

  @Post('threads/:id/read')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.messagingRead)
  markRead(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.messaging.markRead(tenancy.companyId, id, MsgSenderKind.STAFF);
  }

  @Get('unread')
  @RequirePermission(PERMISSION_KEYS.messagingRead)
  unread(@CurrentTenancy() tenancy: TenancyContext) {
    return this.messaging.unreadTotal(tenancy.companyId, MsgSenderKind.STAFF);
  }
}
