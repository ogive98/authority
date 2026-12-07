import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { IamUser } from '@prisma/client';
import type { Request } from 'express';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import {
  TENANCY_COOKIES,
  TENANCY_HEADERS,
} from '../organization/organization.constants';
import { DOC_SEAL_ERROR_CODES } from './doc-seal.constants';
import { DocSealException } from './doc-seal.exception';
import { DocSealService } from './doc-seal.service';

class VoidSealDto {
  docNumber?: string;
  reason?: string;
}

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
    return this.docSeal.search(companyId, q ?? '');
  }

  @Post('void')
  @UseGuards(SessionGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.documentsWrite)
  void(
    @CurrentUser() user: IamUser,
    @Body() dto: VoidSealDto,
    @Req() req: Request,
  ) {
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const companyHeader = req.headers[TENANCY_HEADERS.companyId];
    const companyId =
      (typeof companyHeader === 'string' ? companyHeader : undefined) ??
      cookies[TENANCY_COOKIES.companyId];
    if (!companyId || !dto.docNumber) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Société ou document manquant.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.docSeal.void(companyId, dto.docNumber, dto.reason, user.id);
  }
}
