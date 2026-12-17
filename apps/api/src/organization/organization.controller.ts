import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { sessionCookieOptions } from '../common/session-cookie';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { CurrentTenancy } from './organization.decorators';
import { ORG_ERROR_CODES, TENANCY_COOKIES } from './organization.constants';
import { OrganizationException } from './organization.exception';
import { SetContextDto } from './set-context.dto';
import { CreateSiteDto } from './create-site.dto';
import { RetireCompanyDto } from './retire-company.dto';
import { UpdateCompanyDto } from './update-company.dto';
import { TenancyGuard } from './tenancy.guard';
import { TenancyService } from './tenancy.service';

@Controller('api/v1/organization')
export class OrganizationController {
  constructor(private readonly tenancyService: TenancyService) {}

  @Get('companies')
  @UseGuards(SessionGuard)
  async listCompanies(@CurrentUser() user: { id: string }) {
    const companies = await this.tenancyService.listAssignedCompanies(user.id);
    return companies.map((company) => ({
      id: company.id,
      code: company.code,
      legalName: company.legalName,
      status: company.status,
    }));
  }

  @Get('companies/:companyId')
  @UseGuards(SessionGuard)
  async getCompany(
    @CurrentUser() user: { id: string },
    @Param('companyId') companyId: string,
  ) {
    await this.tenancyService.assertCompanyAccess(user.id, companyId);
    const company = await this.tenancyService.getCompanyForUser(
      user.id,
      companyId,
    );

    return {
      id: company!.id,
      code: company!.code,
      legalName: company!.legalName,
      status: company!.status,
      addressLine1: company!.addressLine1,
      addressLine2: company!.addressLine2,
      city: company!.city,
      phone: company!.phone,
      email: company!.email,
      website: company!.website,
      fiscalMatricule: company!.fiscalMatricule,
      factorySite: company!.factorySite,
      logoDocumentId: company!.logoDocumentId,
      country: company!.country,
      currency: company!.currency,
      timezone: company!.timezone,
      vatNumber: company!.vatNumber,
    };
  }

  @Patch('companies/:companyId')
  @UseGuards(SessionGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.settingsCompanyWrite)
  async updateCompany(
    @CurrentUser() user: { id: string },
    @Param('companyId') companyId: string,
    @Body() dto: UpdateCompanyDto,
  ) {
    const company = await this.tenancyService.updateCompany(
      user.id,
      companyId,
      dto,
    );
    return {
      id: company.id,
      code: company.code,
      legalName: company.legalName,
      status: company.status,
      addressLine1: company.addressLine1,
      addressLine2: company.addressLine2,
      city: company.city,
      phone: company.phone,
      email: company.email,
      website: company.website,
      fiscalMatricule: company.fiscalMatricule,
      factorySite: company.factorySite,
      logoDocumentId: company.logoDocumentId,
      country: company.country,
      currency: company.currency,
      timezone: company.timezone,
      vatNumber: company.vatNumber,
    };
  }

  @Post('companies/:companyId/retire')
  @HttpCode(200)
  @UseGuards(SessionGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.settingsCompanyWrite)
  async retireCompany(
    @CurrentUser() user: { id: string },
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: RetireCompanyDto,
    @Req() req: Request,
  ) {
    let actingCompanyId: string | undefined;
    try {
      const ctx = await this.tenancyService.resolveContext(
        user.id,
        req.headers,
        req.cookies as Record<string, string | undefined>,
      );
      actingCompanyId = ctx?.companyId;
    } catch {
      actingCompanyId = undefined;
    }

    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];

    return this.tenancyService.retireCompany({
      actorUserId: user.id,
      actingCompanyId,
      targetCompanyId: companyId,
      confirmCode: dto.confirmCode,
      confirmPhrase: dto.confirmPhrase,
      password: dto.password,
      reason: dto.reason,
      correlationId: typeof correlation === 'string' ? correlation : undefined,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('companies/:companyId/sites')
  @UseGuards(SessionGuard, TenancyGuard)
  async listSites(
    @Param('companyId') companyId: string,
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: { companyId: string },
  ) {
    if (tenancy.companyId !== companyId) {
      throw new OrganizationException(
        ORG_ERROR_CODES.CONTEXT_FORBIDDEN,
        'Company context mismatch.',
      );
    }

    const sites = await this.tenancyService.listSitesForCompany(
      user.id,
      companyId,
    );

    return sites.map((site) => ({
      id: site.id,
      code: site.code,
      type: site.type,
      status: site.status,
    }));
  }

  @Post('companies/:companyId/sites')
  @HttpCode(201)
  @UseGuards(SessionGuard, TenancyGuard, PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.orgSiteWrite)
  async createSite(
    @Param('companyId') companyId: string,
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: { companyId: string },
    @Body() dto: CreateSiteDto,
    @Req() req: Request,
  ) {
    if (tenancy.companyId !== companyId) {
      throw new OrganizationException(
        ORG_ERROR_CODES.CONTEXT_FORBIDDEN,
        'Company context mismatch.',
      );
    }

    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];

    const site = await this.tenancyService.createSite({
      userId: user.id,
      companyId,
      input: dto,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
    return {
      id: site.id,
      code: site.code,
      type: site.type,
      status: site.status,
    };
  }

  @Put('me/context')
  @UseGuards(SessionGuard)
  async setContext(
    @CurrentUser() user: { id: string },
    @Body() dto: SetContextDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.tenancyService.assertCompanyAccess(
      user.id,
      dto.companyId,
      dto.siteId,
    );

    res.cookie(
      TENANCY_COOKIES.companyId,
      dto.companyId,
      sessionCookieOptions(new Date(), { expires: undefined }),
    );

    if (dto.siteId) {
      res.cookie(
        TENANCY_COOKIES.siteId,
        dto.siteId,
        sessionCookieOptions(new Date(), { expires: undefined }),
      );
    } else {
      res.clearCookie(TENANCY_COOKIES.siteId);
    }

    return {
      companyId: dto.companyId,
      siteId: dto.siteId ?? null,
    };
  }

  @Get('me/context')
  @UseGuards(SessionGuard)
  async getContext(@CurrentUser() user: { id: string }, @Req() req: Request) {
    const context = await this.tenancyService.resolveContext(
      user.id,
      req.headers,
      req.cookies as Record<string, string | undefined>,
    );

    return context ?? { companyId: null, siteId: null };
  }
}
