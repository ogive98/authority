import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../identity/session.guard';
import {
  CreateManagedUserDto,
  ProvisionDefaultsDto,
  ResetManagedUserPasswordDto,
  SetManagedUserRoleDto,
  UpdateManagedUserStatusDto,
} from './super-admin-accounts.dto';
import { SuperAdminAccountsService } from './super-admin-accounts.service';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

@Controller('api/super-admin/v1/users')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminUsersController {
  constructor(
    private readonly accounts: SuperAdminAccountsService,
    private readonly auth: SuperAdminAuthService,
  ) {}

  @Get()
  async list(@Query('companyId') companyId?: string) {
    return this.accounts.list(companyId);
  }

  @Post()
  @HttpCode(201)
  async create(
    @Body() dto: CreateManagedUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);
    return this.accounts.create(
      {
        email: dto.email,
        displayName: dto.displayName,
        roleCode: dto.roleCode,
        companyId: dto.companyId,
      },
      actorUserId,
    );
  }

  @Post('provision-defaults')
  @HttpCode(200)
  async provisionDefaults(
    @Body() dto: ProvisionDefaultsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);
    return this.accounts.provisionDefaults(
      { companyId: dto.companyId },
      actorUserId,
    );
  }

  @Patch(':id/status')
  async setStatus(
    @Param('id') id: string,
    @Body() dto: UpdateManagedUserStatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);
    return this.accounts.setStatus(id, dto.status, {
      actorUserId,
      reason: dto.reason,
    });
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  async resetPassword(
    @Param('id') id: string,
    @Body() dto: ResetManagedUserPasswordDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);
    return this.accounts.resetPassword(id, actorUserId);
  }

  @Patch(':id/role')
  async setRole(
    @Param('id') id: string,
    @Body() dto: SetManagedUserRoleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);
    return this.accounts.setRole(id, dto.roleCode, {
      actorUserId,
      companyId: dto.companyId,
    });
  }
}
