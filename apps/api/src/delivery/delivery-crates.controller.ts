import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { IamUser } from '@prisma/client';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import {
  CreateCrateClientEntryDto,
  PatchCrateSheetDto,
  UpsertCrateSheetDto,
} from './delivery-crates.dto';
import { DeliveryCratesService } from './delivery-crates.service';

@Controller('api/v1/delivery/crates')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('delivery')
export class DeliveryCratesController {
  constructor(private readonly cratesService: DeliveryCratesService) {}

  @Get('board')
  @RequirePermission(PERMISSION_KEYS.deliveryRead)
  board(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('date') date?: string,
  ) {
    return this.cratesService.board(tenancy.companyId, { date });
  }

  @Get('history')
  @RequirePermission(PERMISSION_KEYS.deliveryRead)
  history(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.cratesService.history(tenancy.companyId, {
      from,
      to,
      employeeId,
      status,
      q,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('metrics')
  @RequirePermission(PERMISSION_KEYS.deliveryRead)
  metrics(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('days') daysRaw?: string,
  ) {
    const days = daysRaw ? Number(daysRaw) : undefined;
    return this.cratesService.metrics(tenancy.companyId, {
      days: Number.isFinite(days) ? days : undefined,
    });
  }

  @Get('drivers/:employeeId')
  @RequirePermission(PERMISSION_KEYS.deliveryRead)
  driverDetail(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query('days') daysRaw?: string,
  ) {
    const days = daysRaw ? Number(daysRaw) : undefined;
    return this.cratesService.driverDetail(tenancy.companyId, employeeId, {
      days: Number.isFinite(days) ? days : undefined,
    });
  }

  @Get('clients')
  @RequirePermission(PERMISSION_KEYS.deliveryRead)
  clients(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.cratesService.listClients(tenancy.companyId, {
      q,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Get('clients/:customerId')
  @RequirePermission(PERMISSION_KEYS.deliveryRead)
  clientDetail(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.cratesService.clientDetail(tenancy.companyId, customerId, {
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Post('clients/entries')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.deliveryPrepare)
  createClientEntry(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Body() dto: CreateCrateClientEntryDto,
  ) {
    return this.cratesService.createClientEntry(
      tenancy.companyId,
      user.id,
      dto,
    );
  }

  @Delete('clients/entries/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.deliveryPrepare)
  deleteClientEntry(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cratesService.deleteClientEntry(tenancy.companyId, id);
  }

  @Get('sheets/:id')
  @RequirePermission(PERMISSION_KEYS.deliveryRead)
  getSheet(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cratesService.getSheet(tenancy.companyId, id);
  }

  @Post('sheets')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.deliveryPrepare)
  upsertSheet(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Body() dto: UpsertCrateSheetDto,
  ) {
    return this.cratesService.upsertSheet(tenancy.companyId, user.id, dto);
  }

  @Patch('sheets/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.deliveryPrepare)
  patchSheet(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PatchCrateSheetDto,
  ) {
    return this.cratesService.patchSheet(tenancy.companyId, id, dto);
  }

  @Post('sheets/:id/validate')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.deliveryPrepare)
  validateSheet(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cratesService.validateSheet(tenancy.companyId, user.id, id);
  }

  @Delete('sheets/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.deliveryPrepare)
  deleteSheet(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cratesService.deleteSheet(tenancy.companyId, id);
  }
}
