import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MsgThreadKind } from '@prisma/client';
import {
  CustomerPortalSessionGuard,
  type CustomerPortalRequest,
} from '../customer-portal/customer-portal-session.guard';
import { DEFAULT_MAX_UPLOAD_MB } from '../platform/platform.constants';
import { PostAttachmentDto, PostMessageDto } from './messaging.dto';
import { MessagingService } from './messaging.service';

const maxUploadBytes =
  Number(process.env.MAX_UPLOAD_MB ?? DEFAULT_MAX_UPLOAD_MB) * 1024 * 1024;

@Controller('api/v1/customer-portal/messaging')
@UseGuards(CustomerPortalSessionGuard)
export class CustomerPortalMessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Get()
  conversation(@Req() req: CustomerPortalRequest) {
    return this.messaging.getConversation(
      req.companyId!,
      MsgThreadKind.CUSTOMER,
      req.customerId!,
    );
  }

  @Post('messages')
  send(@Req() req: CustomerPortalRequest, @Body() dto: PostMessageDto) {
    return this.messaging.sendPortalMessage(
      req.companyId!,
      MsgThreadKind.CUSTOMER,
      req.customerId!,
      {
        senderUserId: req.user!.id,
        senderName: req.user!.displayName,
        body: dto.body,
        attachmentDocumentId: dto.attachmentDocumentId,
      },
    );
  }

  @Post('attachments')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: maxUploadBytes } }),
  )
  uploadAttachment(
    @Req() req: CustomerPortalRequest,
    @UploadedFile()
    file: { buffer: Buffer; mimetype: string; originalname?: string },
    @Body() dto: PostAttachmentDto,
  ) {
    return this.messaging.uploadPortalAttachment(
      req.companyId!,
      MsgThreadKind.CUSTOMER,
      req.customerId!,
      req.user!.id,
      file,
      dto.title,
    );
  }

  @Get('messages/:id/attachment')
  attachment(
    @Req() req: CustomerPortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.messaging.getPortalAttachmentUrl(
      req.companyId!,
      MsgThreadKind.CUSTOMER,
      req.customerId!,
      id,
    );
  }

  @Post('read')
  @HttpCode(200)
  markRead(@Req() req: CustomerPortalRequest) {
    return this.messaging.markPortalRead(
      req.companyId!,
      MsgThreadKind.CUSTOMER,
      req.customerId!,
    );
  }
}
