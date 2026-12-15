import { Module, forwardRef } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { FinanceModule } from '../finance/finance.module';
import { AccountingModule } from '../accounting/accounting.module';
import { AutomationModule } from '../automation/automation.module';
import { IdentityModule } from '../identity/identity.module';
import { InfrastructureModule } from '../infrastructure/infrastructure.module';
import { InventoryModule } from '../inventory/inventory.module';
import { LicenseModule } from '../license/license.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PrismaModule } from '../prisma/prisma.module';
import { BackupModule } from '../backup/backup.module';
import { FleetModule } from '../fleet/fleet.module';
import { HrModule } from '../hr/hr.module';
import { ProcurementModule } from '../procurement/procurement.module';
import { SalesModule } from '../sales/sales.module';
import { AdapterRegistryService } from './adapters/adapter.registry';
import { ThunderAdaptersRegistrar } from './adapters/thunder-adapters.registrar';
import { ThunderAutomationRegistrar } from './automation/thunder-automation.registrar';
import { ThunderNotificationsRegistrar } from './notifications/thunder-notifications.registrar';
import { AdmissionOrchestratorService } from './admission/admission-orchestrator.service';
import { ThunderDomainRegistrar } from './domain/thunder-domain.registrar';
import { ConsumerRegistryService } from './events/consumer-registry.service';
import { EventConsumerHost } from './events/event-consumer.host';
import { EventConsumerWorker } from './events/event-consumer.worker';
import { OutboxDlqService } from './events/outbox-dlq.service';
import { OutboxPublisherService } from './events/outbox-publisher.service';
import { OutboxPublisherWorker } from './events/outbox-publisher.worker';
import { ProcessedEventService } from './events/processed-event.service';
import { RecommendationService } from './intel/recommendation.service';
import { SignalService } from './intel/signal.service';
import { ThunderIntelRegistrar } from './intel/thunder-intel.registrar';
import { DlqService } from './jobs/dlq/dlq.service';
import { JobEnqueueService } from './jobs/job-enqueue.service';
import { JobProcessorHost } from './jobs/job-processor.host';
import { JobQueryService } from './jobs/job-query.service';
import { JobRegistryService } from './jobs/job-registry.service';
import { ModuleHookBootstrap } from './module-hooks/module-hook.bootstrap';
import { ThunderModuleHooksRegistrar } from './module-hooks/thunder-module-hooks.registrar';
import { MonitorSnapshotService } from './observability/monitor-snapshot.service';
import { ThunderMetricsService } from './observability/thunder-metrics.service';
import { ThunderCcLayoutService } from './cc-layout/thunder-cc-layout.service';
import { CircuitBreakerService } from './resilience/circuit-breaker.service';
import { PlanAbcPolicyService } from './resilience/plan-abc/plan-abc-policy.service';
import { PlanCRegistryService } from './resilience/plan-c-registry.service';
import { CapacityPlannerWorker } from './resources/capacity-planner.worker';
import { ResourceManagerService } from './resources/resource-manager.service';
import { WatchdogService } from './resources/watchdog.service';
import { WatchdogWorker } from './resources/watchdog.worker';
import { RuleDefService } from './rules/rule-def.service';
import { RuleEngineService } from './rules/rule-engine.service';
import { ThunderRulesRegistrar } from './rules/thunder-rules.registrar';
import { ThunderController } from './thunder.controller';
import { ThunderDevOnlyGuard } from './thunder-dev-only.guard';
import { IntentEntityResolver } from './intent/intent-entity-resolver.service';
import { IntentPrepareService } from './intent/intent-prepare.service';
import { IntentCatalogueService } from './intent/intent-catalogue.service';
import { IntentActionsService } from './intent/intent-actions.service';
import { IntentAliasesService } from './intent/intent-aliases.service';
import { IntentPreferencesService } from './intent/intent-preferences.service';
import { IntentRecentPurchasesService } from './intent/intent-recent-purchases.service';
import { IntentExecuteService } from './intent/intent-execute.service';

@Module({
  imports: [
    PrismaModule,
    InfrastructureModule,
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    ModulesRegistryModule,
    LicenseModule,
    EntitlementsModule,
    AuditModule,
    InventoryModule,
    FinanceModule,
    AccountingModule,
    AutomationModule,
    NotificationsModule,
    forwardRef(() => BackupModule),
    FleetModule,
    HrModule,
    ProcurementModule,
    SalesModule,
  ],
  controllers: [ThunderController],
  providers: [
    ThunderDevOnlyGuard,
    IntentEntityResolver,
    IntentPrepareService,
    IntentCatalogueService,
    IntentActionsService,
    IntentAliasesService,
    IntentPreferencesService,
    IntentRecentPurchasesService,
    IntentExecuteService,
    AdapterRegistryService,
    ThunderAdaptersRegistrar,
    JobRegistryService,
    JobEnqueueService,
    JobProcessorHost,
    JobQueryService,
    DlqService,
    ConsumerRegistryService,
    ProcessedEventService,
    OutboxDlqService,
    OutboxPublisherService,
    OutboxPublisherWorker,
    EventConsumerHost,
    EventConsumerWorker,
    CircuitBreakerService,
    PlanCRegistryService,
    PlanAbcPolicyService,
    ResourceManagerService,
    CapacityPlannerWorker,
    WatchdogService,
    WatchdogWorker,
    AdmissionOrchestratorService,
    ThunderMetricsService,
    MonitorSnapshotService,
    ThunderCcLayoutService,
    RuleDefService,
    RuleEngineService,
    ThunderRulesRegistrar,
    SignalService,
    RecommendationService,
    ThunderIntelRegistrar,
    ThunderDomainRegistrar,
    ThunderAutomationRegistrar,
    ThunderNotificationsRegistrar,
    ThunderModuleHooksRegistrar,
    ModuleHookBootstrap,
  ],
  exports: [
    JobEnqueueService,
    JobProcessorHost,
    JobQueryService,
    DlqService,
    OutboxDlqService,
    OutboxPublisherService,
    EventConsumerHost,
    ProcessedEventService,
    CircuitBreakerService,
    PlanCRegistryService,
    PlanAbcPolicyService,
    ResourceManagerService,
    WatchdogService,
    JobRegistryService,
    AdmissionOrchestratorService,
    ThunderMetricsService,
    MonitorSnapshotService,
    RuleDefService,
    RuleEngineService,
    SignalService,
    RecommendationService,
    AdapterRegistryService,
    ConsumerRegistryService,
  ],
})
export class ThunderModule {}
