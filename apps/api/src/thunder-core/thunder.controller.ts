import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Res,
  Sse,
  UseGuards,
} from '@nestjs/common';
import type { IamUser } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { Observable, from, interval, map, switchMap } from 'rxjs';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { JobEnqueueService } from './jobs/job-enqueue.service';
import { JobQueryService } from './jobs/job-query.service';
import { RecommendationService } from './intel/recommendation.service';
import { SignalService } from './intel/signal.service';
import { getDefaultEventContractRegistry } from '../modules-registry/catalog/event-contract.registry';
import { ModuleHookRegistry } from '../modules-registry/catalog/module-hook.registry';
import { EntitlementEvaluatorService } from '../entitlements/entitlement-evaluator.service';
import { AdapterRegistryService } from './adapters/adapter.registry';
import { MonitorSnapshotService } from './observability/monitor-snapshot.service';
import { ThunderMetricsService } from './observability/thunder-metrics.service';
import type { ThunderMonitorSnapshot } from './observability/monitor-snapshot.types';
import { ThunderCcLayoutService } from './cc-layout/thunder-cc-layout.service';
import { EnqueueHelloJobDto, EnqueueTestJobDto } from './thunder.dto';
import { ThunderDevOnlyGuard } from './thunder-dev-only.guard';
import { IntentPrepareDto } from './intent/intent.dto';
import { IntentPrepareService } from './intent/intent-prepare.service';
import { IntentActionsService } from './intent/intent-actions.service';
import {
  IntentActionProfileDto,
  IntentActionsPreviewDto,
} from './intent/intent-actions.dto';
import { IntentAliasesDto } from './intent/intent-aliases.dto';
import { IntentAliasesService } from './intent/intent-aliases.service';
import { IntentPreferencesDto } from './intent/intent-preferences.dto';
import { IntentPreferencesService } from './intent/intent-preferences.service';
import { IntentRecentPurchasesQueryDto } from './intent/intent-recent-purchases.dto';
import { IntentRecentPurchasesService } from './intent/intent-recent-purchases.service';
import { IntentExecuteDto } from './intent/intent-execute.dto';
import { IntentExecuteService } from './intent/intent-execute.service';

const MONITOR_SSE_MS = 10_000;

@Controller('api/v1/thunder')
@UseGuards(SessionGuard, TenancyGuard, PermissionGuard)
export class ThunderController {
  constructor(
    private readonly jobEnqueueService: JobEnqueueService,
    private readonly jobQueryService: JobQueryService,
    private readonly monitorSnapshot: MonitorSnapshotService,
    private readonly metrics: ThunderMetricsService,
    private readonly signals: SignalService,
    private readonly recommendations: RecommendationService,
    private readonly moduleHooks: ModuleHookRegistry,
    private readonly adapters: AdapterRegistryService,
    private readonly entitlements: EntitlementEvaluatorService,
    private readonly intentPrepare: IntentPrepareService,
    private readonly ccLayout: ThunderCcLayoutService,
    private readonly intentActions: IntentActionsService,
    private readonly intentAliases: IntentAliasesService,
    private readonly intentPreferences: IntentPreferencesService,
    private readonly intentRecentPurchases: IntentRecentPurchasesService,
    private readonly intentExecute: IntentExecuteService,
  ) {}

  @Get('monitor/snapshot')
  @RequirePermission(PERMISSION_KEYS.systemMonitoringView)
  getMonitorSnapshot() {
    return this.monitorSnapshot.snapshot();
  }

  /** USER layout for Thunder Command Center (set_value USER scope). */
  @Get('cc/layout')
  @RequirePermission(PERMISSION_KEYS.systemMonitoringView)
  async getCcLayout(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    const layout = await this.ccLayout.get(tenancy.companyId, user.id);
    return { layout };
  }

  @Put('cc/layout')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.systemMonitoringView)
  async putCcLayout(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: unknown,
  ) {
    const layout = await this.ccLayout.put(tenancy.companyId, user.id, body);
    return { layout };
  }

  /**
   * AUTHORITY X intent prepare — orchestration only.
   * Resolves entities + AUTHORITY routes / prefill. Never writes ledger.
   */
  @Post('intents/prepare')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  async prepareIntent(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: IntentPrepareDto,
    @Headers('x-correlation-id') correlationHeader?: string,
  ) {
    return this.intentPrepare.prepare({
      companyId: tenancy.companyId,
      siteId: tenancy.siteId,
      userId: user.id,
      dto: body,
      correlationId: correlationHeader ?? randomUUID(),
    });
  }

  /**
   * Last real posted receipts, deduplicated by supplier + product.
   * Read-only: no receipt, PO, price or ledger write.
   */
  @Get('intents/recent-purchases')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  listRecentPurchases(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: IntentRecentPurchasesQueryDto,
  ) {
    return this.intentRecentPurchases.list({
      companyId: tenancy.companyId,
      siteId: tenancy.siteId,
      userId: user.id,
      limit: query.limit ?? 20,
      days: query.days ?? 180,
    });
  }

  @Post('intents/actions/preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  previewIntentActions(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: IntentActionsPreviewDto,
  ) {
    return this.intentActions.preview(
      { companyId: tenancy.companyId, siteId: tenancy.siteId, userId: user.id },
      body,
    );
  }

  /** AUTHORITY X execution after explicit operator confirmation. */
  @Post('intents/execute')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  executeIntent(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: IntentExecuteDto,
  ) {
    return this.intentExecute.execute(
      { companyId: tenancy.companyId, siteId: tenancy.siteId, userId: user.id },
      body,
    );
  }

  @Put('intents/action-profile')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  saveIntentActionProfile(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: IntentActionProfileDto,
  ) {
    return this.intentActions.saveProfile(
      { companyId: tenancy.companyId, siteId: tenancy.siteId, userId: user.id },
      body,
    );
  }

  /** All personal per-operation profiles for the X settings panel (read-only). */
  @Get('intents/action-profiles')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  listIntentActionProfiles(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.intentActions.listProfiles({
      companyId: tenancy.companyId,
      siteId: tenancy.siteId,
      userId: user.id,
    });
  }

  /** Personal pre-check defaults (never execution) for the X settings panel. */
  @Get('intents/preferences')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  getIntentPreferences(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.intentPreferences.get({
      companyId: tenancy.companyId,
      userId: user.id,
    });
  }

  @Put('intents/preferences')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  saveIntentPreferences(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: IntentPreferencesDto,
  ) {
    return this.intentPreferences.save(
      { companyId: tenancy.companyId, userId: user.id },
      body,
    );
  }

  /** Personal short-hands expanded before parsing (USER scope, no migration). */
  @Get('intents/aliases')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  listIntentAliases(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.intentAliases.list({
      companyId: tenancy.companyId,
      userId: user.id,
    });
  }

  @Put('intents/aliases')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  saveIntentAliases(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: IntentAliasesDto,
  ) {
    return this.intentAliases.save(
      { companyId: tenancy.companyId, userId: user.id },
      body,
    );
  }

  @Get('metrics')
  @RequirePermission(PERMISSION_KEYS.systemMonitoringView)
  async getPrometheusMetrics(@Res() res: Response): Promise<void> {
    // Refresh gauges from live snapshot before scrape.
    await this.monitorSnapshot.snapshot();
    const body = await this.metrics.metricsText();
    res.setHeader('Content-Type', this.metrics.contentType);
    res.status(HttpStatus.OK).send(body);
  }

  @Sse('monitor/stream')
  @RequirePermission(PERMISSION_KEYS.systemMonitoringView)
  streamMonitor(): Observable<{ data: ThunderMonitorSnapshot }> {
    return interval(MONITOR_SSE_MS).pipe(
      switchMap(() => from(this.monitorSnapshot.snapshot())),
      map((data) => ({ data })),
    );
  }

  @Post('jobs/hello')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission(PERMISSION_KEYS.thunderJobEnqueue)
  async enqueueHello(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: EnqueueHelloJobDto,
    @Headers('x-correlation-id') correlationHeader?: string,
  ) {
    const result = await this.jobEnqueueService.enqueueHello({
      companyId: tenancy.companyId,
      userId: user.id,
      idempotencyKey: body.idempotencyKey,
      message: body.message,
      correlationId: correlationHeader ?? randomUUID(),
    });

    return result;
  }

  @Post('jobs/fail-retryable')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(ThunderDevOnlyGuard)
  @RequirePermission(PERMISSION_KEYS.thunderJobEnqueue)
  async enqueueFailRetryable(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: EnqueueTestJobDto,
    @Headers('x-correlation-id') correlationHeader?: string,
  ) {
    return this.jobEnqueueService.enqueueFailRetryable({
      companyId: tenancy.companyId,
      userId: user.id,
      idempotencyKey: body.idempotencyKey,
      correlationId: correlationHeader ?? randomUUID(),
    });
  }

  @Post('jobs/breaker-guarded')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(ThunderDevOnlyGuard)
  @RequirePermission(PERMISSION_KEYS.thunderJobEnqueue)
  async enqueueBreakerGuarded(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: EnqueueTestJobDto,
    @Headers('x-correlation-id') correlationHeader?: string,
  ) {
    return this.jobEnqueueService.enqueueBreakerGuarded({
      companyId: tenancy.companyId,
      userId: user.id,
      idempotencyKey: body.idempotencyKey,
      correlationId: correlationHeader ?? randomUUID(),
    });
  }

  @Post('jobs/fail-timeout')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(ThunderDevOnlyGuard)
  @RequirePermission(PERMISSION_KEYS.thunderJobEnqueue)
  async enqueueFailTimeout(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: EnqueueTestJobDto,
    @Headers('x-correlation-id') correlationHeader?: string,
  ) {
    return this.jobEnqueueService.enqueueFailTimeout({
      companyId: tenancy.companyId,
      userId: user.id,
      idempotencyKey: body.idempotencyKey,
      correlationId: correlationHeader ?? randomUUID(),
    });
  }

  @Post('jobs/fail-fatal')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(ThunderDevOnlyGuard)
  @RequirePermission(PERMISSION_KEYS.thunderJobEnqueue)
  async enqueueFailFatal(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() body: EnqueueTestJobDto,
    @Headers('x-correlation-id') correlationHeader?: string,
  ) {
    return this.jobEnqueueService.enqueueFailFatal({
      companyId: tenancy.companyId,
      userId: user.id,
      idempotencyKey: body.idempotencyKey,
      correlationId: correlationHeader ?? randomUUID(),
    });
  }

  @Get('jobs/:id')
  @RequirePermission(PERMISSION_KEYS.thunderJobEnqueue)
  async getJob(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id') jobId: string,
  ) {
    return this.jobQueryService.getJob(jobId, tenancy.companyId);
  }

  @Get('signals')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  listSignals(@CurrentTenancy() tenancy: TenancyContext) {
    return this.signals.list(tenancy.companyId);
  }

  @Get('event-contracts')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  listEventContracts() {
    return getDefaultEventContractRegistry().list();
  }

  @Get('module-hooks')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  listModuleHooks() {
    return {
      contributions: this.moduleHooks.listContributions(),
      lastRuns: this.moduleHooks.listLastRuns(50),
    };
  }

  @Get('module-hooks/health')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  async moduleHooksHealth() {
    return this.moduleHooks.runHealthChecks();
  }

  @Post('signals/:id/ack')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelWrite)
  ackSignal(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id') id: string,
  ) {
    return this.signals.ack(tenancy.companyId, id);
  }

  @Get('recommendations')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  listRecommendations(@CurrentTenancy() tenancy: TenancyContext) {
    return this.recommendations.list(tenancy.companyId);
  }

  @Post('recommendations/:id/ignore')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelWrite)
  ignoreRecommendation(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id') id: string,
  ) {
    return this.recommendations.ignore(tenancy.companyId, id, user.id);
  }

  @Post('recommendations/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelWrite)
  approveRecommendation(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id') id: string,
  ) {
    return this.recommendations.approve(tenancy.companyId, id, user.id);
  }

  @Post('recommendations/:id/apply')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.thunderIntelWrite)
  applyRecommendation(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id') id: string,
  ) {
    return this.recommendations.apply(tenancy.companyId, id, user.id);
  }

  @Get('adapters')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  listAdapters() {
    return this.adapters.list();
  }

  @Get('adapters/health')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  adaptersHealth() {
    return this.adapters.healthAll();
  }

  @Get('entitlements/snapshot')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  entitlementSnapshot(@CurrentTenancy() tenancy: TenancyContext) {
    return this.entitlements.getSnapshot(tenancy.companyId);
  }

  @Get('entitlements/modules/:moduleKey')
  @RequirePermission(PERMISSION_KEYS.thunderIntelRead)
  entitlementModule(
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('moduleKey') moduleKey: string,
  ) {
    return this.entitlements.assertModule(tenancy.companyId, moduleKey);
  }
}
