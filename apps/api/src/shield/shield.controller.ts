import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { RequirePermission } from '../permissions/permission.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import { SHIELD_MODULE_KEY } from './shield.constants';
import { RequestShieldScanDto } from './shield.dto';
import { ShieldService } from './shield.service';

@Controller('api/v1/shield')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule(SHIELD_MODULE_KEY)
export class ShieldController {
  constructor(private readonly shield: ShieldService) {}

  @Get('dashboard')
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  dashboard(@CurrentTenancy() tenancy: TenancyContext) {
    return this.shield.dashboard(tenancy.companyId);
  }

  @Get('health')
  @RequirePermission(PERMISSION_KEYS.shieldHealth)
  health(@CurrentTenancy() tenancy: TenancyContext) {
    return this.shield.health(tenancy.companyId);
  }

  @Get('scans/latest')
  @RequirePermission(PERMISSION_KEYS.shieldHealth)
  latestScan(@CurrentTenancy() tenancy: TenancyContext) {
    return this.shield.latestScan(tenancy.companyId);
  }

  @Post('scans')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  requestScan(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: RequestShieldScanDto,
    @Req() req: Request,
  ) {
    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];
    return this.shield.requestHealthScan({
      companyId: tenancy.companyId,
      userId: user.id,
      idempotencyKey: dto.idempotencyKey,
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
  }
}
