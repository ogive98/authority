import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  AttAbsenceStatus,
  DlvCrateSheetSource,
  IamSessionRealm,
} from '@prisma/client';
import type { Request, Response } from 'express';
import { sessionCookieOptions } from '../common/session-cookie';
import { AttendanceService } from '../attendance/attendance.service';
import { DeliveryService } from '../delivery/delivery.service';
import { DeliveryCratesService } from '../delivery/delivery-crates.service';
import { BulletinPdfService } from '../hr/bulletin-pdf.service';
import { BulletinService } from '../hr/bulletin.service';
import { HrDocumentService } from '../hr/hr-document.service';
import { HrAdvanceService } from '../hr/hr-advance.service';
import { HrPpeService } from '../hr/hr-ppe.service';
import { HrService } from '../hr/hr.service';
import { CreateOwnAdvanceDto } from '../hr/hr.dto';
import { LoginDto } from '../identity/login.dto';
import { SessionService } from '../identity/session.service';
import { RequireModule } from '../modules-registry/modules.decorators';
import { SalesService } from '../sales/sales.service';
import { toPortalBulletin } from './employee-portal-bulletin.mapper';
import {
  EMPLOYEE_PORTAL_COOKIE_NAME,
  EMPLOYEE_PORTAL_ERROR_CODES,
} from './employee-portal.constants';
import {
  PortalConfirmPreparationDto,
  PortalCrateSheetDto,
  PortalCreateAbsenceDto,
  PortalPatchBankDto,
} from './employee-portal.dto';
import { EmployeePortalAuthService } from './employee-portal-auth.service';
import { EmployeePortalModuleGuard } from './employee-portal-module.guard';
import { EmployeePortalPreparationService } from './employee-portal-preparation.service';
import {
  EmployeePortalSessionGuard,
  type EmployeePortalRequest,
} from './employee-portal-session.guard';
import {
  toPortalDocument,
  toPortalProfile,
  type PortalDashboard,
} from './employee-portal-profile.mapper';
import { EmployeePortalException } from './employee-portal.exception';

@Controller('api/v1/employee-portal')
export class EmployeePortalController {
  constructor(
    private readonly portalAuthService: EmployeePortalAuthService,
    private readonly attendance: AttendanceService,
    private readonly bulletin: BulletinService,
    private readonly bulletinPdf: BulletinPdfService,
    private readonly hrDocuments: HrDocumentService,
    private readonly ppe: HrPpeService,
    private readonly advances: HrAdvanceService,
    private readonly hr: HrService,
    private readonly sessionService: SessionService,
    private readonly delivery: DeliveryService,
    private readonly crates: DeliveryCratesService,
    private readonly sales: SalesService,
    private readonly preparation: EmployeePortalPreparationService,
  ) {}

  @Post('auth/login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.portalAuthService.login({
      email: dto.email,
      password: dto.password,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    this.setSessionCookie(res, result.token, result.session.expiresAt);
    return {
      user: result.user,
      employee: result.employee,
      realm: 'employee_portal',
    };
  }

  @Post('auth/logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[EMPLOYEE_PORTAL_COOKIE_NAME] as
      string | undefined;

    if (token) {
      const session = await this.sessionService.findActiveSession(
        token,
        IamSessionRealm.EMPLOYEE_PORTAL,
      );
      if (session) {
        await this.sessionService.revokeSession(session.id, session.userId);
      }
    }

    res.clearCookie(EMPLOYEE_PORTAL_COOKIE_NAME, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async me(@Req() req: EmployeePortalRequest) {
    return this.portalAuthService.getMe(req.user!.id);
  }

  /** D334 — file livreur automatique (tournées + livraisons du connecté). */
  @Get('delivery-queue')
  @RequireModule('delivery')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async deliveryQueue(@Req() req: EmployeePortalRequest) {
    return this.delivery.myQueue(req.companyId!, req.user!.id);
  }

  /** D334 — file préparateur automatique (commandes confirmées à préparer). */
  @Get('preparation-queue')
  @RequireModule('sales')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async preparationQueue(@Req() req: EmployeePortalRequest) {
    return this.sales.preparationQueue(req.companyId!);
  }

  /** D339 — ma feuille de préparation (filtrée sur le livreur connecté). */
  @Get('preparation-sheet')
  @RequireModule('sales')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async myPreparationSheet(
    @Req() req: EmployeePortalRequest,
    @Query('date') date?: string,
  ) {
    return this.preparation.mySheet(
      req.companyId!,
      req.employeeId!,
      date ?? undefined,
    );
  }

  /** D339 — confirmation préparateur : crée/prépare les feuilles de production. */
  @Post('preparation-sheet/confirm')
  @HttpCode(200)
  @RequireModule('sales')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async confirmPreparation(
    @Req() req: EmployeePortalRequest,
    @Body() dto: PortalConfirmPreparationDto,
  ) {
    return this.preparation.confirm(req.companyId!, req.employeeId!, dto);
  }

  /** Caisses — ma fiche, mon historique et mes consignes (livreur connecté). */
  @Get('crates')
  @RequireModule('delivery')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async myCrates(
    @Req() req: EmployeePortalRequest,
    @Query('days') daysRaw?: string,
  ) {
    const days = daysRaw ? Number(daysRaw) : undefined;
    return this.crates.driverDetail(req.companyId!, req.employeeId!, {
      days: Number.isFinite(days) ? days : undefined,
    });
  }

  /** Caisses — saisie journalière (km, carburant) en attente de validation quai. */
  @Post('crates')
  @HttpCode(201)
  @RequireModule('delivery')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async submitCrates(
    @Req() req: EmployeePortalRequest,
    @Body() dto: PortalCrateSheetDto,
  ) {
    return this.crates.upsertSheet(
      req.companyId!,
      req.user!.id,
      {
        date: dto.date,
        employeeId: req.employeeId!,
        smallDeposited: dto.smallDeposited,
        smallLoaded: dto.smallLoaded,
        largeDeposited: dto.largeDeposited,
        largeLoaded: dto.largeLoaded,
        vehicleId: dto.vehicleId,
        kmDriven: dto.kmDriven,
        fuelLiters: dto.fuelLiters,
        fuelAmount: dto.fuelAmount,
        notes: dto.notes,
      },
      { source: DlvCrateSheetSource.PORTAL },
    );
  }

  /** D232 — update own bank coords (RIB TN checksum). */
  @Patch('me/bank')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async patchBank(
    @Req() req: EmployeePortalRequest,
    @Body() dto: PortalPatchBankDto,
  ) {
    const updated = await this.hr.patchEmployee(
      req.companyId!,
      req.employeeId!,
      {
        bankName: dto.bankName,
        bankAgency: dto.bankAgency,
        bankAccount: dto.bankAccount,
      },
      false,
    );
    return { profile: toPortalProfile(updated) };
  }

  /** D231 — Accueil KPI (own only). */
  @Get('dashboard')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async dashboard(@Req() req: EmployeePortalRequest): Promise<PortalDashboard> {
    const companyId = req.companyId!;
    const employeeId = req.employeeId!;

    const [absences, docs, bulletins] = await Promise.all([
      this.attendance.listAbsences(companyId, { employeeId }),
      this.moduleHrDocs(companyId, employeeId),
      this.moduleBulletins(companyId, employeeId),
    ]);

    const pendingAbsences = absences.filter(
      (a) => a.status === AttAbsenceStatus.REQUESTED,
    ).length;
    const approvedAbsences = absences.filter(
      (a) => a.status === AttAbsenceStatus.APPROVED,
    ).length;
    const last = bulletins[0] ?? null;

    return {
      pendingAbsences,
      approvedAbsences,
      documentCount: docs,
      lastBulletin: last
        ? {
            id: last.id,
            number: last.number,
            periodYm: last.periodYm,
            netPay: last.netPay,
            currency: last.currency,
          }
        : null,
    };
  }

  @Get('absences')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  listAbsences(@Req() req: EmployeePortalRequest) {
    return this.attendance.listAbsences(req.companyId!, {
      employeeId: req.employeeId!,
    });
  }

  @Get('calendar')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  calendar(
    @Req() req: EmployeePortalRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.attendance.getCalendar(req.companyId!, {
      employeeId: req.employeeId!,
      from,
      to,
    });
  }

  @Post('absences')
  @HttpCode(201)
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  createAbsence(
    @Req() req: EmployeePortalRequest,
    @Body() dto: PortalCreateAbsenceDto,
  ) {
    return this.attendance.createAbsence(
      req.companyId!,
      {
        employeeId: req.employeeId!,
        type: dto.type,
        startDate: dto.startDate,
        endDate: dto.endDate,
        reason: dto.reason,
        notes: dto.notes,
      },
      req.user!.id,
    );
  }

  /** D231 — cancel own REQUESTED only (canManage=false). */
  @Post('absences/:id/cancel')
  @HttpCode(200)
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async cancelAbsence(
    @Req() req: EmployeePortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const list = await this.attendance.listAbsences(req.companyId!, {
      employeeId: req.employeeId!,
    });
    const own = list.find((a) => a.id === id);
    if (!own) {
      throw new EmployeePortalException(
        EMPLOYEE_PORTAL_ERROR_CODES.NOT_FOUND,
        'Absence not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.attendance.cancelAbsence(
      req.companyId!,
      id,
      req.user!.id,
      false,
    );
  }

  @Get('documents')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async listDocuments(@Req() req: EmployeePortalRequest) {
    const page = await this.hrDocuments.list(req.companyId!, req.employeeId!);
    return { items: page.items.map(toPortalDocument) };
  }

  @Get('documents/:id/download')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async downloadDocument(
    @Req() req: EmployeePortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.hrDocuments.getDownload(req.companyId!, req.employeeId!, id);
  }

  /** EPI — own equipment, acknowledgement and discharge. */
  @Get('ppe')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async listPpe(@Req() req: EmployeePortalRequest) {
    return this.ppe.listIssues(req.companyId!, {
      employeeId: req.employeeId!,
      limit: 100,
    });
  }

  @Post('ppe/:id/acknowledge')
  @HttpCode(200)
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async acknowledgePpe(
    @Req() req: EmployeePortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ppe.acknowledgeForEmployee(
      req.companyId!,
      req.employeeId!,
      id,
      req.user!.id,
    );
  }

  @Get('ppe/:id/discharge/pdf')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async ppeDischargePdf(
    @Req() req: EmployeePortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.ppe.ensureDischargeForEmployee(
      req.companyId!,
      req.employeeId!,
      id,
      req.user!.id,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader('X-Authority-Document-Id', result.documentId);
    return new StreamableFile(result.buffer);
  }

  /** Avances sur salaire — demande, échéancier, annulation. */
  @Get('advances')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async listAdvances(@Req() req: EmployeePortalRequest) {
    return this.advances.list(req.companyId!, {
      employeeId: req.employeeId!,
      limit: 100,
    });
  }

  @Post('advances')
  @HttpCode(201)
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async requestAdvance(
    @Req() req: EmployeePortalRequest,
    @Body() dto: CreateOwnAdvanceDto,
  ) {
    return this.advances.requestOwn(
      req.companyId!,
      req.employeeId!,
      req.user!.id,
      dto,
    );
  }

  @Post('advances/:id/cancel')
  @HttpCode(200)
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async cancelAdvance(
    @Req() req: EmployeePortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.advances.cancel(
      req.companyId!,
      req.user!.id,
      id,
      req.employeeId!,
    );
  }

  /** D221 — own bulletins only (requires `hr` ENABLED). */
  @Get('bulletins')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async listBulletins(
    @Req() req: EmployeePortalRequest,
    @Query('periodYm') periodYm?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const result = await this.bulletin.list(req.companyId!, {
      employeeId: req.employeeId!,
      periodYm,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
    return { items: result.items.map(toPortalBulletin) };
  }

  @Get('bulletins/:id')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async getBulletin(
    @Req() req: EmployeePortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const row = await this.bulletin.getForEmployee(
      req.companyId!,
      req.employeeId!,
      id,
    );
    return toPortalBulletin(row);
  }

  @Get('bulletins/:id/pdf')
  @RequireModule('hr')
  @UseGuards(EmployeePortalSessionGuard, EmployeePortalModuleGuard)
  async getBulletinPdf(
    @Req() req: EmployeePortalRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    await this.bulletin.getForEmployee(req.companyId!, req.employeeId!, id);
    const result = await this.bulletinPdf.generateAndPersist(
      req.companyId!,
      req.user!.id,
      id,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader('X-Authority-Document-Id', result.documentId);
    return new StreamableFile(result.buffer);
  }

  private async moduleHrDocs(
    companyId: string,
    employeeId: string,
  ): Promise<number> {
    try {
      const page = await this.hrDocuments.list(companyId, employeeId);
      return page.items.length;
    } catch {
      return 0;
    }
  }

  private async moduleBulletins(
    companyId: string,
    employeeId: string,
  ): Promise<
    Array<{
      id: string;
      number: string;
      periodYm: string;
      netPay: string;
      currency: string;
    }>
  > {
    try {
      const result = await this.bulletin.list(companyId, {
        employeeId,
        limit: 1,
      });
      return result.items.map(toPortalBulletin);
    } catch {
      return [];
    }
  }

  private setSessionCookie(res: Response, token: string, expires: Date): void {
    res.cookie(
      EMPLOYEE_PORTAL_COOKIE_NAME,
      token,
      sessionCookieOptions(expires),
    );
  }
}
