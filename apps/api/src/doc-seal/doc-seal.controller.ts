import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { IamUser } from '@prisma/client';
import type { Request } from 'express';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { DEFAULT_MAX_UPLOAD_MB } from '../platform/platform.constants';
import {
  TENANCY_COOKIES,
  TENANCY_HEADERS,
} from '../organization/organization.constants';
import { DOC_SEAL_ERROR_CODES } from './doc-seal.constants';
import { DocSealException } from './doc-seal.exception';
import {
  DocSealService,
  type UpdateSealPreferencesInput,
} from './doc-seal.service';

class VoidSealDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  docNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

class SealPreferencesDto implements UpdateSealPreferencesInput {
  @IsOptional()
  @Matches(/^(PUBLIC|AUTHENTICATED)$/)
  defaultVisibility?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  verifyBaseUrl?: string;
}

const maxUploadBytes =
  Number(process.env.MAX_UPLOAD_MB ?? DEFAULT_MAX_UPLOAD_MB) * 1024 * 1024;

@Controller('api/v1/doc-seal')
export class DocSealController {
  constructor(private readonly docSeal: DocSealService) {}

  /** Vérification publique par payload QR (`?d=AUTH1~...`). */
  @Get('verify')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async verifyByPayload(@Query('d') payload: string | undefined) {
    if (!payload) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Code de scellement manquant.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.docSeal.verifyPayload(payload);
  }

  /** Vérification publique par n° métier (`?uid=FA-2026-001`). */
  @Get('verify-uid')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async verifyByUid(@Query('uid') uid: string | undefined) {
    if (!uid) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Identifiant de document manquant.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.docSeal.verifyUid(uid);
  }

  @Get('search')
  @UseGuards(SessionGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.documentsRead)
  search(@Query('q') q: string | undefined, @Req() req: Request) {
    return this.docSeal.search(this.companyIdFrom(req), q ?? '');
  }

  @Get('preferences')
  @UseGuards(SessionGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.documentsRead)
  preferences(@Req() req: Request) {
    return this.docSeal.preferences(this.companyIdFrom(req));
  }

  @Put('preferences')
  @UseGuards(SessionGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.documentsWrite)
  updatePreferences(@Req() req: Request, @Body() dto: SealPreferencesDto) {
    return this.docSeal.updatePreferences(this.companyIdFrom(req), dto);
  }

  /**
   * Vérification par dépôt de fichier : SHA-256 du PDF déposé comparé au
   * sceau (par n° de document si fourni, sinon par empreinte).
   */
  @Post('verify-file')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: maxUploadBytes } }),
  )
  verifyFile(
    @UploadedFile()
    file:
      { buffer: Buffer; mimetype?: string; originalname?: string } | undefined,
    @Body('uid') uid?: string,
  ) {
    if (!file?.buffer?.length) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Fichier PDF manquant.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.docSeal.verifyFile(file.buffer, uid);
  }

  @Post('void')
  @UseGuards(SessionGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.documentsWrite)
  void(
    @CurrentUser() user: IamUser,
    @Body() dto: VoidSealDto,
    @Req() req: Request,
  ) {
    const companyId = this.companyIdFrom(req);
    if (!dto.docNumber) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Document manquant.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.docSeal.void(companyId, dto.docNumber, dto.reason, user.id);
  }

  private companyIdFrom(req: Request): string {
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const companyHeader = req.headers[TENANCY_HEADERS.companyId];
    const companyId =
      (typeof companyHeader === 'string' ? companyHeader : undefined) ??
      cookies[TENANCY_COOKIES.companyId];
    if (!companyId) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Société non sélectionnée.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return companyId;
  }
}
