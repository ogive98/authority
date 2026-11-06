import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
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
  ListClosesQueryDto,
  ListCollectionsQueryDto,
} from './cash.dto';
import { CashService } from './cash.service';

@Controller('api/v1/cash')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard)
@RequireModule('cash')
export class CashController {
  constructor(private readonly cash: CashService) {}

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
