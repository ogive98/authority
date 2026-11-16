import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { JobRegistryService } from '../thunder-core/jobs/job-registry.service';
import { ModuleHookRegistry } from '../modules-registry/catalog/module-hook.registry';
import { THUNDER_JOB_TYPES } from '../thunder-core/thunder.constants';
import { SHIELD_HEALTH_CHECK_ID, SHIELD_MODULE_KEY } from './shield.constants';
import { ShieldService } from './shield.service';

/**
 * Declares SHIELD to Thunder Core: scan job + module contribution.
 * Keeping the registration here keeps thunder-core free of SHIELD imports.
 */
@Injectable()
export class ShieldThunderRegistrar implements OnModuleInit {
  private readonly logger = new Logger(ShieldThunderRegistrar.name);

  constructor(
    private readonly jobs: JobRegistryService,
    private readonly hooks: ModuleHookRegistry,
    private readonly shield: ShieldService,
  ) {}

  onModuleInit(): void {
    this.jobs.register(
      THUNDER_JOB_TYPES.shieldHealthScan,
      'ops',
      (context) => this.shield.runHealthScanJob(context),
      { moduleKey: SHIELD_MODULE_KEY },
    );

    this.hooks.register(SHIELD_MODULE_KEY, {
      contribution: {
        moduleKey: SHIELD_MODULE_KEY,
        consumers: [],
        jobTypes: [THUNDER_JOB_TYPES.shieldHealthScan],
        healthCheckIds: [SHIELD_HEALTH_CHECK_ID],
        description:
          'SHIELD dashboard aggregation + orchestrated software-state scans',
      },
      onRegister: () => {
        this.logger.log('SHIELD Thunder hooks registered');
      },
      onEnable: (ctx) => {
        this.logger.log(`shield enabled company=${ctx.companyId}`);
      },
      onDisable: (ctx) => {
        this.logger.log(
          `shield disabled company=${ctx.companyId} — scan jobs gated by module state`,
        );
      },
      healthChecks: [
        () => ({
          ok: true,
          checkId: SHIELD_HEALTH_CHECK_ID,
          message: 'SHIELD kernel hooks alive',
        }),
      ],
    });
  }
}
