import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { SessionGuard } from '../identity/session.guard';
import type { AuthenticatedRequest } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { AckJobDto, HeartbeatAgentDto, RegisterAgentDto } from './print.dto';
import { PrintService } from './print.service';

@Controller('api/v1/print_agent')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('print')
@RequirePermission(PERMISSION_KEYS.printAgentManage)
export class PrintAgentController {
  constructor(private readonly printService: PrintService) {}

  @Post('print-agents/register')
  @HttpCode(200)
  register(
    @Body() dto: RegisterAgentDto,
    @Req() req: AuthenticatedRequest,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.registerAgent(
      tenancy.companyId,
      this.deviceId(req, tenancy.companyId),
      dto,
    );
  }

  @Post('print-agents/heartbeat')
  @HttpCode(200)
  heartbeat(
    @Body() dto: HeartbeatAgentDto,
    @Req() req: AuthenticatedRequest,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.heartbeatAgent(
      tenancy.companyId,
      this.deviceId(req, tenancy.companyId),
      dto,
    );
  }

  @Get('print-agents/jobs')
  jobs(
    @Query('limit') limit: string | undefined,
    @Req() req: AuthenticatedRequest,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    const parsed = Number(limit);
    return this.printService.claimJobs(
      tenancy.companyId,
      this.deviceId(req, tenancy.companyId),
      Number.isFinite(parsed) && parsed > 0 ? parsed : 10,
    );
  }

  @Post('print-jobs/:id/ack')
  @HttpCode(200)
  ack(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AckJobDto,
    @Req() req: AuthenticatedRequest,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.ackJob(
      tenancy.companyId,
      this.deviceId(req, tenancy.companyId),
      id,
      dto,
    );
  }

  /** Agent calls must carry the paired device token, never a browser cookie. */
  private deviceId(req: AuthenticatedRequest, companyId: string): string {
    if (!req.authorityDevice || req.authorityDevice.companyId !== companyId) {
      throw new UnauthorizedException({
        code: 'PRI.AGENT_REQUIRED',
        message: 'A paired device token is required.',
      });
    }
    return req.authorityDevice.id;
  }
}
