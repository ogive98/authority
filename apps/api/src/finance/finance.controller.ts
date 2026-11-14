import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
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
  AllocateOpenItemDto,
  ConfirmAllocationDto,
  CreateApBillDto,
  CreateApPaymentDto,
  CreateBankAccountDto,
  CreateBankStatementLinesDto,
  CreateCreditNoteDto,
  CreateInvoiceDto,
  CreateOpenItemDto,
  CreatePaymentDto,
  CreatePromiseDto,
  IgnoreBankLineDto,
  ImportBankCsvDto,
  ImportBankOfxDto,
  MatchBankLineDto,
  UpdateInvoiceDto,
  PrepareDunningDto,
  ReviewPaymentDeclarationDto,
  SimulateAllocationDto,
  TransitionInstrumentDto,
  UpdateBankAccountDto,
  WeighInvoiceDto,
} from './finance.dto';
import { ApBillService } from './ap-bill.service';
import { ApPaymentService } from './ap-payment.service';
import { BankingService } from './banking.service';
import { CreditNoteService } from './credit-note.service';
import { CreditNotePdfService } from './credit-note-pdf.service';
import { DunningService } from './dunning.service';
import { FinanceService } from './finance.service';
import { InvoicePdfService } from './invoice-pdf.service';
import { InvoiceService } from './invoice.service';
import { PaymentDeclarationService } from './payment-declaration.service';
import { PaymentService } from './payment.service';
import { PromiseService } from './promise.service';
import { ExpertiseResolverService } from '../settings/expertise-resolver.service';
import { CurrentUser } from '../identity/identity.decorators';
import type { IamUser } from '@prisma/client';

@Controller('api/v1/finance')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('finance')
export class FinanceController {
  constructor(
    private readonly financeService: FinanceService,
    private readonly invoiceService: InvoiceService,
    private readonly invoicePdf: InvoicePdfService,
    private readonly creditNoteService: CreditNoteService,
    private readonly creditNotePdf: CreditNotePdfService,
    private readonly paymentService: PaymentService,
    private readonly apPaymentService: ApPaymentService,
    private readonly apBillService: ApBillService,
    private readonly promiseService: PromiseService,
    private readonly paymentDeclarations: PaymentDeclarationService,
    private readonly bankingService: BankingService,
    private readonly dunningService: DunningService,
    private readonly expertise: ExpertiseResolverService,
  ) {}

  /**
   * FODEC / timbre / RAS / TEJ readiness (D092 + D246).
   * Null values = expert not yet entered in Préférences — never invent rates.
   * TEJ never exposes a transmission API (out: pretend).
   */
  @Get('expertise-hints')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  async expertiseHints(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('rasBase') rasBaseRaw?: string,
  ) {
    const [fodec, timbre, ras, tej] = await Promise.all([
      this.expertise.getFodec(tenancy.companyId),
      this.expertise.getTimbre(tenancy.companyId),
      this.expertise.getRas(tenancy.companyId),
      this.expertise.getTej(tenancy.companyId),
    ]);
    const rasBase = rasBaseRaw ? Number(rasBaseRaw) : NaN;
    const rasPreview = Number.isFinite(rasBase)
      ? await this.expertise.previewRas(tenancy.companyId, rasBase)
      : null;
    return {
      companyId: tenancy.companyId,
      fodec,
      timbre,
      ras,
      tej,
      rasPreview,
      tejTransmission: 'DISABLED' as const,
      prefsHref: '/settings#expertise',
      note: 'Apply FODEC/timbre/RAS only when VALIDATED; TEJ params local only — no invented rates, no TEJ transmission.',
    };
  }

  @Get('home-kpis')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  homeKpis(@CurrentTenancy() tenancy: TenancyContext) {
    return this.financeService.homeKpis(tenancy.companyId);
  }

  @Get('open-items')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  list(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
    @Query('overdue') overdueRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const overdue =
      overdueRaw === '1' ||
      overdueRaw?.toLowerCase() === 'true' ||
      overdueRaw?.toLowerCase() === 'yes';
    return this.financeService.list(tenancy.companyId, {
      q,
      status,
      customerId,
      overdue: overdue || undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('open-items/:id')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  get(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.financeService.get(tenancy.companyId, id);
  }

  @Get('credit/:customerId')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  credit(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.financeService.creditSnapshot(tenancy.companyId, customerId);
  }

  /** D181 — AR aging buckets for customer hub. */
  @Get('aging/:customerId')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  aging(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.financeService.arAging(tenancy.companyId, customerId);
  }

  /** D181 — credit + aging + counts for AUTHORITY customer hub. */
  @Get('customers/:customerId/overview')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  customerOverview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.financeService.customerFinancialOverview(
      tenancy.companyId,
      customerId,
    );
  }

  @Post('open-items')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  create(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateOpenItemDto,
  ) {
    return this.financeService.create(tenancy.companyId, dto);
  }

  @Post('open-items/:id/allocate')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  allocate(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AllocateOpenItemDto,
  ) {
    return this.financeService.allocate(tenancy.companyId, id, dto);
  }

  @Get('invoices')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listInvoices(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
    @Query('driverId') driverId?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.invoiceService.list(tenancy.companyId, {
      q,
      status,
      customerId,
      driverId,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('invoices/:id')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  getInvoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoiceService.get(tenancy.companyId, id);
  }

  @Get('invoices/:id/history')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listInvoiceHistory(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('cursor', new ParseUUIDPipe({ optional: true })) cursor?: string,
  ) {
    return this.invoiceService.listHistory(tenancy.companyId, id, cursor);
  }

  /** D315 — HTML→PDF stream + persist Documents (link FIN_INVOICE). */
  @Get('invoices/:id/pdf')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  async getInvoicePdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.invoicePdf.generateAndPersist(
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

  @Post('invoices')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  createInvoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateInvoiceDto,
  ) {
    return this.invoiceService.create(tenancy.companyId, dto);
  }

  @Patch('invoices/:id')
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  updateInvoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInvoiceDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.invoiceService.update(tenancy.companyId, id, dto, user.id);
  }

  @Patch('invoices/:id/weigh')
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  weighInvoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WeighInvoiceDto,
    @CurrentUser() user: IamUser,
  ) {
    return this.invoiceService.weigh(tenancy.companyId, id, dto, user.id);
  }

  @Post('invoices/:id/issue')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  issueInvoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoiceService.issue(tenancy.companyId, id);
  }

  @Post('invoices/:id/cancel')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  cancelInvoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoiceService.cancel(tenancy.companyId, id);
  }

  /** D342 — comptabiliser (ou re-comptabiliser) une facture émise. */
  @Post('invoices/:id/account')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.accountingPost)
  accountInvoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoiceService.account(tenancy.companyId, id);
  }

  /** D342 — suppression douce (brouillon / annulée uniquement). */
  @Delete('invoices/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  deleteInvoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoiceService.remove(tenancy.companyId, id);
  }

  @Get('credit-notes')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listCreditNotes(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('invoiceId') invoiceId?: string,
    @Query('customerId') customerId?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.creditNoteService.list(tenancy.companyId, {
      q,
      status,
      invoiceId,
      customerId,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('credit-notes/:id')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  getCreditNote(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.creditNoteService.get(tenancy.companyId, id);
  }

  /** D354 — PDF serveur de l'avoir (filigrane brouillon / annulé). */
  @Get('credit-notes/:id/pdf')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  async getCreditNotePdf(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.creditNotePdf.generate(tenancy.companyId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    return new StreamableFile(result.buffer);
  }

  @Post('credit-notes')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  createCreditNote(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateCreditNoteDto,
  ) {
    return this.creditNoteService.create(tenancy.companyId, dto);
  }

  @Post('credit-notes/:id/issue')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  issueCreditNote(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.creditNoteService.issue(tenancy.companyId, id);
  }

  @Post('credit-notes/:id/cancel')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  cancelCreditNote(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.creditNoteService.cancel(tenancy.companyId, id);
  }

  @Get('payments')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listPayments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.paymentService.list(tenancy.companyId, {
      q,
      status,
      customerId,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('payments/:id')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  getPayment(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.paymentService.get(tenancy.companyId, id);
  }

  @Post('payments')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  createPayment(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.paymentService.create(tenancy.companyId, dto);
  }

  @Post('payments/:id/allocate/simulate')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  simulateAllocation(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SimulateAllocationDto,
  ) {
    return this.paymentService.simulate(tenancy.companyId, id, dto);
  }

  @Post('payments/:id/allocate/confirm')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  confirmAllocation(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmAllocationDto,
  ) {
    return this.paymentService.confirm(tenancy.companyId, id, dto);
  }

  @Post('payments/:id/reverse')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  reversePayment(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.paymentService.reverse(tenancy.companyId, id);
  }

  @Get('instruments')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listInstruments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('status') status?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.paymentService.listInstruments(tenancy.companyId, {
      status,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Get('instruments/:id')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  getInstrument(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.paymentService.getInstrument(tenancy.companyId, id);
  }

  @Patch('instruments/:id/status')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  transitionInstrument(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionInstrumentDto,
  ) {
    return this.paymentService.transitionInstrument(tenancy.companyId, id, dto);
  }

  @Get('promises')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listPromises(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
    @Query('openItemId') openItemId?: string,
    @Query('broken') brokenRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const broken =
      brokenRaw === '1' ||
      brokenRaw?.toLowerCase() === 'true' ||
      brokenRaw?.toLowerCase() === 'yes';
    return this.promiseService.list(tenancy.companyId, {
      q,
      status,
      customerId,
      openItemId,
      broken: broken || undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('promises/:id')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  getPromise(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.promiseService.get(tenancy.companyId, id);
  }

  @Post('promises')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  createPromise(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreatePromiseDto,
  ) {
    return this.promiseService.create(tenancy.companyId, dto);
  }

  @Post('promises/:id/cancel')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  cancelPromise(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.promiseService.cancel(tenancy.companyId, id);
  }

  /** D243 — portal payment declarations (ADV review; no FinPayment auto-create). */
  @Get('payment-declarations')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listPaymentDeclarations(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.paymentDeclarations.list(tenancy.companyId, {
      q,
      status,
      customerId,
      limit: Number.isFinite(limit) ? limit : undefined,
      cursor,
    });
  }

  @Get('payment-declarations/:id')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  getPaymentDeclaration(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.paymentDeclarations.get(tenancy.companyId, id);
  }

  @Post('payment-declarations/:id/acknowledge')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  acknowledgePaymentDeclaration(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewPaymentDeclarationDto,
  ) {
    return this.paymentDeclarations.acknowledge(
      tenancy.companyId,
      id,
      user.id,
      dto,
    );
  }

  @Post('payment-declarations/:id/reject')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  rejectPaymentDeclaration(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: IamUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewPaymentDeclarationDto,
  ) {
    return this.paymentDeclarations.reject(tenancy.companyId, id, user.id, dto);
  }

  /** D189 — multi-bank accounts + soft statement match (no GL). */
  @Get('bank-accounts')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listBankAccounts(@CurrentTenancy() tenancy: TenancyContext) {
    return this.bankingService.listAccounts(tenancy.companyId);
  }

  @Post('bank-accounts')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  createBankAccount(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateBankAccountDto,
  ) {
    return this.bankingService.createAccount(tenancy.companyId, dto);
  }

  @Patch('bank-accounts/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  updateBankAccount(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBankAccountDto,
  ) {
    return this.bankingService.updateAccount(tenancy.companyId, id, dto);
  }

  @Get('bank-accounts/:id/lines')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listBankLines(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('status') status?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.bankingService.listLines(tenancy.companyId, id, {
      status,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Post('bank-accounts/:id/lines')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  addBankLines(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateBankStatementLinesDto,
  ) {
    return this.bankingService.addLines(tenancy.companyId, id, dto);
  }

  /** D205 — AP disbursements (vendorName free text). */
  @Get('ap-payments')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listApPayments(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('apBillId') apBillId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.apPaymentService.list(tenancy.companyId, {
      q,
      status,
      apBillId,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Post('ap-payments')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  createApPayment(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateApPaymentDto,
  ) {
    return this.apPaymentService.create(tenancy.companyId, dto);
  }

  /** D236 / D250 — AP vendor bills (optional supplier master link, no GL). */
  @Get('ap-bills')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listApBills(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.apBillService.list(tenancy.companyId, {
      q,
      status,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Get('ap-bills/:id')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  getApBill(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.apBillService.get(tenancy.companyId, id);
  }

  @Post('ap-bills')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  createApBill(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: CreateApBillDto,
  ) {
    return this.apBillService.create(tenancy.companyId, dto);
  }

  @Post('ap-bills/:id/post')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  postApBill(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.apBillService.post(tenancy.companyId, id);
  }

  @Post('ap-bills/:id/cancel')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  cancelApBill(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.apBillService.cancel(tenancy.companyId, id);
  }

  @Get('bank-treasury')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  bankTreasury(@CurrentTenancy() tenancy: TenancyContext) {
    return this.bankingService.treasury(tenancy.companyId);
  }

  @Post('bank-accounts/:id/lines/csv/preview')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  previewBankCsv(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImportBankCsvDto,
  ) {
    return this.bankingService.previewCsv(tenancy.companyId, id, dto);
  }

  @Post('bank-accounts/:id/lines/csv')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  importBankCsv(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImportBankCsvDto,
  ) {
    return this.bankingService.importCsv(tenancy.companyId, id, dto);
  }

  @Post('bank-accounts/:id/lines/ofx/preview')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  previewBankOfx(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImportBankOfxDto,
  ) {
    return this.bankingService.previewOfx(tenancy.companyId, id, dto);
  }

  @Post('bank-accounts/:id/lines/ofx')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  importBankOfx(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImportBankOfxDto,
  ) {
    return this.bankingService.importOfx(tenancy.companyId, id, dto);
  }

  @Post('bank-lines/:id/ignore')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  ignoreBankLine(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IgnoreBankLineDto,
  ) {
    return this.bankingService.ignoreLine(tenancy.companyId, id, dto);
  }

  @Post('bank-lines/:id/unignore')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  unignoreBankLine(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bankingService.unignoreLine(tenancy.companyId, id);
  }

  @Post('bank-lines/:id/post-fee')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  postBankFee(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bankingService.postFee(tenancy.companyId, id);
  }

  @Get('bank-lines/:id/candidates')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  bankMatchCandidates(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bankingService.matchCandidates(tenancy.companyId, id);
  }

  @Post('bank-lines/:id/match')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  matchBankLine(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MatchBankLineDto,
  ) {
    return this.bankingService.matchLine(tenancy.companyId, id, dto);
  }

  @Post('bank-lines/:id/unmatch')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeAllocate)
  unmatchBankLine(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bankingService.unmatchLine(tenancy.companyId, id);
  }

  /** D190 — human-gated dunning (mailto / wa.me). */
  @Get('open-items/:id/dunning/preview')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  dunningPreview(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.dunningService.preview(tenancy.companyId, id);
  }

  @Get('dunning')
  @RequirePermission(PERMISSION_KEYS.financeArRead)
  listDunning(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('status') status?: string,
    @Query('openItemId') openItemId?: string,
    @Query('customerId') customerId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return this.dunningService.list(tenancy.companyId, {
      status,
      openItemId,
      customerId,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @Post('dunning/prepare')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  prepareDunning(
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: PrepareDunningDto,
  ) {
    return this.dunningService.prepare(tenancy.companyId, dto);
  }

  @Post('dunning/:id/confirm')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  confirmDunning(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.dunningService.confirm(tenancy.companyId, id);
  }

  /** D194 — explicit SMTP / WA Cloud send after confirm (mailto/wa.me stay fallback). */
  @Post('dunning/:id/send')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  sendDunning(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.dunningService.send(tenancy.companyId, id);
  }
}
