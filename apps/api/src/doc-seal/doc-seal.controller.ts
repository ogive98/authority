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
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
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
import {
  DOC_SEAL_ERROR_CODES,
  DOC_SEAL_MAX_PAYLOAD_LENGTH,
} from './doc-seal.constants';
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

export class VerifyPayloadDto {
  @IsString()
  @MinLength(1)
  @MaxLength(DOC_SEAL_MAX_PAYLOAD_LENGTH)
  d!: string;
}

export class VerifyUidDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  uid!: string;
}

export class VerifyFileDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  uid?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(DOC_SEAL_MAX_PAYLOAD_LENGTH)
  d?: string;
}

type UploadedPdf = { buffer: Buffer; mimetype?: string; originalname?: string };

const maxUploadBytes =
  Number(process.env.MAX_UPLOAD_MB ?? DEFAULT_MAX_UPLOAD_MB) * 1024 * 1024;

@Controller('api/v1/doc-seal')
export class DocSealController {
  constructor(private readonly docSeal: DocSealService) {}

  /** Vérification publique des QR AUTH1 historiques et AUTH2 par génération. */
  @Get('verify')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  verifyByPayload(@Query() query: VerifyPayloadDto) {
    return this.docSeal.verifyPayload(query.d);
  }

  @Get('verify-auth')
  @UseGuards(SessionGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  verifyByPayloadAuth(
    @Query() query: VerifyPayloadDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.docSeal.verifyPayload(query.d, user.id);
  }

  @Get('verify-uid')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  verifyByUid(@Query() query: VerifyUidDto) {
    return this.docSeal.verifyUid(query.uid);
  }

  @Get('verify-uid-auth')
  @UseGuards(SessionGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  verifyByUidAuth(@Query() query: VerifyUidDto, @CurrentUser() user: IamUser) {
    return this.docSeal.verifyUid(query.uid, undefined, user.id);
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
    @UploadedFile() file: UploadedPdf | undefined,
    @Body() dto: VerifyFileDto,
    @Req() req: Request,
  ) {
    return this.docSeal.verifyFile(
      this.fileBytes(file, req.body),
      dto.uid,
      undefined,
      dto.d,
    );
  }

  @Post('verify-file-auth')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: maxUploadBytes } }),
  )
  verifyFileAuth(
    @UploadedFile() file: UploadedPdf | undefined,
    @Body() dto: VerifyFileDto,
    @CurrentUser() user: IamUser,
    @Req() req: Request,
  ) {
    return this.docSeal.verifyFile(
      this.fileBytes(file, req.body),
      dto.uid,
      user.id,
      dto.d,
    );
  }

  private fileBytes(file: UploadedPdf | undefined, body: unknown): Buffer {
    // Check the raw body too: ValidationPipe can turn null or [] into an empty DTO.
    if (
      !file?.buffer?.length ||
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Fichier PDF ou corps de requête invalide.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return file.buffer;
  }

  @Post('void')
  @UseGuards(SessionGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.documentsWrite)
  void(@Body() dto: VoidSealDto, @Req() req: Request) {
    const companyId = this.companyIdFrom(req);
    if (!dto.docNumber) {
      throw new DocSealException(
        DOC_SEAL_ERROR_CODES.INVALID_INPUT,
        'Document manquant.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.docSeal.void(companyId, dto.docNumber, dto.reason);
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
