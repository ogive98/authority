import { Body, Controller, Get, Put, Query, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../identity/session.guard';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { AnalyticsService } from './analytics.service';
import {
  AnalyticsDomainQueryDto,
  AnalyticsRangeQueryDto,
  ConsumablesConfigDto,
  ConsumablesQueryDto,
  CustomerProductStatsQueryDto,
  FuelStatsQueryDto,
  OrderStatsQueryDto,
  PaymentsStatsQueryDto,
  SalesStatsQueryDto,
} from './analytics.dto';

@Controller('api/v1/analytics')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('summary')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  summary(@CurrentTenancy() tenancy: TenancyContext) {
    return this.analytics.summary(tenancy.companyId);
  }

  @Get('filters')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  filters(@CurrentTenancy() tenancy: TenancyContext) {
    return this.analytics.filters(tenancy.companyId);
  }

  @Get('fuel')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  fuel(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FuelStatsQueryDto,
  ) {
    return this.analytics.fuel(tenancy.companyId, query);
  }

  @Get('sales')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  sales(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: SalesStatsQueryDto,
  ) {
    return this.analytics.sales(tenancy.companyId, query);
  }

  @Get('orders')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  orders(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: OrderStatsQueryDto,
  ) {
    return this.analytics.orders(tenancy.companyId, query);
  }

  @Get('finance')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  finance(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return this.analytics.finance(tenancy.companyId, query);
  }

  @Get('payments')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  payments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: PaymentsStatsQueryDto,
  ) {
    return this.analytics.payments(tenancy.companyId, query);
  }

  @Get('customer-products')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  customerProducts(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: CustomerProductStatsQueryDto,
  ) {
    return this.analytics.customerProducts(tenancy.companyId, query);
  }

  @Get('consumables')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  consumables(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: ConsumablesQueryDto,
  ) {
    return this.analytics.consumables(tenancy.companyId, query);
  }

  @Put('consumables/config')
  @RequirePermission(PERMISSION_KEYS.settingsCompanyWrite)
  saveConsumablesConfig(
    @Body() dto: ConsumablesConfigDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.analytics.saveConsumablesConfig(tenancy.companyId, dto);
  }

  @Get('inventory')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  inventory(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return this.analytics.inventory(tenancy.companyId, query);
  }

  @Get('delivery')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  delivery(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return this.analytics.delivery(tenancy.companyId, query);
  }

  @Get('procurement')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  procurement(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return this.analytics.procurement(tenancy.companyId, query);
  }

  @Get('materials')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  materials(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return this.analytics.materials(tenancy.companyId, query);
  }

  @Get('labels')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  labels(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsRangeQueryDto,
  ) {
    return this.analytics.labels(tenancy.companyId, query);
  }

  @Get('bilan')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  bilan(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsRangeQueryDto,
  ) {
    return this.analytics.bilan(tenancy.companyId, query);
  }

  @Get('overview')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  overview(@CurrentTenancy() tenancy: TenancyContext) {
    return this.analytics.overview(tenancy.companyId);
  }
}
