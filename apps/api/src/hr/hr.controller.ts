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
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { HrPpeIssueStatus, HrPrintDocKind, type IamUser } from '@prisma/client';
import { SessionGuard } from '../identity/session.guard';
import { CurrentUser } from '../identity/identity.decorators';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { PermissionService } from '../permissions/permission.service';
import { DEFAULT_MAX_UPLOAD_MB } from '../platform/platform.constants';
import {
  CreateAdvanceDto,
  CreateBulletinDto,
  CreateCnssSnapshotDto,
  CreateContractDto,
  CreateEmployeeDto,
  CreateIrppSnapshotDto,
  CreateJobTitleDto,
  CreateDocKindDto,
  CreatePayrollCampaignDto,
  CreatePpeIssueDto,
  CreatePpeItemDto,
  CreatePrintTemplateDto,
  CreateTransferOrderDto,
  DecideAdvanceDto,
  DisburseAdvanceDto,
  EndContractDto,
  GeneratePrintPdfDto,
  LosePpeIssueDto,
  PatchContractDto,
  PatchEmployeeDto,
  PatchJobTitleDto,
  PatchDocKindDto,
  PatchPpeItemDto,
  PatchPrintTemplateDto,
  PostPayrollPeriodDto,
  PutAttestationPrintTemplateDto,
  PutContractPrintTemplateDto,
  ReceivePpeStockDto,
  ReplaceIrppBracketsDto,
  ReturnPpeIssueDto,
} from './hr.dto';
import { HrService } from './hr.service';
import { CnssService } from './cnss.service';
import { IrppService } from './irpp.service';
import { BulletinService } from './bulletin.service';
import { BulletinPdfService } from './bulletin-pdf.service';
import { ExpertiseResolverService } from '../settings/expertise-resolver.service';
import { LevyService } from './levy.service';
import { JobTitleService } from './job-title.service';
import { DocKindService } from './doc-kind.service';
import { HR_ERROR_CODES, isHrImageMime } from './hr.constants';
import { HrException } from './hr.exception';
import { HrDocumentService } from './hr-document.service';
import { ContractPdfService } from './contract-pdf.service';
import { ContractPrintSettingsResolver } from './contract-print-settings.resolver';
import { AttestationPdfService } from './attestation-pdf.service';
import { AttestationPrintSettingsResolver } from './attestation-print-settings.resolver';
import { PrintTemplateService } from './print-template.service';
import { TransferOrderService } from './transfer-order.service';
import { TransferOrderPdfService } from './transfer-order-pdf.service';
import { HrPpeService } from './hr-ppe.service';
import { HrAdvanceService } from './hr-advance.service';
import { PayrollDeclarationService } from './payroll-declaration.service';
import { PayrollGlPostingService } from './payroll-gl-posting.service';

const maxUploadBytes =
  Number(process.env.MAX_UPLOAD_MB ?? DEFAULT_MAX_UPLOAD_MB) * 1024 * 1024;

@Controller('api/v1/hr')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('hr')
export class HrController {
  constructor(
    private readonly hr: HrService,
    private readonly cnss: CnssService,
    private readonly irpp: IrppService,
    private readonly bulletin: BulletinService,
    private readonly bulletinPdf: BulletinPdfService,
    private readonly expertise: ExpertiseResolverService,
    private readonly permissions: PermissionService,
    private readonly levies: LevyService,
    private readonly jobTitles: JobTitleService,
    private readonly docKinds: DocKindService,
    private readonly hrDocuments: HrDocumentService,
    private readonly contractPdf: ContractPdfService,
    private readonly contractPrint: ContractPrintSettingsResolver,
    private readonly attestationPdf: AttestationPdfService,
    private readonly attestationPrint: AttestationPrintSettingsResolver,
    private readonly printTemplates: PrintTemplateService,
    private readonly transferOrders: TransferOrderService,
    private readonly transferOrderPdf: TransferOrderPdfService,
    private readonly ppe: HrPpeService,
    private readonly advances: HrAdvanceService,
    private readonly declarations: PayrollDeclarationService,
    private readonly payrollGl: PayrollGlPostingService,
  ) {}

  /**
   * CNSS / IRPP / TFP / FOPROLOS readiness — null until expert validates in Préférences.
   */
  @Get('expertise-hints')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  async expertiseHints(@CurrentTenancy() tenancy: TenancyContext) {
    const snap = await this.expertise.getHrContributionSnapshot(
      tenancy.companyId,
    );
    return {
      companyId: tenancy.companyId,
      ...snap,
      prefsHref: '/settings#expertise',
      note: 'CNSS/IRPP/TFP/FOPROLOS use VALIDATED Prefs only — never invent rates.',
    };
  }

  @Get('levies/preview')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  leviesPreview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('contractId', ParseUUIDPipe) contractId: string,
  ) {
    return this.levies.preview(tenancy.companyId, contractId);
  }

  @Get('job-titles')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  listJobTitles(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('activeOnly') activeOnlyRaw?: string,
  ) {
    const activeOnly = activeOnlyRaw === '1' || activeOnlyRaw === 'true';
    return this.jobTitles.list(tenancy.companyId, { activeOnly });
  }

  /** Identity accounts assigned to this company — for employee link picker (D213). */
  @Get('linkable-users')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  listLinkableUsers(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
  ) {
    return this.hr.listLinkableUsers(tenancy.companyId, { q });
  }

  @Post('job-titles')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createJobTitle(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateJobTitleDto,
  ) {
    return this.jobTitles.create(tenancy.companyId, dto);
  }

  @Patch('job-titles/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  patchJobTitle(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PatchJobTitleDto,
  ) {
    return this.jobTitles.patch(tenancy.companyId, id, dto);
  }

  @Get('doc-kinds')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  listDocKinds(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('activeOnly') activeOnlyRaw?: string,
  ) {
    const activeOnly = activeOnlyRaw === '1' || activeOnlyRaw === 'true';
    return this.docKinds.list(tenancy.companyId, { activeOnly });
  }

  @Post('doc-kinds')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createDocKind(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateDocKindDto,
  ) {
    return this.docKinds.create(tenancy.companyId, dto);
  }

  @Patch('doc-kinds/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  patchDocKind(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PatchDocKindDto,
  ) {
    return this.docKinds.patch(tenancy.companyId, id, dto);
  }

  @Get('cnss/preview')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  cnssPreview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('contractId', ParseUUIDPipe) contractId: string,
    @Query('periodYm') periodYm?: string,
  ) {
    return this.cnss.preview(tenancy.companyId, contractId, periodYm);
  }

  @Get('cnss/snapshots')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  listCnssSnapshots(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('periodYm') periodYm?: string,
    @Query('employeeId') employeeId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.cnss.listSnapshots(tenancy.companyId, {
      periodYm,
      employeeId,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Post('cnss/snapshots')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createCnssSnapshot(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateCnssSnapshotDto,
  ) {
    return this.cnss.createSnapshot(tenancy.companyId, dto);
  }

  @Get('irpp/brackets')
  @RequirePermission(PERMISSION_KEYS.settingsCompanyWrite)
  listIrppBrackets(@CurrentTenancy() tenancy: TenancyContext) {
    return this.irpp.listBrackets(tenancy.companyId);
  }

  @Put('irpp/brackets')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.settingsCompanyWrite)
  replaceIrppBrackets(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: ReplaceIrppBracketsDto,
  ) {
    return this.irpp.replaceBrackets(
      tenancy.companyId,
      dto.brackets.map((b) => ({
        upToMilli: b.upToMilli ?? null,
        rateBps: b.rateBps,
        lawRef: b.lawRef ?? null,
      })),
    );
  }

  @Get('irpp/preview')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  irppPreview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('contractId', ParseUUIDPipe) contractId: string,
    @Query('periodYm') periodYm?: string,
  ) {
    return this.irpp.preview(tenancy.companyId, contractId, periodYm);
  }

  @Get('irpp/snapshots')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  listIrppSnapshots(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('periodYm') periodYm?: string,
    @Query('employeeId') employeeId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.irpp.listSnapshots(tenancy.companyId, {
      periodYm,
      employeeId,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Post('irpp/snapshots')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createIrppSnapshot(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateIrppSnapshotDto,
  ) {
    return this.irpp.createSnapshot(tenancy.companyId, dto);
  }

  @Get('declarations/cnss')
  @RequirePermission(PERMISSION_KEYS.payrollRead)
  cnssDeclaration(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('periodYm') periodYm?: string,
  ) {
    return this.declarations.declaration(tenancy.companyId, 'CNSS', periodYm);
  }

  @Get('declarations/irpp')
  @RequirePermission(PERMISSION_KEYS.payrollRead)
  irppDeclaration(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('periodYm') periodYm?: string,
  ) {
    return this.declarations.declaration(tenancy.companyId, 'IRPP', periodYm);
  }

  @Get('declarations/cnss/csv')
  @RequirePermission(PERMISSION_KEYS.payrollExport)
  async cnssDeclarationCsv(
    @CurrentTenancy() tenancy: TenancyContext,
    @Res({ passthrough: true }) res: Response,
    @Query('periodYm') periodYm?: string,
  ): Promise<string> {
    const out = await this.declarations.declarationCsv(
      tenancy.companyId,
      'CNSS',
      periodYm,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${out.filename}"`,
    );
    return out.csv;
  }

  @Get('declarations/irpp/csv')
  @RequirePermission(PERMISSION_KEYS.payrollExport)
  async irppDeclarationCsv(
    @CurrentTenancy() tenancy: TenancyContext,
    @Res({ passthrough: true }) res: Response,
    @Query('periodYm') periodYm?: string,
  ): Promise<string> {
    const out = await this.declarations.declarationCsv(
      tenancy.companyId,
      'IRPP',
      periodYm,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${out.filename}"`,
    );
    return out.csv;
  }

  @Get('bulletins/posting-status')
  @RequirePermission(PERMISSION_KEYS.payrollRead)
  payrollPostingStatus(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('periodYm') periodYm?: string,
  ) {
    return this.payrollGl.postingStatus(tenancy.companyId, periodYm);
  }

  @Post('bulletins/:id/post-gl')
  @RequirePermission(PERMISSION_KEYS.payrollPost)
  postBulletinGl(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.payrollGl.postBulletin(tenancy.companyId, id);
  }

  @Post('bulletins/post-period')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.payrollPost)
  postPayrollPeriodGl(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: PostPayrollPeriodDto,
  ) {
    return this.payrollGl.postPeriod(tenancy.companyId, dto.periodYm);
  }

  @Get('bulletins/preview')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  bulletinPreview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('contractId', ParseUUIDPipe) contractId: string,
    @Query('periodYm') periodYm?: string,
  ) {
    return this.bulletin.preview(tenancy.companyId, contractId, periodYm);
  }

  @Get('bulletins')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  listBulletins(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('periodYm') periodYm?: string,
    @Query('employeeId') employeeId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.bulletin.list(tenancy.companyId, {
      periodYm,
      employeeId,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Post('bulletins')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createBulletin(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateBulletinDto,
  ) {
    return this.bulletin.create(tenancy.companyId, dto);
  }

  /** P2 — aperçu d'une campagne de paie sur une période. */
  @Get('payroll-campaigns/preview')
  @RequirePermission(PERMISSION_KEYS.payrollRead)
  payrollCampaignPreview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('periodYm') periodYm?: string,
    @Query('employeeIds') employeeIdsRaw?: string,
  ) {
    const employeeIds = employeeIdsRaw
      ? employeeIdsRaw
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)
      : undefined;
    return this.bulletin.campaignPreview(
      tenancy.companyId,
      periodYm,
      employeeIds,
    );
  }

  /** P2 — génération en lot, rejouable (bulletins existants ignorés). */
  @Post('payroll-campaigns')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.payrollWrite)
  payrollCampaignRun(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreatePayrollCampaignDto,
  ) {
    return this.bulletin.campaignRun(
      tenancy.companyId,
      dto.periodYm,
      dto.employeeIds,
    );
  }

  @Get('bulletins/:id')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  getBulletin(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bulletin.getById(tenancy.companyId, id);
  }

  /** D202 — HTML→PDF stream + persist Documents (link HR_BULLETIN). */
  @Get('bulletins/:id/pdf')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  async getBulletinPdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.bulletinPdf.generateAndPersist(
      tenancy.companyId,
      user.id,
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

  /** D222 — company bank accounts usable for salary transfer orders. */
  @Get('transfer-bank-accounts')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  listTransferBankAccounts(@CurrentTenancy() tenancy: TenancyContext) {
    return this.transferOrders.listBankAccounts(tenancy.companyId);
  }

  @Get('transfer-orders')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  listTransferOrders(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('bulletinId') bulletinId?: string,
    @Query('status') status?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.transferOrders.list(tenancy.companyId, {
      bulletinId,
      status,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Post('transfer-orders')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createTransferOrder(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Body() dto: CreateTransferOrderDto,
  ) {
    return this.transferOrders.create(tenancy.companyId, dto, user.id);
  }

  @Get('transfer-orders/:id')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  getTransferOrder(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.transferOrders.getById(tenancy.companyId, id);
  }

  @Post('transfer-orders/:id/confirm')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  confirmTransferOrder(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.transferOrders.confirm(tenancy.companyId, id, user.id);
  }

  @Post('transfer-orders/:id/cancel')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  cancelTransferOrder(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.transferOrders.cancel(tenancy.companyId, id, user.id);
  }

  @Get('transfer-orders/:id/pdf')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  async getTransferOrderPdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.transferOrderPdf.generateAndPersist(
      tenancy.companyId,
      user.id,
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

  @Get('transfer-orders/:id/sepa')
  @RequirePermission(PERMISSION_KEYS.hrWageRead)
  async getTransferOrderSepa(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.transferOrders.exportSepa(
      tenancy.companyId,
      id,
      user.id,
    );
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader('X-Authority-Sepa-Msg-Id', result.msgId);
    return new StreamableFile(Buffer.from(result.xml, 'utf8'));
  }

  /** EPI — catalogue, stock dédié, remises et décharges. */
  @Get('ppe/items')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  listPpeItems(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('activeOnly') activeOnlyRaw?: string,
    @Query('lowStock') lowStockRaw?: string,
  ) {
    return this.ppe.listItems(tenancy.companyId, {
      q,
      activeOnly: activeOnlyRaw === '1' || activeOnlyRaw === 'true',
      lowStock: lowStockRaw === '1' || lowStockRaw === 'true',
    });
  }

  @Post('ppe/items')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createPpeItem(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Body() dto: CreatePpeItemDto,
  ) {
    return this.ppe.createItem(tenancy.companyId, user.id, dto);
  }

  @Patch('ppe/items/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  patchPpeItem(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PatchPpeItemDto,
  ) {
    return this.ppe.patchItem(tenancy.companyId, id, dto);
  }

  @Post('ppe/items/:id/receipts')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  receivePpeStock(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceivePpeStockDto,
  ) {
    return this.ppe.receiveStock(tenancy.companyId, user.id, id, dto);
  }

  @Get('ppe/issues')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  listPpeIssues(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('employeeId') employeeId?: string,
    @Query('itemId') itemId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const statusNorm = status?.trim().toUpperCase();
    const statusEnum =
      statusNorm &&
      Object.values(HrPpeIssueStatus).includes(statusNorm as HrPpeIssueStatus)
        ? (statusNorm as HrPpeIssueStatus)
        : undefined;
    return this.ppe.listIssues(tenancy.companyId, {
      employeeId,
      itemId,
      status: statusEnum,
      q,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Get('ppe/issues/:id')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  getPpeIssue(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ppe.getIssue(tenancy.companyId, id);
  }

  @Post('ppe/issues')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createPpeIssue(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Body() dto: CreatePpeIssueDto,
  ) {
    return this.ppe.createIssue(tenancy.companyId, user.id, dto);
  }

  @Post('ppe/issues/:id/return')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  returnPpeIssue(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReturnPpeIssueDto,
  ) {
    return this.ppe.returnIssue(tenancy.companyId, user.id, id, dto);
  }

  @Post('ppe/issues/:id/lost')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  losePpeIssue(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LosePpeIssueDto,
  ) {
    return this.ppe.markLost(tenancy.companyId, user.id, id, dto);
  }

  @Get('ppe/issues/:id/discharge/pdf')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  async getPpeDischargePdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.ppe.ensureDischarge(
      tenancy.companyId,
      user.id,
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

  /** Avances sur salaire — échéancier + retenue automatique sur bulletin. */
  @Get('advances')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  listAdvances(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('status') status?: string,
    @Query('employeeId') employeeId?: string,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.advances.list(tenancy.companyId, {
      status,
      employeeId,
      q,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Get('advances/:id')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  getAdvance(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.advances.getById(tenancy.companyId, id);
  }

  @Post('advances')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createAdvance(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Body() dto: CreateAdvanceDto,
  ) {
    return this.advances.create(tenancy.companyId, user.id, dto);
  }

  @Post('advances/:id/approve')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  approveAdvance(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideAdvanceDto,
  ) {
    return this.advances.approve(tenancy.companyId, user.id, id, dto);
  }

  @Post('advances/:id/reject')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  rejectAdvance(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideAdvanceDto,
  ) {
    return this.advances.reject(tenancy.companyId, user.id, id, dto);
  }

  @Post('advances/:id/cancel')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  cancelAdvance(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.advances.cancel(tenancy.companyId, user.id, id);
  }

  @Post('advances/:id/disburse')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  disburseAdvance(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DisburseAdvanceDto,
  ) {
    return this.advances.disburse(tenancy.companyId, user.id, id, dto);
  }

  @Get('employees')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  async listEmployees(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const includeWage = await this.permissions.evaluate(
      user.id,
      PERMISSION_KEYS.hrWageRead,
      { companyId: tenancy.companyId },
    );
    return this.hr.listEmployees(tenancy.companyId, {
      q,
      status,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
      includeWage,
    });
  }

  @Get('employees/:id')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  async getEmployee(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const includeWage = await this.permissions.evaluate(
      user.id,
      PERMISSION_KEYS.hrWageRead,
      { companyId: tenancy.companyId },
    );
    return this.hr.getEmployee(tenancy.companyId, id, includeWage);
  }

  @Get('employees/:id/documents')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  listEmployeeDocuments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.hrDocuments.list(tenancy.companyId, id);
  }

  @Post('employees/:id/documents')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: maxUploadBytes } }),
  )
  uploadEmployeeDocument(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile()
    file: { buffer: Buffer; mimetype: string; originalname?: string },
    @Body() body: { title?: string; kindId?: string },
  ) {
    return this.hrDocuments.upload(tenancy.companyId, user.id, id, file, {
      title: body.title,
      kindId: body.kindId,
    });
  }

  @Get('employees/:id/documents/:docId/download')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  downloadEmployeeDocument(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('docId', ParseUUIDPipe) docId: string,
  ) {
    return this.hrDocuments.getDownload(tenancy.companyId, id, docId);
  }

  /** Inline stream for aperçu / impression (same IDOR as download). */
  @Get('employees/:id/documents/:docId/content')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  async streamEmployeeDocument(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('docId', ParseUUIDPipe) docId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.hrDocuments.getContent(
      tenancy.companyId,
      id,
      docId,
    );
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Content-Disposition', `inline; filename="${file.filename}"`);
    res.setHeader('Cache-Control', 'private, max-age=60');
    return new StreamableFile(file.buffer);
  }

  @Post('employees/:id/photo')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: maxUploadBytes } }),
  )
  async uploadEmployeePhoto(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile()
    file: { buffer: Buffer; mimetype: string; originalname?: string },
  ) {
    if (!file?.buffer || !isHrImageMime(file.mimetype)) {
      throw new HrException(
        HR_ERROR_CODES.PHOTO_INVALID,
        'Photo must be JPEG, PNG, WebP or GIF.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const includeWage = await this.permissions.evaluate(
      user.id,
      PERMISSION_KEYS.hrWageRead,
      { companyId: tenancy.companyId },
    );
    const doc = await this.hrDocuments.upload(
      tenancy.companyId,
      user.id,
      id,
      file,
      { title: 'Photo' },
    );
    return this.hr.patchEmployee(
      tenancy.companyId,
      id,
      { photoDocumentId: doc.id },
      includeWage,
    );
  }

  @Post('employees')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async createEmployee(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Body() dto: CreateEmployeeDto,
  ) {
    const includeWage = await this.permissions.evaluate(
      user.id,
      PERMISSION_KEYS.hrWageRead,
      { companyId: tenancy.companyId },
    );
    return this.hr.createEmployee(tenancy.companyId, dto, includeWage);
  }

  @Patch('employees/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async patchEmployee(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PatchEmployeeDto,
  ) {
    const includeWage = await this.permissions.evaluate(
      user.id,
      PERMISSION_KEYS.hrWageRead,
      { companyId: tenancy.companyId },
    );
    return this.hr.patchEmployee(tenancy.companyId, id, dto, includeWage);
  }

  @Post('contracts')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async createContract(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Body() dto: CreateContractDto,
  ) {
    const includeWage = await this.permissions.evaluate(
      user.id,
      PERMISSION_KEYS.hrWageRead,
      { companyId: tenancy.companyId },
    );
    return this.hr.createContract(tenancy.companyId, dto, includeWage);
  }

  @Patch('contracts/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async patchContract(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PatchContractDto,
  ) {
    const includeWage = await this.permissions.evaluate(
      user.id,
      PERMISSION_KEYS.hrWageRead,
      { companyId: tenancy.companyId },
    );
    return this.hr.patchContract(tenancy.companyId, id, dto, includeWage);
  }

  /** D216/D217 — HTML→PDF stream + persist Documents (link HR_CONTRACT). */
  @Get('contracts/:id/pdf')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async getContractPdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('templateId') templateId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.contractPdf.generateAndPersist(
      tenancy.companyId,
      user.id,
      id,
      templateId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader('X-Authority-Document-Id', result.documentId);
    return new StreamableFile(result.buffer);
  }

  /** One-shot PDF with free-text overrides (not persisted to Prefs). */
  @Post('contracts/:id/pdf')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async postContractPdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GeneratePrintPdfDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.contractPdf.generateAndPersist(
      tenancy.companyId,
      user.id,
      id,
      dto.templateId,
      {
        letterhead: dto.letterhead,
        bodyHtml: dto.bodyHtml,
        footer: dto.footer,
      },
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader('X-Authority-Document-Id', result.documentId);
    return new StreamableFile(result.buffer);
  }

  @Get('contract-print-template')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  getContractPrintTemplate(@CurrentTenancy() tenancy: TenancyContext) {
    return this.contractPrint.getTemplate(tenancy.companyId);
  }

  @Put('contract-print-template')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  putContractPrintTemplate(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: PutContractPrintTemplateDto,
  ) {
    return this.contractPrint.putTemplate(tenancy.companyId, dto);
  }

  @Get('attestation-print-template')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  getAttestationPrintTemplate(@CurrentTenancy() tenancy: TenancyContext) {
    return this.attestationPrint.getTemplate(tenancy.companyId);
  }

  @Put('attestation-print-template')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  putAttestationPrintTemplate(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: PutAttestationPrintTemplateDto,
  ) {
    return this.attestationPrint.putTemplate(tenancy.companyId, dto);
  }

  @Get('print-templates')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeRead)
  listPrintTemplates(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('kind') kind?: string,
    @Query('activeOnly') activeOnly?: string,
  ) {
    const kindNorm = kind?.trim().toUpperCase();
    const kindEnum =
      kindNorm &&
      Object.values(HrPrintDocKind).includes(kindNorm as HrPrintDocKind)
        ? (kindNorm as HrPrintDocKind)
        : undefined;
    return this.printTemplates.list(tenancy.companyId, {
      kind: kindEnum,
      activeOnly: activeOnly === '1' || activeOnly === 'true',
    });
  }

  @Post('print-templates')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  createPrintTemplate(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreatePrintTemplateDto,
  ) {
    return this.printTemplates.create(tenancy.companyId, dto);
  }

  @Patch('print-templates/:id')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  patchPrintTemplate(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PatchPrintTemplateDto,
  ) {
    return this.printTemplates.patch(tenancy.companyId, id, dto);
  }

  /** D217 — attestation PDF; requires ACTIVE contract. */
  @Get('employees/:id/attestation/pdf')
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async getAttestationPdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('templateId') templateId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.attestationPdf.generateAndPersist(
      tenancy.companyId,
      user.id,
      id,
      templateId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader('X-Authority-Document-Id', result.documentId);
    return new StreamableFile(result.buffer);
  }

  @Post('employees/:id/attestation/pdf')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async postAttestationPdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GeneratePrintPdfDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.attestationPdf.generateAndPersist(
      tenancy.companyId,
      user.id,
      id,
      dto.templateId,
      {
        letterhead: dto.letterhead,
        bodyHtml: dto.bodyHtml,
        footer: dto.footer,
      },
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader('X-Authority-Document-Id', result.documentId);
    return new StreamableFile(result.buffer);
  }

  @Post('contracts/:id/end')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.hrEmployeeWrite)
  async endContract(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EndContractDto,
  ) {
    const includeWage = await this.permissions.evaluate(
      user.id,
      PERMISSION_KEYS.hrWageRead,
      { companyId: tenancy.companyId },
    );
    return this.hr.endContract(tenancy.companyId, id, dto, includeWage);
  }
}
