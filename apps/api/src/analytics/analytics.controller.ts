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
import { attachSeriesInsights } from './analytics-insights';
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
  async fuel(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FuelStatsQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.fuel(tenancy.companyId, query),
      'liters',
    );
  }

  @Get('sales')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async sales(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: SalesStatsQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.sales(tenancy.companyId, query),
      'revenueTnd',
    );
  }

  @Get('orders')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async orders(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: OrderStatsQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.orders(tenancy.companyId, query),
      'orders',
    );
  }

  @Get('finance')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async finance(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.finance(tenancy.companyId, query),
      'collectedTnd',
    );
  }

  @Get('payments')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async payments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: PaymentsStatsQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.payments(tenancy.companyId, query),
      'totalTnd',
    );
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
  async consumables(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: ConsumablesQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.consumables(tenancy.companyId, query),
      'orderedTnd',
    );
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
  async inventory(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.inventory(tenancy.companyId, query),
      'issuesQty',
    );
  }

  @Get('delivery')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async delivery(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.delivery(tenancy.companyId, query),
      'delivered',
    );
  }

  @Get('procurement')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async procurement(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.procurement(tenancy.companyId, query),
      'orderedTnd',
    );
  }

  @Get('materials')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async materials(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsDomainQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.materials(tenancy.companyId, query),
      'qty',
    );
  }

  @Get('labels')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async labels(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsRangeQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.labels(tenancy.companyId, query),
      'copies',
    );
  }

  @Get('bilan')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async bilan(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsRangeQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.bilan(tenancy.companyId, query),
      'resultNet',
    );
  }

  @Get('hr')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  async hr(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: AnalyticsRangeQueryDto,
  ) {
    return attachSeriesInsights(
      await this.analytics.hr(tenancy.companyId, query),
      'netPayTnd',
    );
  }

  @Get('overview')
  @RequirePermission(PERMISSION_KEYS.analyticsRead)
  overview(@CurrentTenancy() tenancy: TenancyContext) {
    return this.analytics.overview(tenancy.companyId);
  }
}
