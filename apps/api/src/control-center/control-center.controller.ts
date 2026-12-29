import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../identity/session.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import type {
  CommandProcessResult,
  TelemetrySendResult,
} from './control-center-commands';
import {
  ControlCenterService,
  type ControlCenterRefreshOutcome,
  type ControlCenterState,
} from './control-center.service';

@Controller('api/v1/control-center')
@UseGuards(SessionGuard)
export class ControlCenterController {
  constructor(private readonly controlCenter: ControlCenterService) {}

  @Get('status')
  status(): ControlCenterState {
    return this.controlCenter.getStatus();
  }

  @Post('refresh')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.licenseManage)
  refresh(): Promise<ControlCenterRefreshOutcome> {
    return this.controlCenter.refresh();
  }

  @Post('commands')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.licenseManage)
  commands(): Promise<CommandProcessResult> {
    return this.controlCenter.processCommands();
  }

  @Post('telemetry')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.licenseManage)
  telemetry(): Promise<TelemetrySendResult> {
    return this.controlCenter.sendTelemetry();
  }
}
