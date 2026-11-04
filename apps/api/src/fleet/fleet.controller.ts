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
  UseGuards,
} from '@nestjs/common';
import type { IamUser } from '@prisma/client';
import { CurrentUser } from '../identity/identity.decorators';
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
  AssignFuelCardDto,
  CreateAssignmentDto,
  CreateFuelCardDto,
  CreateVehicleDto,
  CreateVehicleLogDto,
  FleetDriverAssignmentsQueryDto,
  FleetDriverLookupQueryDto,
  FleetDriverVehicleQueryDto,
  FleetFuelCardQueryDto,
  FleetFuelRangeQueryDto,
  FleetReadingQueryDto,
  SaveFleetReadingsDto,
  UpdateFuelCardDto,
  UpdateVehicleDriverDto,
  UpdateVehicleDto,
} from './fleet.dto';
import { FleetService } from './fleet.service';

@Controller('api/v1/fleet')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('fleet')
export class FleetController {
  constructor(private readonly fleetService: FleetService) {}

  @Get('drivers')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  listDrivers(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FleetDriverLookupQueryDto,
  ) {
    return this.fleetService.listDrivers(tenancy.companyId, query);
  }

  @Get('driver-vehicles')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  listDriverVehicles(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FleetDriverVehicleQueryDto,
  ) {
    return this.fleetService.listDriverVehicles(tenancy.companyId, query);
  }

  @Get('driver-assignments')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  listDriverAssignments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FleetDriverAssignmentsQueryDto,
  ) {
    return this.fleetService.listDriverAssignments(tenancy.companyId, query);
  }

  @Patch('vehicles/:id/driver')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  updateVehicleDriver(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVehicleDriverDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.fleetService.updateVehicleDriver(
      tenancy.companyId,
      id,
      dto,
      user.id,
    );
  }

  @Get('vehicles')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  listVehicles(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.fleetService.listVehicles(tenancy.companyId, {
      q,
      status,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('vehicles/:id')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  getVehicle(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.fleetService.getVehicle(tenancy.companyId, id);
  }

  @Get('vehicles/:id/logs')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  listVehicleLogs(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.fleetService.listVehicleLogs(tenancy.companyId, id, {
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Post('vehicles/:id/logs')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  createVehicleLog(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateVehicleLogDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.fleetService.createVehicleLog(
      tenancy.companyId,
      id,
      dto,
      user.id,
    );
  }

  @Post('vehicles')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  createVehicle(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateVehicleDto,
  ) {
    return this.fleetService.createVehicle(tenancy.companyId, dto);
  }

  @Get('readings')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  listDailyReadings(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FleetReadingQueryDto,
  ) {
    return this.fleetService.listDailyReadings(tenancy.companyId, query.readOn);
  }

  @Post('readings')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  saveDailyReadings(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: SaveFleetReadingsDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.fleetService.saveDailyReadings(
      tenancy.companyId,
      dto,
      user.id,
    );
  }

  @Get('vehicles/:id/readings')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  listVehicleReadings(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.fleetService.listVehicleReadings(tenancy.companyId, id, {
      from,
      to,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Get('vehicles/:id/fuel-stats')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  getFuelStats(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: FleetFuelRangeQueryDto,
  ) {
    return this.fleetService.getFuelStats(tenancy.companyId, id, query);
  }

  @Get('fuel-overview')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  getFuelOverview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FleetReadingQueryDto,
  ) {
    return this.fleetService.getFuelOverview(tenancy.companyId, query.readOn);
  }

  @Get('fuel-cards')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  listFuelCards(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FleetFuelCardQueryDto,
  ) {
    return this.fleetService.listFuelCards(tenancy.companyId, query);
  }

  @Get('fuel-cards/overview')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  fuelCardsOverview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: FleetFuelRangeQueryDto,
  ) {
    return this.fleetService.fuelCardsOverview(tenancy.companyId, query);
  }

  @Post('fuel-cards')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  createFuelCard(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateFuelCardDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.fleetService.createFuelCard(
      tenancy.companyId,
      dto,
      user.id,
    );
  }

  @Patch('fuel-cards/:id')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  updateFuelCard(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFuelCardDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.fleetService.updateFuelCard(
      tenancy.companyId,
      id,
      dto,
      user.id,
    );
  }

  @Get('fuel-cards/:id/assignments')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  listFuelCardAssignments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.fleetService.listFuelCardAssignments(
      tenancy.companyId,
      id,
      Number.isFinite(limit) ? limit : undefined,
    );
  }

  @Post('fuel-cards/:id/assign')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  assignFuelCard(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignFuelCardDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.fleetService.assignFuelCard(
      tenancy.companyId,
      id,
      dto,
      user.id,
    );
  }

  @Post('fuel-cards/:id/release')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  releaseFuelCard(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IamUser,
  ) {
    return this.fleetService.releaseFuelCard(
      tenancy.companyId,
      id,
      user.id,
    );
  }

  @Patch('vehicles/:id')
  @RequirePermission(PERMISSION_KEYS.fleetManage)
  updateVehicle(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVehicleDto,
  ) {
    return this.fleetService.updateVehicle(tenancy.companyId, id, dto);
  }

  @Get('assignments')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  listAssignments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('roundId') roundId?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('includeCancelled') includeCancelledRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const includeCancelled =
      includeCancelledRaw === '1' ||
      includeCancelledRaw === 'true' ||
      includeCancelledRaw === 'yes';
    return this.fleetService.listAssignments(tenancy.companyId, {
      roundId,
      vehicleId,
      includeCancelled,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('rounds/:roundId/assign-hints')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  assignHints(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('roundId', ParseUUIDPipe) roundId: string,
  ) {
    return this.fleetService.getAssignHints(tenancy.companyId, roundId);
  }

  @Post('assignments')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  createAssignment(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateAssignmentDto,
  ) {
    return this.fleetService.createAssignment(tenancy.companyId, dto);
  }

  @Post('assignments/:id/cancel')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  cancelAssignment(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.fleetService.cancelAssignment(tenancy.companyId, id);
  }

  @Post('assignments/:id/copy-driver')
  @RequirePermission(PERMISSION_KEYS.fleetAssign)
  copyDriver(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.fleetService.copyDriverToRound(tenancy.companyId, id);
  }
}
