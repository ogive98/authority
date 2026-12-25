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
import type {
  ControlCenterExpectedBinding,
  ControlCenterRuntimeConfig,
} from './control-center.constants';
import type { KeyObject } from 'node:crypto';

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
}

const DEFAULT_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 10_000;

function normalizeBaseUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.username || url.password || url.search || url.hash) {
      return null;
    }
    const local =
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '[::1]' ||
      url.hostname === '::1';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
      return null;
    }
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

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
): LoadedRuntime {
  const baseUrlRaw = env.AUTHORITY_CONTROL_CENTER_URL?.trim() ?? '';
  const installationId = env.AUTHORITY_CC_INSTALLATION_ID?.trim() ?? '';
  const privateKeyInline = env.AUTHORITY_CC_PRIVATE_KEY ?? '';
  const privateKeyFile = env.AUTHORITY_CC_PRIVATE_KEY_FILE?.trim() ?? '';
  const instanceId = env.AUTHORITY_CC_INSTANCE_ID?.trim() ?? '';
  const customerId = env.AUTHORITY_CC_CUSTOMER_ID?.trim() ?? '';
  const edition = env.AUTHORITY_CC_EDITION?.trim() ?? '';
  const environment = env.AUTHORITY_CC_ENVIRONMENT?.trim() ?? '';
  const enforce = env.AUTHORITY_CC_ENFORCE === '1';
  const refreshIntervalMs = positiveInt(
    env.AUTHORITY_CC_REFRESH_INTERVAL_MS,
    DEFAULT_REFRESH_INTERVAL_MS,
  );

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
    };
  }

  const invalid = (reason: string): LoadedRuntime => ({
    status: 'invalid',
    reason,
    config: null,
    privateKey: null,
    refreshIntervalMs,
    enforce,
  });

  const baseUrl = normalizeBaseUrl(baseUrlRaw);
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
  private lastRefresh: {
    at: string | null;
    ok: boolean | null;
    reason: string | null;
  } = { at: null, ok: null, reason: null };
  private timer: NodeJS.Timeout | null = null;
  private refreshing: Promise<ControlCenterRefreshOutcome> | null = null;

  constructor() {
    this.runtime = loadControlCenterRuntime(process.env);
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
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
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
}
