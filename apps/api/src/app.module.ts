import './load-env';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { HealthModule } from './health/health.module';
import { IdentityModule } from './identity/identity.module';
import { UsersModule } from './identity/users.module';
import { OrganizationModule } from './organization/organization.module';
import { PrismaModule } from './prisma/prisma.module';
import { ModulesRegistryModule } from './modules-registry/modules-registry.module';
import { AuditModule } from './audit/audit.module';
import { AuditQueryModule } from './audit/audit-query.module';
import { PartnerModule } from './partner/partner.module';
import { PlatformModule } from './platform/platform.module';
import { LicenseModule } from './license/license.module';
import { ControlCenterModule } from './control-center/control-center.module';
import { SettingsModule } from './settings/settings.module';
import { ThunderModule } from './thunder-core/thunder.module';
import { ProductsModule } from './products/products.module';
import { MasterDataModule } from './master-data/master-data.module';
import { CustomersModule } from './customers/customers.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { FleetModule } from './fleet/fleet.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { InventoryModule } from './inventory/inventory.module';
import { SalesModule } from './sales/sales.module';
import { DeliveryModule } from './delivery/delivery.module';
import { FinanceModule } from './finance/finance.module';
import { DocumentsModule } from './documents/documents.module';
import { AccountingModule } from './accounting/accounting.module';
import { CustomerPortalModule } from './customer-portal/customer-portal.module';
import { EmployeePortalModule } from './employee-portal/employee-portal.module';
import { MessagingModule } from './messaging/messaging.module';
import { DispatchModule } from './dispatch/dispatch.module';
import { BackupModule } from './backup/backup.module';
import { RepairModule } from './repair/repair.module';
import { ShieldModule } from './shield/shield.module';
import { ProductionModule } from './production/production.module';
import { TaxModule } from './tax/tax.module';
import { HrModule } from './hr/hr.module';
import { AttendanceModule } from './attendance/attendance.module';
import { AutomationModule } from './automation/automation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ForgeModule } from './forge/forge.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { ProcurementModule } from './procurement/procurement.module';
import { BomModule } from './bom/bom.module';
import { CostingModule } from './costing/costing.module';
import { QualityModule } from './quality/quality.module';
import { HaccpModule } from './haccp/haccp.module';
import { TraceabilityModule } from './traceability/traceability.module';
import { LabelsModule } from './labels/labels.module';
import { PrintModule } from './print/print.module';
import { CashModule } from './cash/cash.module';
import { DocSealModule } from './doc-seal/doc-seal.module';
import { DocTemplatesModule } from './doc-templates/doc-template.module';
import { PdfRendererModule } from './common/pdf-renderer.module';

@Module({
  imports: [
    // Plafond global anti-abus par IP ; les routes d'authentification ont
    // un quota bien plus strict via @Throttle.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 600 }]),
    PdfRendererModule,
    DocSealModule,
    DocTemplatesModule,
    PrismaModule,
    HealthModule,
    AuditModule,
    IdentityModule,
    UsersModule,
    OrganizationModule,
    ModulesRegistryModule,
    PlatformModule,
    LicenseModule,
    ControlCenterModule,
    SettingsModule,
    ThunderModule,
    MasterDataModule,
    ProductsModule,
    CustomersModule,
    SuppliersModule,
    FleetModule,
    MaintenanceModule,
    InventoryModule,
    SalesModule,
    DeliveryModule,
    TaxModule,
    HrModule,
    AttendanceModule,
    FinanceModule,
    DocumentsModule,
    AccountingModule,
    CustomerPortalModule,
    EmployeePortalModule,
    MessagingModule,
    DispatchModule,
    RepairModule,
    BackupModule,
    ShieldModule,
    ProductionModule,
    AutomationModule,
    NotificationsModule,
    ForgeModule,
    AnalyticsModule,
    ProcurementModule,
    BomModule,
    CostingModule,
    QualityModule,
    HaccpModule,
    TraceabilityModule,
    LabelsModule,
    PrintModule,
    AuditQueryModule,
    PartnerModule,
    CashModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
