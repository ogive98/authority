import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { CurrentTenancy } from '../organization/organization.decorators';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import {
  CashStatsQueryDto,
  CreateCloseDto,
  CreateCollectionDto,
  CreateDisbursementDto,
  ListClosesQueryDto,
  ListCollectionsQueryDto,
  ListDisbursementsQueryDto,
} from './cash.dto';
import { CashDisbursementService } from './cash-disbursement.service';
import { CashDocumentService } from './cash-document.service';
import { CashService } from './cash.service';

@Controller('api/v1/cash')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard)
@RequireModule('cash')
export class CashController {
  constructor(
    private readonly cash: CashService,
    private readonly disbursements: CashDisbursementService,
    private readonly documents: CashDocumentService,
  ) {}

  @Get('collections')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  listCollections(
    @CurrentTenancy() tenancy: { companyId: string },
    @Query() query: ListCollectionsQueryDto,
  ) {
    return this.cash.listCollections(tenancy.companyId, query);
  }

  @Get('stats')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  stats(
    @CurrentTenancy() tenancy: { companyId: string },
    @Query() query: CashStatsQueryDto,
  ) {
    return this.cash.stats(tenancy.companyId, query);
  }

  @Post('collections')
  @HttpCode(201)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  createCollection(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Body() dto: CreateCollectionDto,
  ) {
    return this.cash.createCollection(tenancy.companyId, user.id, dto);
  }

  @Post('collections/:id/confirm')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  confirmCollection(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cash.confirmCollection(tenancy.companyId, user.id, id);
  }

  @Get('collections/:id/receipt')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  async collectionReceipt(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const doc = await this.documents.generateReceipt(
      tenancy.companyId,
      user.id,
      id,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${doc.filename}"`,
    );
    if (doc.documentId) {
      res.setHeader('X-Authority-Document-Id', doc.documentId);
    }
    return new StreamableFile(doc.buffer);
  }

  @Post('collections/:id/send-receipt')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  sendCollectionReceipt(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.documents.sendReceipt(tenancy.companyId, user.id, id);
  }

  @Get('disbursements')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  listDisbursements(
    @CurrentTenancy() tenancy: { companyId: string },
    @Query() query: ListDisbursementsQueryDto,
  ) {
    return this.disbursements.list(tenancy.companyId, query);
  }

  @Post('disbursements')
  @HttpCode(201)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  createDisbursement(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Body() dto: CreateDisbursementDto,
  ) {
    return this.disbursements.create(tenancy.companyId, user.id, dto);
  }

  @Post('disbursements/:id/confirm')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  confirmDisbursement(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.disbursements.confirm(tenancy.companyId, user.id, id);
  }

  @Get('disbursements/:id/transfer-order')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  async disbursementTransferOrder(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const doc = await this.documents.generateTransferOrder(
      tenancy.companyId,
      user.id,
      id,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${doc.filename}"`,
    );
    if (doc.documentId) {
      res.setHeader('X-Authority-Document-Id', doc.documentId);
    }
    return new StreamableFile(doc.buffer);
  }

  @Post('disbursements/:id/send-transfer-order')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  sendDisbursementTransferOrder(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.documents.sendTransferOrder(tenancy.companyId, user.id, id);
  }

  @Get('disbursement-stats')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  disbursementStats(
    @CurrentTenancy() tenancy: { companyId: string },
    @Query() query: CashStatsQueryDto,
  ) {
    return this.disbursements.stats(tenancy.companyId, query);
  }

  @Get('position')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  position(@CurrentTenancy() tenancy: { companyId: string }) {
    return this.cash.position(tenancy.companyId);
  }

  @Get('closes')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashClose)
  listCloses(
    @CurrentTenancy() tenancy: { companyId: string },
    @Query() query: ListClosesQueryDto,
  ) {
    return this.cash.listCloses(tenancy.companyId, query);
  }

  @Post('closes')
  @HttpCode(201)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashClose)
  createClose(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Body() dto: CreateCloseDto,
  ) {
    return this.cash.createClose(tenancy.companyId, user.id, dto);
  }

  @Get('variances')
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashCollect)
  listVariances(
    @CurrentTenancy() tenancy: { companyId: string },
    @Query() query: ListClosesQueryDto,
  ) {
    return this.cash.listVariances(tenancy.companyId, query);
  }

  @Post('closes/:id/approve')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.cashVarianceApprove)
  approveClose(
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cash.approveClose(tenancy.companyId, user.id, id);
  }
}
