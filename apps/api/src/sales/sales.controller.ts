import { tunisDateIso } from "../common/tunis-date";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import {
  CreateSalesOrderDto,
  SendPreparationSheetDto,
  UpdateSalesOrderDto,
} from './sales.dto';
import { SalesService } from './sales.service';
import { PreparationSheetPdfService } from './preparation-sheet-pdf.service';

@Controller('api/v1/sales')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('sales')
export class SalesController {
  constructor(
    private readonly salesService: SalesService,
    private readonly preparationPdf: PreparationSheetPdfService,
  ) {}

  @Get('intake-settings')
  @RequirePermission(PERMISSION_KEYS.salesRead)
  intakeSettings(@CurrentTenancy() tenancy: TenancyContext) {
    return this.salesService.getIntakeSettings(tenancy.companyId);
  }

  @Get('home-kpis')
  @RequirePermission(PERMISSION_KEYS.salesRead)
  homeKpis(@CurrentTenancy() tenancy: TenancyContext) {
    return this.salesService.homeKpis(tenancy.companyId);
  }

  @Get('orders')
  @RequirePermission(PERMISSION_KEYS.salesRead)
  list(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
    @Query('date') date?: string,
    @Query('driverId') driverId?: string,
    @Query('blocked') blocked?: string,
    @Query('stage') stage?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.salesService.list(tenancy.companyId, {
      q,
      status,
      customerId,
      date,
      driverId,
      blocked: blocked === 'true' || blocked === '1',
      stages: stage ? [stage] : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('orders/:id')
  @RequirePermission(PERMISSION_KEYS.salesRead)
  get(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.salesService.get(tenancy.companyId, id);
  }

  @Post('orders')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.salesWrite)
  create(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateSalesOrderDto,
  ) {
    return this.salesService.create(tenancy.companyId, dto);
  }

  @Patch('orders/:id')
  @RequirePermission(PERMISSION_KEYS.salesWrite)
  update(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSalesOrderDto,
  ) {
    return this.salesService.update(tenancy.companyId, id, dto);
  }

  @Post('orders/:id/confirm')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.salesConfirm)
  confirm(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.salesService.confirm(tenancy.companyId, id);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.salesWrite)
  cancel(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.salesService.cancel(tenancy.companyId, id);
  }

  @Get('drivers')
  @RequirePermission(PERMISSION_KEYS.salesRead)
  drivers(@CurrentTenancy() tenancy: TenancyContext) {
    return this.salesService.listDrivers(tenancy.companyId);
  }

  @Get('preparation-sheet')
  @RequirePermission(PERMISSION_KEYS.salesRead)
  preparationSheet(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('date') date?: string,
    @Query('driverId') driverId?: string,
  ) {
    return this.salesService.preparationSheet(tenancy.companyId, {
      date,
      driverId,
    });
  }

  /** D339 — PDF de la feuille (un livreur, la feuille générale, ou tout). */
  @Get('preparation-sheet/pdf')
  @RequirePermission(PERMISSION_KEYS.salesRead)
  async preparationSheetPdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('date') date?: string,
    @Query('driverId') driverId?: string,
    @Query('mode') mode?: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const sheet = await this.salesService.preparationSheet(tenancy.companyId, {
      date,
      driverId,
    });
    const pdfMode =
      mode === 'driver' || mode === 'general' || mode === 'all' ? mode : 'all';
    const buffer = await this.preparationPdf.renderPdf(
      sheet,
      tenancy.companyId,
      null,
      pdfMode,
      driverId,
    );
    const day = sheet.date ?? tunisDateIso();
    res?.setHeader('Content-Type', 'application/pdf');
    res?.setHeader(
      'Content-Disposition',
      `attachment; filename="feuille-preparation-${day}.pdf"`,
    );
    return new StreamableFile(buffer);
  }

  /** D339 — envoi email de la feuille d'un livreur à l'employé (PDF joint). */
  @Post('preparation-sheet/send')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.salesWrite)
  async preparationSheetSend(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: SendPreparationSheetDto,
  ) {
    const sheet = await this.salesService.preparationSheet(tenancy.companyId, {
      date: dto.date,
      driverId: dto.employeeId,
    });
    const result = await this.preparationPdf.sendByEmail({
      companyId: tenancy.companyId,
      sheet,
      employeeId: dto.employeeId,
    });
    return { ok: true, ...result };
  }

  /** D334 — file automatique préparateur : commandes confirmées à préparer. */
  @Get('preparation-queue')
  @RequirePermission(PERMISSION_KEYS.salesRead)
  preparationQueue(@CurrentTenancy() tenancy: TenancyContext) {
    return this.salesService.preparationQueue(tenancy.companyId);
  }
}
