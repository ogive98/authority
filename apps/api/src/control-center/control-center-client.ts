import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import type { KeyObject } from 'node:crypto';
import {
  CONTROL_CENTER_CACHE_VERSION,
  CONTROL_CENTER_ENTITLEMENT_STATES,
  CONTROL_CENTER_LICENSE_STATES,
  CONTROL_CENTER_PATHS,
  CONTROL_CENTER_PURGE_CODES,
  CONTROL_CENTER_SIGNING_ISSUER,
  CONTROL_CENTER_TRUST_ANCHOR_STATUSES,
  type ControlCenterBootstrapBody,
  type ControlCenterCache,
  type ControlCenterDocument,
  type ControlCenterExpectedBinding,
  type ControlCenterTrustedKey,
} from './control-center.constants';
import {
  instantNanos,
  nowNanos,
  payloadHash,
  signInstallationRequest,
  verifyEnvelope,
} from './control-center-crypto';

type JsonRecord = Record<string, unknown>;

export interface VerificationFailure {
  ok: false;
  usable: false;
  reason: string;
  detail?: string;
}

export interface VerifiedBootstrap {
  ok: true;
  bundle: ControlCenterDocument;
  payload: JsonRecord;
  license: { state: string; payload: JsonRecord | null };
  entitlement: {
    state: string;
    assignmentId: string | null;
    payload: JsonRecord | null;
  };
}

export type VerificationResult = VerifiedBootstrap | VerificationFailure;

export interface OfflineSuccess {
  ok: true;
  usable: true;
  licenseState: 'ACTIVE' | 'GRACE';
  license: JsonRecord;
  entitlement: JsonRecord;
  modules: unknown[];
  limits: JsonRecord;
  issuedAt: unknown;
  refreshAfter: unknown;
  offlineCacheUntil: unknown;
}

export type OfflineResult = OfflineSuccess | VerificationFailure;

export interface RefreshSuccess {
  ok: true;
  body: ControlCenterBootstrapBody;
  bundle: ControlCenterDocument;
  payload: JsonRecord;
  license: { state: string; payload: JsonRecord | null };
  entitlement: {
    state: string;
    assignmentId: string | null;
    payload: JsonRecord | null;
  };
  cachePath: string;
}

export interface RefreshFailure extends VerificationFailure {
  status?: number;
  purged?: boolean;
}

export type RefreshResult = RefreshSuccess | RefreshFailure;

function record(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function fail(reason: string, detail = ''): VerificationFailure {
  return { ok: false, usable: false, reason, detail };
}

export function needsRefresh(payload: unknown, now: bigint): boolean {
  const refreshAfter = instantNanos(record(payload)?.refreshAfter);
  return refreshAfter === null || now >= refreshAfter;
}

/** Seules les clés ACTIVE et RETIRED sont des ancres de confiance (ADR-0038 §8). */
export function isTrustAnchorKey(key: ControlCenterTrustedKey): boolean {
  return (
    key.status !== null && CONTROL_CENTER_TRUST_ANCHOR_STATUSES.has(key.status)
  );
}

function normalizeTrustedKeys(
  entries: unknown,
): ControlCenterTrustedKey[] | null {
  if (!Array.isArray(entries)) {
    return null;
  }
  return entries
    .map((entry) => record(entry))
    .filter(
      (entry): entry is JsonRecord =>
        entry !== null &&
        typeof entry.keyId === 'string' &&
        typeof entry.publicKey === 'string',
    )
    .map((entry) => ({
      keyId: entry.keyId as string,
      publicKey: entry.publicKey as string,
      status: typeof entry.status === 'string' ? entry.status : null,
    }));
}

function checkBinding(
  payload: JsonRecord,
  expected: ControlCenterExpectedBinding | null | undefined,
): string | null {
  if (!expected) {
    return 'expected binding missing';
  }
  if (payload.installationId !== expected.installationId) {
    return 'installationId';
  }
  if (payload.instanceId !== expected.instanceId) {
    return 'instanceId';
  }
  if (payload.customerId !== expected.customerId) {
    return 'customerId';
  }
  if (payload.edition !== expected.edition) {
    return 'edition';
  }
  if (payload.environment !== expected.environment) {
    return 'environment';
  }
  return null;
}

function checkResponseConsistency(
  body: ControlCenterBootstrapBody,
  payload: JsonRecord,
): string | null {
  if (body.installation?.id !== payload.installationId) {
    return 'response installation.id';
  }
  if (body.instance?.id !== payload.instanceId) {
    return 'response instance.id';
  }
  if (body.instance?.customerId !== payload.customerId) {
    return 'response instance.customerId';
  }
  if (body.instance?.edition !== payload.edition) {
    return 'response instance.edition';
  }
  if (body.instance?.environment !== payload.environment) {
    return 'response instance.environment';
  }
  if (body.customer?.id !== payload.customerId) {
    return 'response customer.id';
  }
  return null;
}

interface DocumentPolicy {
  states: ReadonlySet<string>;
  documentStates: ReadonlySet<string>;
  stateField: string;
  checkPayload: (
    docPayload: JsonRecord,
    bundlePayload: JsonRecord,
    section: JsonRecord,
  ) => string | null;
}

function checkDocument(
  section: unknown,
  hashKey: string,
  bundlePayload: JsonRecord,
  anchors: Map<string, ControlCenterTrustedKey>,
  label: string,
  policy: DocumentPolicy,
): { ok: true; payload: JsonRecord | null } | VerificationFailure {
  const sectionRecord = record(section);
  const state = sectionRecord?.state;
  if (
    typeof state !== 'string' ||
    !policy.states.has(state) ||
    bundlePayload[policy.stateField] !== state
  ) {
    return fail(
      'BUNDLE_DOCUMENT_INCONSISTENT',
      `${label} state ${String(state)}/${String(bundlePayload[policy.stateField])}`,
    );
  }
  const documentValue = sectionRecord?.document;
  const document =
    documentValue === null ||
    documentValue === undefined ||
    record(documentValue) === null
      ? null
      : (record(documentValue) as unknown as ControlCenterDocument);
  const hasHash = Object.hasOwn(bundlePayload, hashKey);
  const expectsDocument = policy.documentStates.has(state);
  if (expectsDocument && (!document || !hasHash)) {
    return fail(
      'BUNDLE_DOCUMENT_INCONSISTENT',
      `${label} document missing for ${state}`,
    );
  }
  if (!expectsDocument && (document !== null || hasHash)) {
    return fail(
      'BUNDLE_DOCUMENT_INCONSISTENT',
      `${label} document present for ${state}`,
    );
  }
  if (document === null) {
    return { ok: true, payload: null };
  }
  if (
    document.v !== 1 ||
    document.alg !== 'ed25519' ||
    typeof document.signature !== 'string' ||
    !record(document.payload)
  ) {
    return fail(`${label}_FORMAT_INVALID`);
  }
  const anchor =
    typeof document.keyId === 'string'
      ? anchors.get(document.keyId)
      : undefined;
  if (!anchor) {
    return fail(`${label}_KEY_UNKNOWN`, String(document.keyId));
  }
  if (!verifyEnvelope(document, anchor.publicKey)) {
    return fail(`${label}_SIGNATURE_INVALID`);
  }
  if (payloadHash(document) !== bundlePayload[hashKey]) {
    return fail(`${label}_HASH_MISMATCH`);
  }
  const bindingError = policy.checkPayload(
    document.payload,
    bundlePayload,
    record(section) ?? {},
  );
  if (bindingError) {
    return fail(`${label}_BINDING_MISMATCH`, bindingError);
  }
  return { ok: true, payload: document.payload };
}

export function verifyBootstrap(
  input: unknown,
  options: {
    trustedKeys: ControlCenterTrustedKey[] | null | undefined;
    expected: ControlCenterExpectedBinding | null | undefined;
    now: bigint;
    lastIssuedAt?: bigint | null;
  },
): VerificationResult {
  const bodyRecord = record(input);
  const body = (bodyRecord ?? {}) as ControlCenterBootstrapBody;
  const anchors = new Map(
    (options.trustedKeys ?? [])
      .filter((entry) => isTrustAnchorKey(entry))
      .map((entry) => [entry.keyId, entry]),
  );
  const bundleRecord = record(body.bundle);
  if (!bundleRecord) {
    return fail('BUNDLE_MISSING');
  }
  const bundle = bundleRecord as unknown as ControlCenterDocument;
  if (
    bundle.v !== 1 ||
    bundle.alg !== 'ed25519' ||
    typeof bundle.signature !== 'string'
  ) {
    return fail('BUNDLE_FORMAT_INVALID');
  }
  const payload = record(bundle.payload);
  if (!payload) {
    return fail('BUNDLE_FORMAT_INVALID', 'payload missing');
  }
  const anchor =
    typeof bundle.keyId === 'string' ? anchors.get(bundle.keyId) : undefined;
  if (!anchor) {
    return fail('BUNDLE_KEY_UNKNOWN', String(bundle.keyId));
  }
  if (
    body.signing?.algorithm !== 'ed25519' ||
    body.signing?.keyId !== bundle.keyId ||
    body.signing?.publicKey !== anchor.publicKey
  ) {
    return fail(
      'BUNDLE_SIGNING_KEY_MISMATCH',
      `${String(body.signing?.keyId)}/${String(bundle.keyId)}`,
    );
  }
  if (!verifyEnvelope(bundle, anchor.publicKey)) {
    return fail('BUNDLE_SIGNATURE_INVALID');
  }
  if (
    payload.bundleVersion !== 1 ||
    payload.issuer !== CONTROL_CENTER_SIGNING_ISSUER
  ) {
    return fail(
      'BUNDLE_FORMAT_INVALID',
      `${String(payload.bundleVersion)}/${String(payload.issuer)}`,
    );
  }
  const bindingError =
    checkBinding(payload, options.expected) ??
    checkResponseConsistency(body, payload);
  if (bindingError) {
    return fail('BUNDLE_BINDING_MISMATCH', bindingError);
  }
  const issuedAt = instantNanos(payload.issuedAt);
  const offlineCacheUntil = instantNanos(payload.offlineCacheUntil);
  const refreshAfter = instantNanos(payload.refreshAfter);
  if (
    issuedAt === null ||
    offlineCacheUntil === null ||
    refreshAfter === null
  ) {
    return fail('BUNDLE_TIMESTAMP_INVALID');
  }
  if (options.now > offlineCacheUntil) {
    return fail(
      'BUNDLE_STALE',
      `now=${String(options.now)} offlineCacheUntil=${String(offlineCacheUntil)}`,
    );
  }
  const lastIssuedAt = options.lastIssuedAt ?? null;
  if (lastIssuedAt !== null && issuedAt <= lastIssuedAt) {
    return fail('BUNDLE_REPLAYED', `issuedAt=${String(payload.issuedAt)}`);
  }
  const license = checkDocument(
    body.license,
    'licenseDocumentHash',
    payload,
    anchors,
    'LICENSE',
    {
      states: CONTROL_CENTER_LICENSE_STATES,
      documentStates: new Set(['ACTIVE', 'GRACE', 'EXPIRED']),
      stateField: 'licenseState',
      checkPayload: (docPayload, bundlePayload) => {
        if (docPayload.customerId !== bundlePayload.customerId) {
          return 'license customerId';
        }
        if (docPayload.edition !== bundlePayload.edition) {
          return 'license edition';
        }
        return null;
      },
    },
  );
  if (!license.ok) {
    return license;
  }
  const entitlement = checkDocument(
    body.entitlement,
    'entitlementDocumentHash',
    payload,
    anchors,
    'ENTITLEMENT',
    {
      states: CONTROL_CENTER_ENTITLEMENT_STATES,
      documentStates: new Set(['ACTIVE']),
      stateField: 'entitlementState',
      checkPayload: (docPayload, bundlePayload, section) => {
        if (docPayload.assignmentId !== section.assignmentId) {
          return 'entitlement assignmentId';
        }
        if (docPayload.customerId !== bundlePayload.customerId) {
          return 'entitlement customerId';
        }
        if (docPayload.instanceId !== bundlePayload.instanceId) {
          return 'entitlement instanceId';
        }
        return null;
      },
    },
  );
  if (!entitlement.ok) {
    return entitlement;
  }
  return {
    ok: true,
    bundle,
    payload,
    license: {
      state: String(body.license?.state),
      payload: license.payload,
    },
    entitlement: {
      state: String(body.entitlement?.state),
      assignmentId:
        typeof body.entitlement?.assignmentId === 'string'
          ? body.entitlement.assignmentId
          : null,
      payload: entitlement.payload,
    },
  };
}

const DAY_NANOS = 86_400n * 1_000_000_000n;

function evaluateOfflineRights(
  bundlePayload: JsonRecord,
  body: ControlCenterBootstrapBody,
  now: bigint,
): OfflineResult {
  const license = body.license ?? {};
  const licenseDocument = record(license.document);
  if (license.state === 'REVOKED') {
    return fail('LICENSE_REVOKED');
  }
  const licensePayload = record(licenseDocument?.payload);
  if (!licenseDocument || !licensePayload) {
    return fail('LICENSE_REQUIRED');
  }
  const expiresAt = instantNanos(licensePayload.expiresAt);
  if (expiresAt === null) {
    return fail('LICENSE_DOCUMENT_INVALID');
  }
  const graceDaysValue = licensePayload.graceDays;
  const graceDays =
    typeof graceDaysValue === 'number' &&
    Number.isInteger(graceDaysValue) &&
    graceDaysValue >= 0
      ? graceDaysValue
      : 0;
  const graceEnd = expiresAt + BigInt(graceDays) * DAY_NANOS;
  let licenseState: 'ACTIVE' | 'GRACE';
  if (now <= expiresAt) {
    licenseState = 'ACTIVE';
  } else if (now <= graceEnd) {
    licenseState = 'GRACE';
  } else {
    return fail('LICENSE_EXPIRED');
  }
  const entitlement = body.entitlement ?? {};
  const entitlementDocument = record(entitlement.document);
  const entitlementPayload = record(entitlementDocument?.payload);
  if (
    entitlement.state !== 'ACTIVE' ||
    !entitlementDocument ||
    !entitlementPayload
  ) {
    return fail('ENTITLEMENT_INACTIVE', String(entitlement.state));
  }
  const effectiveFrom = instantNanos(entitlementPayload.effectiveFrom);
  const entitlementExpiresAt = instantNanos(entitlementPayload.expiresAt);
  if (effectiveFrom === null || entitlementExpiresAt === null) {
    return fail('ENTITLEMENT_DOCUMENT_INVALID');
  }
  if (now < effectiveFrom) {
    return fail('ENTITLEMENT_NOT_EFFECTIVE');
  }
  if (now > entitlementExpiresAt) {
    return fail('ENTITLEMENT_EXPIRED');
  }
  return {
    ok: true,
    usable: true,
    licenseState,
    license: licensePayload,
    entitlement: entitlementPayload,
    modules: Array.isArray(entitlementPayload.modules)
      ? entitlementPayload.modules
      : [],
    limits: record(entitlementPayload.limits) ?? {},
    issuedAt: bundlePayload.issuedAt,
    refreshAfter: bundlePayload.refreshAfter,
    offlineCacheUntil: bundlePayload.offlineCacheUntil,
  };
}

export function evaluateCache(
  cache: ControlCenterCache | null,
  options: { expected: ControlCenterExpectedBinding; now: bigint },
): OfflineResult {
  if (
    !cache ||
    cache.cacheVersion !== CONTROL_CENTER_CACHE_VERSION ||
    !cache.response ||
    !Array.isArray(cache.trustedKeys)
  ) {
    return fail('NO_CACHE');
  }
  const verified = verifyBootstrap(cache.response, {
    trustedKeys: cache.trustedKeys,
    expected: options.expected,
    now: options.now,
    lastIssuedAt: null,
  });
  if (!verified.ok) {
    return verified.reason === 'BUNDLE_STALE'
      ? fail('CACHE_EXPIRED', verified.detail ?? '')
      : verified;
  }
  return evaluateOfflineRights(verified.payload, cache.response, options.now);
}

export function readCache(cachePath: string): ControlCenterCache | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(cachePath, 'utf8'));
    const cache = record(parsed);
    if (
      !cache ||
      cache.cacheVersion !== CONTROL_CENTER_CACHE_VERSION ||
      !record(cache.response) ||
      !Array.isArray(cache.trustedKeys) ||
      typeof cache.lastIssuedAt !== 'string'
    ) {
      return null;
    }
    return cache as unknown as ControlCenterCache;
  } catch {
    return null;
  }
}

export function writeCacheAtomic(
  cachePath: string,
  cache: ControlCenterCache,
): void {
  mkdirSync(dirname(cachePath), { recursive: true });
  const temporary = `${cachePath}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(cache), {
      encoding: 'utf8',
      flag: 'w',
    });
    renameSync(temporary, cachePath);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

export class RuntimeBootstrapClient {
  private readonly baseUrl: string;

  constructor(
    private readonly options: {
      baseUrl: string;
      installationId: string;
      privateKey: KeyObject;
      cachePath: string;
      expected: ControlCenterExpectedBinding;
      fetchImpl?: typeof fetch;
      clock?: () => number;
      timeoutMs?: number;
    },
  ) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
  }

  private timeoutSignal(): AbortSignal {
    return AbortSignal.timeout(this.options.timeoutMs ?? 10_000);
  }

  private now(): bigint {
    return BigInt((this.options.clock ?? Date.now)()) * 1_000_000n;
  }

  private fetchImpl(): typeof fetch {
    return this.options.fetchImpl ?? fetch;
  }

  cacheExists(): boolean {
    return existsSync(this.options.cachePath);
  }

  readCache(): ControlCenterCache | null {
    return readCache(this.options.cachePath);
  }

  purgeCache(): void {
    rmSync(this.options.cachePath, { force: true });
  }

  async fetchKeyHistory(): Promise<ControlCenterTrustedKey[] | null> {
    try {
      const response = await this.fetchImpl()(
        `${this.baseUrl}${CONTROL_CENTER_PATHS.keysHistory}`,
        {
          headers: { Accept: 'application/json' },
          signal: this.timeoutSignal(),
        },
      );
      if (!response.ok) {
        return null;
      }
      const body: unknown = await response.json().catch(() => null);
      return normalizeTrustedKeys(body);
    } catch {
      return null;
    }
  }

  async signedRequest(
    method: string,
    path: string,
    rawBody = '',
  ): Promise<{ status: number; body: unknown }> {
    const upper = method.toUpperCase();
    const timestamp = (this.options.clock ?? Date.now)();
    const signature = signInstallationRequest(
      this.options.privateKey,
      upper,
      path,
      timestamp,
      rawBody,
    );
    const headers: Record<string, string> = {
      'X-Installation-Id': this.options.installationId,
      'X-Request-Timestamp': String(timestamp),
      'X-Request-Signature': signature,
    };
    if (upper !== 'GET') {
      headers['Content-Type'] = 'application/json';
    }
    const response = await this.fetchImpl()(`${this.baseUrl}${path}`, {
      method: upper,
      headers,
      body: upper === 'GET' ? undefined : rawBody,
      signal: this.timeoutSignal(),
    });
    const text = await response.text();
    let body: unknown = {};
    try {
      body = JSON.parse(text);
    } catch {
      body = {};
    }
    return { status: response.status, body };
  }

  async signedGet(path: string): Promise<{ status: number; body: unknown }> {
    return this.signedRequest('GET', path);
  }

  async signedPost(
    path: string,
    bodyObject: unknown,
  ): Promise<{ status: number; body: unknown }> {
    return this.signedRequest('POST', path, JSON.stringify(bodyObject));
  }

  async refresh(): Promise<RefreshResult> {
    let response: { status: number; body: unknown };
    try {
      response = await this.signedGet(CONTROL_CENTER_PATHS.bootstrap);
    } catch (error) {
      return {
        ...fail(
          'NETWORK_ERROR',
          error instanceof Error ? error.message : String(error),
        ),
        purged: false,
      };
    }
    if (response.status === 403) {
      const code = record(response.body)?.code;
      const reason = typeof code === 'string' ? code : 'FORBIDDEN';
      const purged = CONTROL_CENTER_PURGE_CODES.has(reason);
      if (purged) {
        this.purgeCache();
      }
      return {
        ...fail(reason),
        status: 403,
        purged,
      };
    }
    if (response.status !== 200) {
      return {
        ...fail(`HTTP_${response.status}`),
        status: response.status,
        purged: false,
      };
    }
    const trustedKeys = await this.fetchKeyHistory();
    if (!trustedKeys) {
      return { ...fail('KEY_HISTORY_UNAVAILABLE'), purged: false };
    }
    const invalidKey = trustedKeys.find((key) => !isTrustAnchorKey(key));
    if (invalidKey) {
      return {
        ...fail('KEY_HISTORY_INVALID', invalidKey.keyId),
        purged: false,
      };
    }
    const existing = this.readCache();
    const lastIssuedAt = existing ? instantNanos(existing.lastIssuedAt) : null;
    const verified = verifyBootstrap(response.body, {
      trustedKeys,
      expected: this.options.expected,
      now: this.now(),
      lastIssuedAt,
    });
    if (!verified.ok) {
      return { ...verified, purged: false };
    }
    const body = response.body as ControlCenterBootstrapBody;
    const cache: ControlCenterCache = {
      cacheVersion: CONTROL_CENTER_CACHE_VERSION,
      acceptedAt: new Date((this.options.clock ?? Date.now)()).toISOString(),
      expected: { ...this.options.expected },
      trustedKeys,
      lastIssuedAt: verified.payload.issuedAt as string,
      response: body,
    };
    writeCacheAtomic(this.options.cachePath, cache);
    return {
      ok: true,
      body,
      bundle: verified.bundle,
      payload: verified.payload,
      license: verified.license,
      entitlement: verified.entitlement,
      cachePath: this.options.cachePath,
    };
  }

  evaluateOffline(now: bigint = nowNanos(this.options.clock)): OfflineResult {
    return evaluateCache(this.readCache(), {
      expected: this.options.expected,
      now,
    });
  }
}
