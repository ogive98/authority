import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  loadPrivateKey,
  publicKeySpkiBase64,
  fingerprint,
} from './control-center-crypto';
import {
  needsRefresh,
  RuntimeBootstrapClient,
  type OfflineResult,
} from './control-center-client';
import {
  CONTROL_CENTER_CACHE_FILE,
  normalizeControlCenterBaseUrl,
  type ControlCenterExpectedBinding,
  type ControlCenterInstallationState,
  type ControlCenterRuntimeConfig,
} from './control-center.constants';
import {
  processCommands,
  sendTelemetry,
  type CommandProcessResult,
  type TelemetrySendResult,
} from './control-center-commands';
import {
  KeyStoreError,
  unprotectPrivateKey,
  type CommandRunner,
} from './control-center-key-store';
import { EnrollmentError, loadInstallationState } from './control-center-state';
import type { KeyObject } from 'node:crypto';

export interface ControlCenterLastCommands {
  at: string;
  ok: boolean;
  reason: string | null;
  reported: number;
  skipped: number;
}

export interface ControlCenterLastTelemetry {
  at: string;
  ok: boolean;
  reason: string | null;
  health: string | null;
}

export interface ControlCenterState {
  configured: boolean;
  configReason: string | null;
  baseUrl: string | null;
  installationId: string | null;
  keyFingerprint: string | null;
  enforce: boolean;
  lastRefresh: {
    at: string | null;
    ok: boolean | null;
    reason: string | null;
  };
  lastCommands: ControlCenterLastCommands | null;
  lastTelemetry: ControlCenterLastTelemetry | null;
  bootstrap: OfflineResult;
}

export interface ControlCenterRefreshOutcome {
  ok: boolean;
  reason: string | null;
  status: number | null;
  purged: boolean;
  state: ControlCenterState;
}

interface LoadedRuntime {
  status: 'configured' | 'not_configured' | 'invalid';
  reason: string | null;
  config: ControlCenterRuntimeConfig | null;
  privateKey: KeyObject | null;
  refreshIntervalMs: number;
  enforce: boolean;
  installation: ControlCenterInstallationState | null;
  stateDir: string | null;
}

export interface LoadControlCenterRuntimeDeps {
  runner?: CommandRunner;
  platform?: NodeJS.Platform;
}

const DEFAULT_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_COMMANDS_INTERVAL_MS = 60 * 1000;
const DEFAULT_TELEMETRY_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 10_000;

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function defaultCachePath(env: NodeJS.ProcessEnv): string {
  const base =
    env.LOCALAPPDATA?.trim() ||
    env.PROGRAMDATA?.trim() ||
    join(homedir(), '.authority');
  return join(base, 'AUTHORITY', 'control-center-bootstrap.json');
}

export function loadControlCenterRuntime(
  env: NodeJS.ProcessEnv,
  deps: LoadControlCenterRuntimeDeps = {},
): LoadedRuntime {
  const refreshIntervalMs = positiveInt(
    env.AUTHORITY_CC_REFRESH_INTERVAL_MS,
    DEFAULT_REFRESH_INTERVAL_MS,
  );
  const enforce = env.AUTHORITY_CC_ENFORCE === '1';
  const invalid = (reason: string): LoadedRuntime => ({
    status: 'invalid',
    reason,
    config: null,
    privateKey: null,
    refreshIntervalMs,
    enforce,
    installation: null,
    stateDir: null,
  });

  const stateDir = env.AUTHORITY_CC_STATE_DIR?.trim() ?? '';
  if (stateDir) {
    let state: ControlCenterInstallationState;
    try {
      state = loadInstallationState(stateDir);
    } catch (error) {
      return invalid(
        error instanceof EnrollmentError ? error.code : 'STATE_INVALID',
      );
    }
    const baseUrl = normalizeControlCenterBaseUrl(state.baseUrl);
    if (!baseUrl) {
      return invalid('URL_INVALID');
    }
    let privateKey: KeyObject | null = null;
    try {
      const pem = unprotectPrivateKey(state.keyProtection, {
        stateDir,
        runner: deps.runner,
      });
      privateKey = loadPrivateKey(pem);
    } catch (error) {
      return invalid(
        error instanceof KeyStoreError ? error.code : 'KEY_UNPROTECT_FAILED',
      );
    }
    if (!privateKey) {
      return invalid('PRIVATE_KEY_INVALID');
    }
    return {
      status: 'configured',
      reason: null,
      config: {
        baseUrl,
        installationId: state.installationId,
        cachePath:
          env.AUTHORITY_CC_CACHE_FILE?.trim() ||
          join(stateDir, CONTROL_CENTER_CACHE_FILE),
        expected: {
          installationId: state.installationId,
          instanceId: state.instanceId,
          customerId: state.customerId,
          edition: state.edition,
          environment: state.environment,
        },
      },
      privateKey,
      refreshIntervalMs,
      enforce,
      installation: state,
      stateDir,
    };
  }

  const baseUrlRaw = env.AUTHORITY_CONTROL_CENTER_URL?.trim() ?? '';
  const installationId = env.AUTHORITY_CC_INSTALLATION_ID?.trim() ?? '';
  const privateKeyInline = env.AUTHORITY_CC_PRIVATE_KEY ?? '';
  const privateKeyFile = env.AUTHORITY_CC_PRIVATE_KEY_FILE?.trim() ?? '';
  const instanceId = env.AUTHORITY_CC_INSTANCE_ID?.trim() ?? '';
  const customerId = env.AUTHORITY_CC_CUSTOMER_ID?.trim() ?? '';
  const edition = env.AUTHORITY_CC_EDITION?.trim() ?? '';
  const environment = env.AUTHORITY_CC_ENVIRONMENT?.trim() ?? '';

  const anyPresent = [
    baseUrlRaw,
    installationId,
    privateKeyInline.trim(),
    privateKeyFile,
    instanceId,
    customerId,
    edition,
    environment,
  ].some((value) => value.length > 0);
  if (!anyPresent) {
    return {
      status: 'not_configured',
      reason: null,
      config: null,
      privateKey: null,
      refreshIntervalMs,
      enforce,
      installation: null,
      stateDir: null,
    };
  }

  const baseUrl = normalizeControlCenterBaseUrl(baseUrlRaw);
  if (!baseUrl) {
    return invalid('URL_INVALID');
  }
  if (!installationId) {
    return invalid('INSTALLATION_ID_MISSING');
  }
  if (!instanceId || !customerId || !edition || !environment) {
    return invalid('BINDING_MISSING');
  }
  let privateKeyRaw = privateKeyInline;
  if (!privateKeyRaw.trim() && privateKeyFile) {
    try {
      privateKeyRaw = readFileSync(privateKeyFile, 'utf8');
    } catch {
      return invalid('PRIVATE_KEY_UNREADABLE');
    }
  }
  const privateKey = loadPrivateKey(privateKeyRaw);
  if (!privateKey) {
    return invalid('PRIVATE_KEY_INVALID');
  }
  const expected: ControlCenterExpectedBinding = {
    installationId,
    instanceId,
    customerId,
    edition,
    environment,
  };
  return {
    status: 'configured',
    reason: null,
    config: {
      baseUrl,
      installationId,
      cachePath: env.AUTHORITY_CC_CACHE_FILE?.trim() || defaultCachePath(env),
      expected,
    },
    privateKey,
    refreshIntervalMs,
    enforce,
    installation: null,
    stateDir: null,
  };
}

@Injectable()
export class ControlCenterService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ControlCenterService.name);
  private readonly runtime: LoadedRuntime;
  private readonly client: RuntimeBootstrapClient | null;
  private readonly keyFingerprint: string | null;
  private readonly installation: ControlCenterInstallationState | null;
  private readonly stateDir: string | null;
  private lastRefresh: {
    at: string | null;
    ok: boolean | null;
    reason: string | null;
  } = { at: null, ok: null, reason: null };
  private lastCommands: ControlCenterLastCommands | null = null;
  private lastTelemetry: ControlCenterLastTelemetry | null = null;
  private timer: NodeJS.Timeout | null = null;
  private commandsTimer: NodeJS.Timeout | null = null;
  private telemetryTimer: NodeJS.Timeout | null = null;
  private refreshing: Promise<ControlCenterRefreshOutcome> | null = null;
  private processingCommands: Promise<CommandProcessResult> | null = null;
  private sendingTelemetry: Promise<TelemetrySendResult> | null = null;

  constructor() {
    this.runtime = loadControlCenterRuntime(process.env);
    this.installation = this.runtime.installation;
    this.stateDir = this.runtime.stateDir;
    if (
      this.runtime.status === 'configured' &&
      this.runtime.config &&
      this.runtime.privateKey
    ) {
      const publicKey = publicKeySpkiBase64(this.runtime.privateKey);
      this.keyFingerprint = fingerprint(publicKey);
      const timeoutMs = positiveInt(
        process.env.AUTHORITY_CC_TIMEOUT_MS,
        DEFAULT_TIMEOUT_MS,
      );
      this.client = new RuntimeBootstrapClient({
        baseUrl: this.runtime.config.baseUrl,
        installationId: this.runtime.config.installationId,
        privateKey: this.runtime.privateKey,
        cachePath: this.runtime.config.cachePath,
        expected: this.runtime.config.expected,
        timeoutMs,
      });
    } else {
      this.keyFingerprint = null;
      this.client = null;
      if (this.runtime.status === 'invalid') {
        this.logger.warn(
          `Configuration Control Center invalide (${this.runtime.reason ?? 'INCONNU'}).`,
        );
      }
    }
  }

  onApplicationBootstrap(): void {
    if (!this.client) {
      return;
    }
    void this.refresh().catch((error: unknown) => {
      this.logger.warn(
        `Bootstrap Control Center en échec: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
    this.timer = setInterval(() => {
      void this.refreshIfDue().catch(() => undefined);
    }, this.runtime.refreshIntervalMs);
    this.timer.unref?.();
    if (this.installation && this.stateDir) {
      this.commandsTimer = setInterval(
        () => {
          void this.processCommands().catch(() => undefined);
        },
        positiveInt(
          process.env.AUTHORITY_CC_COMMANDS_INTERVAL_MS,
          DEFAULT_COMMANDS_INTERVAL_MS,
        ),
      );
      this.commandsTimer.unref?.();
      this.telemetryTimer = setInterval(
        () => {
          void this.sendTelemetry().catch(() => undefined);
        },
        positiveInt(
          process.env.AUTHORITY_CC_TELEMETRY_INTERVAL_MS,
          DEFAULT_TELEMETRY_INTERVAL_MS,
        ),
      );
      this.telemetryTimer.unref?.();
    }
  }

  onModuleDestroy(): void {
    for (const timer of [this.timer, this.commandsTimer, this.telemetryTimer]) {
      if (timer) {
        clearInterval(timer);
      }
    }
    this.timer = null;
    this.commandsTimer = null;
    this.telemetryTimer = null;
  }

  private async refreshIfDue(): Promise<void> {
    if (!this.client) {
      return;
    }
    const cache = this.client.readCache();
    if (
      cache &&
      !needsRefresh(
        cache.response.bundle?.payload,
        BigInt(Date.now()) * 1_000_000n,
      )
    ) {
      return;
    }
    await this.refresh();
  }

  getStatus(nowMs = Date.now()): ControlCenterState {
    const base: ControlCenterState = {
      configured: this.client !== null,
      configReason:
        this.runtime.status === 'invalid' ? this.runtime.reason : null,
      baseUrl: this.runtime.config?.baseUrl ?? null,
      installationId: this.runtime.config?.installationId ?? null,
      keyFingerprint: this.keyFingerprint,
      enforce: this.runtime.enforce,
      lastRefresh: { ...this.lastRefresh },
      lastCommands: this.lastCommands ? { ...this.lastCommands } : null,
      lastTelemetry: this.lastTelemetry ? { ...this.lastTelemetry } : null,
      bootstrap: {
        ok: false,
        usable: false,
        reason:
          this.runtime.status === 'configured'
            ? 'NO_CACHE'
            : this.runtime.status === 'invalid'
              ? 'CONFIG_INVALID'
              : 'NOT_CONFIGURED',
        detail: '',
      },
    };
    if (!this.client || !this.runtime.config) {
      return base;
    }
    return {
      ...base,
      bootstrap: this.client.evaluateOffline(BigInt(nowMs) * 1_000_000n),
    };
  }

  async refresh(): Promise<ControlCenterRefreshOutcome> {
    if (!this.client) {
      return {
        ok: false,
        reason:
          this.runtime.status === 'invalid'
            ? 'CONFIG_INVALID'
            : 'NOT_CONFIGURED',
        status: null,
        purged: false,
        state: this.getStatus(),
      };
    }
    if (this.refreshing) {
      return this.refreshing;
    }
    this.refreshing = this.runRefresh();
    try {
      return await this.refreshing;
    } finally {
      this.refreshing = null;
    }
  }

  private async runRefresh(): Promise<ControlCenterRefreshOutcome> {
    const client = this.client;
    if (!client) {
      return {
        ok: false,
        reason: 'NOT_CONFIGURED',
        status: null,
        purged: false,
        state: this.getStatus(),
      };
    }
    const result = await client.refresh();
    const at = new Date().toISOString();
    if (result.ok) {
      this.lastRefresh = { at, ok: true, reason: null };
      return {
        ok: true,
        reason: null,
        status: 200,
        purged: false,
        state: this.getStatus(),
      };
    }
    this.lastRefresh = { at, ok: false, reason: result.reason };
    return {
      ok: false,
      reason: result.reason,
      status: result.status ?? null,
      purged: result.purged === true,
      state: this.getStatus(),
    };
  }

  async processCommands(): Promise<CommandProcessResult> {
    const client = this.client;
    const installation = this.installation;
    const stateDir = this.stateDir;
    if (!client || !installation || !stateDir) {
      return {
        ok: false,
        reason: stateDir ? 'NOT_CONFIGURED' : 'STATE_REQUIRED',
      };
    }
    if (this.processingCommands) {
      return this.processingCommands;
    }
    this.processingCommands = (async () => {
      const result = await processCommands(client, installation, stateDir);
      this.lastCommands = {
        at: new Date().toISOString(),
        ok: result.ok,
        reason: result.reason ?? null,
        reported: result.reported ?? 0,
        skipped: result.skipped?.length ?? 0,
      };
      return result;
    })();
    try {
      return await this.processingCommands;
    } finally {
      this.processingCommands = null;
    }
  }

  async sendTelemetry(): Promise<TelemetrySendResult> {
    const client = this.client;
    const installation = this.installation;
    if (!client || !installation || !this.stateDir) {
      return {
        ok: false,
        reason: this.stateDir ? 'NOT_CONFIGURED' : 'STATE_REQUIRED',
      };
    }
    if (this.sendingTelemetry) {
      return this.sendingTelemetry;
    }
    this.sendingTelemetry = (async () => {
      const result = await sendTelemetry(client, installation);
      this.lastTelemetry = {
        at: new Date().toISOString(),
        ok: result.ok,
        reason: result.reason ?? null,
        health: result.health ?? null,
      };
      return result;
    })();
    try {
      return await this.sendingTelemetry;
    } finally {
      this.sendingTelemetry = null;
    }
  }
}
