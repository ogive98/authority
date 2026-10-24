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
  EmployeePortalSessionGuard,
  type EmployeePortalRequest,
} from '../employee-portal/employee-portal-session.guard';
import { DEFAULT_MAX_UPLOAD_MB } from '../platform/platform.constants';
import { PostAttachmentDto, PostMessageDto } from './messaging.dto';
import { MessagingService } from './messaging.service';

const maxUploadBytes =
  Number(process.env.MAX_UPLOAD_MB ?? DEFAULT_MAX_UPLOAD_MB) * 1024 * 1024;

@Controller('api/v1/employee-portal/messaging')
@UseGuards(EmployeePortalSessionGuard)
export class EmployeePortalMessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Get()
  conversation(@Req() req: EmployeePortalRequest) {
    return this.messaging.getConversation(
      req.companyId!,
      MsgThreadKind.EMPLOYEE,
      req.employeeId!,
    );
  }

  @Post('messages')
  send(@Req() req: EmployeePortalRequest, @Body() dto: PostMessageDto) {
    return this.messaging.sendPortalMessage(
      req.companyId!,
      MsgThreadKind.EMPLOYEE,
      req.employeeId!,
      {
        senderUserId: req.user!.id,
        senderName: req.portalEmployee?.displayName ?? req.user!.displayName,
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
    @Req() req: EmployeePortalRequest,
    @UploadedFile()
    file: { buffer: Buffer; mimetype: string; originalname?: string },
    @Body() dto: PostAttachmentDto,
  ) {
    return this.messaging.uploadPortalAttachment(
      req.companyId!,
      MsgThreadKind.EMPLOYEE,
      req.employeeId!,
      req.user!.id,
      file,
      dto.title,
    );
  }

  @Get('messages/:id/attachment')
  attachment(
    @Req() req: EmployeePortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.messaging.getPortalAttachmentUrl(
      req.companyId!,
      MsgThreadKind.EMPLOYEE,
      req.employeeId!,
      id,
    );
  }

  @Post('read')
  @HttpCode(200)
  markRead(@Req() req: EmployeePortalRequest) {
    return this.messaging.markPortalRead(
      req.companyId!,
      MsgThreadKind.EMPLOYEE,
      req.employeeId!,
    );
  }
}
