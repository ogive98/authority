import {
  generateKeyPairSync,
  randomUUID,
  sign as cryptoSign,
  type KeyObject,
} from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  canonicalJson,
  generateInstallationKeyPair,
  loadPrivateKey,
  payloadHash,
  publicKeySpkiBase64,
} from './control-center-crypto';
import {
  isTrustAnchorKey,
  RuntimeBootstrapClient,
  verifyBootstrap,
} from './control-center-client';
import {
  CONTROL_CENTER_PATHS,
  type ControlCenterBootstrapBody,
  type ControlCenterDocument,
  type ControlCenterExpectedBinding,
  type ControlCenterInstallationState,
  type ControlCenterTrustedKey,
} from './control-center.constants';
import {
  executeCommand,
  processCommands,
  sendTelemetry,
  verifyDeliveredCommand,
} from './control-center-commands';
import {
  destroyProtectedKey,
  KeyStoreError,
  protectPrivateKey,
  unprotectPrivateKey,
  type CommandRunner,
} from './control-center-key-store';
import {
  EnrollmentError,
  enrollInstallation,
  loadInstallationState,
} from './control-center-state';
import {
  ControlCenterService,
  loadControlCenterRuntime,
} from './control-center.service';
import { ControlCenterController } from './control-center.controller';
import {
  PERMISSION_KEYS,
  PERMISSION_METADATA_KEY,
} from '../permissions/permission.constants';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const NOW_MS = Date.parse('2026-12-29T12:00:00.000Z');
const TEST_BASE_URL = 'https://cc.example.test';
const INSTALLATION_ID = '11111111-1111-4111-8111-111111111111';
const INSTANCE_ID = '22222222-2222-4222-8222-222222222222';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';

const tempDirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

interface SigningKey {
  keyId: string;
  privateKey: KeyObject;
  publicKey: string;
}

function signingKey(keyId: string): SigningKey {
  const pair = generateKeyPairSync('ed25519');
  return {
    keyId,
    privateKey: pair.privateKey,
    publicKey: publicKeySpkiBase64(pair.privateKey),
  };
}

function signedDocument(
  payload: Record<string, unknown>,
  key: SigningKey,
): ControlCenterDocument {
  return {
    v: 1,
    alg: 'ed25519',
    keyId: key.keyId,
    payload,
    signature: cryptoSign(
      null,
      Buffer.from(canonicalJson(payload), 'utf8'),
      key.privateKey,
    ).toString('base64url'),
  };
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function fakeDpapiRunner(): CommandRunner {
  return (command, args, options) => {
    if (command !== 'powershell.exe') {
      return { status: 1, stdout: '' };
    }
    const script = args.join(' ');
    if (script.includes('PSVersionTable')) {
      return { status: 0, stdout: '7' };
    }
    const input = (options?.input ?? '').trim();
    if (script.includes('::Unprotect')) {
      const decoded = Buffer.from(input, 'base64').toString('utf8');
      if (!decoded.startsWith('FAKE:')) {
        return { status: 1, stdout: '' };
      }
      return { status: 0, stdout: decoded.slice(5) };
    }
    if (script.includes('::Protect')) {
      return {
        status: 0,
        stdout: Buffer.from(`FAKE:${input}`, 'utf8').toString('base64'),
      };
    }
    return { status: 1, stdout: '' };
  };
}

function fakeSecretServiceRunner(): CommandRunner {
  const store = new Map<string, string>();
  return (command, args, options) => {
    if (command === 'sh') {
      return { status: 0, stdout: '/usr/bin/secret-tool' };
    }
    if (command !== 'secret-tool') {
      return { status: 1, stdout: '' };
    }
    const verb = args[0];
    const account = args[args.length - 1];
    if (verb === 'store') {
      store.set(account, options?.input ?? '');
      return { status: 0, stdout: '' };
    }
    if (verb === 'lookup') {
      const value = store.get(account);
      return value === undefined
        ? { status: 1, stdout: '' }
        : { status: 0, stdout: value };
    }
    if (verb === 'clear') {
      store.delete(account);
      return { status: 0, stdout: '' };
    }
    return { status: 1, stdout: '' };
  };
}

function keyStoreError(run: () => unknown): KeyStoreError {
  try {
    run();
  } catch (error) {
    if (error instanceof KeyStoreError) {
      return error;
    }
    throw error;
  }
  throw new Error('KeyStoreError attendue');
}

function thrownError(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
    throw error;
  }
  throw new Error('Erreur attendue');
}

async function enrollmentError(
  promise: Promise<unknown>,
): Promise<EnrollmentError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof EnrollmentError) {
      return error;
    }
    throw error;
  }
  throw new Error('EnrollmentError attendue');
}

function clientPolicy(
  acceptedProviders: string[] = ['WINDOWS_DPAPI'],
): Record<string, unknown> {
  return {
    version: 1,
    keyAlgorithm: 'ed25519',
    keyProtection: {
      requirement: 'OS_KEYSTORE_OR_TPM',
      softwareFallbackAllowed: false,
      acceptedProviders,
    },
    cache: { version: 1, atomic: true, plaintextSecretsAllowed: false },
    enrollment: {
      tokenSingleUse: true,
      requiresMachineFingerprint: true,
      publicKeyOnly: true,
    },
  };
}

function enrollResponse(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    installationId: INSTALLATION_ID,
    instanceId: INSTANCE_ID,
    client: { id: CUSTOMER_ID, name: 'Client test' },
    edition: 'pro',
    environment: 'production',
    clientPolicy: clientPolicy(),
    ...overrides,
  };
}

function jsonFetch(body: unknown, status = 200): typeof fetch {
  return async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
}

interface RouteCall {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

type RouteHandler = (call: RouteCall) => { status: number; body: unknown };

function routedFetch(routes: Record<string, RouteHandler>): {
  fetchImpl: typeof fetch;
  calls: RouteCall[];
} {
  const calls: RouteCall[] = [];
  const fetchImpl = async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const url = new URL(rawUrl);
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    if (init?.headers) {
      Object.assign(headers, init.headers as unknown as Record<string, string>);
    }
    const body = typeof init?.body === 'string' ? init.body : '';
    const call: RouteCall = { method, path: url.pathname, headers, body };
    calls.push(call);
    const handler =
      routes[`${method} ${url.pathname}`] ??
      (method === 'POST' && url.pathname.endsWith('/result')
        ? routes['POST *result']
        : undefined);
    const result = handler ? handler(call) : { status: 404, body: {} };
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  return { fetchImpl, calls };
}

function clientFixture(
  nowMs: number,
  fetchImpl: typeof fetch,
): {
  dir: string;
  state: ControlCenterInstallationState;
  client: RuntimeBootstrapClient;
  cachePath: string;
} {
  const dir = tempDir('cc-embed-client-');
  const generated = generateInstallationKeyPair();
  const privateKey = loadPrivateKey(generated.privateKeyPem);
  if (!privateKey) {
    throw new Error('Clé de test invalide');
  }
  const expected: ControlCenterExpectedBinding = {
    installationId: INSTALLATION_ID,
    instanceId: INSTANCE_ID,
    customerId: CUSTOMER_ID,
    edition: 'pro',
    environment: 'production',
  };
  const state: ControlCenterInstallationState = {
    v: 1,
    baseUrl: TEST_BASE_URL,
    ...expected,
    publicKey: generated.publicKeySpkiBase64,
    appVersion: '1.0.15',
    fingerprint: generated.fingerprint,
    keyProtection: {
      v: 1,
      provider: 'WINDOWS_DPAPI',
      keyId: 'key-test',
      scope: 'CurrentUser',
      blob: 'absent.dpapi',
    },
    enrolledAt: iso(nowMs),
  };
  const cachePath = join(dir, 'runtime-cache.json');
  const client = new RuntimeBootstrapClient({
    baseUrl: TEST_BASE_URL,
    installationId: state.installationId,
    privateKey,
    cachePath,
    expected,
    fetchImpl,
    clock: () => nowMs,
  });
  return { dir, state, client, cachePath };
}

function buildBootstrapFixture(nowMs: number): {
  body: ControlCenterBootstrapBody;
  expected: ControlCenterExpectedBinding;
  trustedKeys: ControlCenterTrustedKey[];
  bundleKey: SigningKey;
} {
  const issuedAtMs = nowMs - 60_000;
  const bundleKey = signingKey('lic-bundle-0001');
  const licenseKey = signingKey('lic-license-0001');
  const entitlementKey = signingKey('lic-entitlement-0001');
  const expected: ControlCenterExpectedBinding = {
    installationId: INSTALLATION_ID,
    instanceId: INSTANCE_ID,
    customerId: CUSTOMER_ID,
    edition: 'pro',
    environment: 'production',
  };
  const assignmentId = '44444444-4444-4444-8444-444444444444';
  const licenseDocument = signedDocument(
    {
      licenseId: 'license-1',
      customerId: expected.customerId,
      edition: expected.edition,
      plan: 'pro',
      expiresAt: iso(nowMs + 30 * DAY_MS),
      graceDays: 0,
    },
    licenseKey,
  );
  const entitlementDocument = signedDocument(
    {
      assignmentId,
      customerId: expected.customerId,
      instanceId: expected.instanceId,
      effectiveFrom: iso(nowMs - HOUR_MS),
      expiresAt: iso(nowMs + 30 * DAY_MS),
      modules: ['core', 'portal'],
      limits: { users: 100 },
    },
    entitlementKey,
  );
  const bundlePayload: Record<string, unknown> = {
    bundleVersion: 1,
    issuer: 'authority-control-center',
    ...expected,
    licenseState: 'ACTIVE',
    entitlementState: 'ACTIVE',
    issuedAt: iso(issuedAtMs),
    refreshAfter: iso(issuedAtMs + 15 * 60_000),
    offlineCacheUntil: iso(issuedAtMs + DAY_MS),
    licenseDocumentHash: payloadHash(licenseDocument),
    entitlementDocumentHash: payloadHash(entitlementDocument),
  };
  const bundle = signedDocument(bundlePayload, bundleKey);
  const body: ControlCenterBootstrapBody = {
    installation: { id: expected.installationId },
    instance: {
      id: expected.instanceId,
      customerId: expected.customerId,
      edition: expected.edition,
      environment: expected.environment,
    },
    customer: { id: expected.customerId },
    license: { state: 'ACTIVE', document: licenseDocument },
    entitlement: {
      state: 'ACTIVE',
      assignmentId,
      document: entitlementDocument,
    },
    signing: {
      algorithm: 'ed25519',
      keyId: bundleKey.keyId,
      publicKey: bundleKey.publicKey,
    },
    bundle,
  };
  const trustedKeys: ControlCenterTrustedKey[] = [
    bundleKey,
    licenseKey,
    entitlementKey,
  ].map((key) => ({
    keyId: key.keyId,
    publicKey: key.publicKey,
    status: 'ACTIVE',
  }));
  return { body, expected, trustedKeys, bundleKey };
}

async function enrolledInstallation(): Promise<{
  stateDir: string;
  state: ControlCenterInstallationState;
  runner: CommandRunner;
}> {
  const stateDir = join(tempDir('cc-embed-enroll-'), 'state');
  const runner = fakeDpapiRunner();
  await enrollInstallation({
    baseUrl: TEST_BASE_URL,
    stateDir,
    token: 'CCENR-TEST-TOKEN',
    platform: 'win32',
    arch: 'x64',
    hostname: 'poste-test',
    appVersion: '1.0.15',
    runner,
    clock: () => NOW_MS,
    fetchImpl: jsonFetch(enrollResponse(), 201),
  });
  return { stateDir, state: loadInstallationState(stateDir), runner };
}

function clientFor(
  state: ControlCenterInstallationState,
  stateDir: string,
  runner: CommandRunner,
  fetchImpl: typeof fetch,
  clock: () => number = () => NOW_MS,
): RuntimeBootstrapClient {
  const pem = unprotectPrivateKey(state.keyProtection, { stateDir, runner });
  const privateKey = loadPrivateKey(pem);
  if (!privateKey) {
    throw new Error('Clé d’installation invalide');
  }
  return new RuntimeBootstrapClient({
    baseUrl: state.baseUrl,
    installationId: state.installationId,
    privateKey,
    cachePath: join(stateDir, 'runtime-cache.json'),
    expected: {
      installationId: state.installationId,
      instanceId: state.instanceId,
      customerId: state.customerId,
      edition: state.edition,
      environment: state.environment,
    },
    fetchImpl,
    clock,
  });
}

function commandEnvelope(
  key: SigningKey,
  state: ControlCenterInstallationState,
  nowMs: number,
  overrides: {
    commandId?: string;
    commandType?: string;
    idempotencyKey?: string;
    parameters?: Record<string, unknown>;
    expiresAt?: string;
    payload?: Record<string, unknown>;
  } = {},
): {
  commandId: string;
  commandType: string;
  document: ControlCenterDocument;
} {
  const commandId = overrides.commandId ?? randomUUID();
  const commandType = overrides.commandType ?? 'HEALTH_CHECK';
  const payload: Record<string, unknown> = {
    commandId,
    agentId: state.installationId,
    targetInstanceId: state.instanceId,
    commandType,
    schemaVersion: 1,
    idempotencyKey: overrides.idempotencyKey ?? `idem-${commandId}`,
    expiresAt: overrides.expiresAt ?? iso(nowMs + HOUR_MS),
    parameters: overrides.parameters ?? {},
    ...(overrides.payload ?? {}),
  };
  return {
    commandId,
    commandType,
    document: signedDocument(payload, key),
  };
}

describe('coffre OS/TPM du client embarqué', () => {
  it('scelle et restitue une clé via DPAPI sans matériel clair sur disque', () => {
    const stateDir = tempDir('cc-dpapi-');
    const runner = fakeDpapiRunner();
    const generated = generateInstallationKeyPair();
    const descriptor = protectPrivateKey(generated.privateKeyPem, {
      provider: 'WINDOWS_DPAPI',
      stateDir,
      runner,
      platform: 'win32',
    });
    expect(descriptor).toMatchObject({
      v: 1,
      provider: 'WINDOWS_DPAPI',
      scope: 'CurrentUser',
    });
    expect(descriptor.blob).toMatch(/^installation-key-.+\.dpapi$/);
    const blobPath = join(stateDir, descriptor.blob as string);
    expect(existsSync(blobPath)).toBe(true);
    const raw = readFileSync(blobPath).toString('latin1');
    expect(raw).not.toContain('BEGIN PRIVATE KEY');
    expect(unprotectPrivateKey(descriptor, { stateDir, runner })).toBe(
      generated.privateKeyPem,
    );
    destroyProtectedKey(descriptor, { stateDir, runner });
    expect(existsSync(blobPath)).toBe(false);
  });

  it('échoue explicitement sur blob absent ou altéré et descripteur invalide', () => {
    const stateDir = tempDir('cc-dpapi-bad-');
    const runner = fakeDpapiRunner();
    const generated = generateInstallationKeyPair();
    const descriptor = protectPrivateKey(generated.privateKeyPem, {
      provider: 'WINDOWS_DPAPI',
      stateDir,
      runner,
      platform: 'win32',
    });
    expect(
      keyStoreError(() =>
        unprotectPrivateKey(descriptor, {
          stateDir: tempDir('cc-vide-'),
          runner,
        }),
      ).code,
    ).toBe('KEY_BLOB_MISSING');
    writeFileSync(join(stateDir, descriptor.blob as string), 'altéré');
    expect(
      keyStoreError(() => unprotectPrivateKey(descriptor, { stateDir, runner }))
        .code,
    ).toBe('KEY_UNPROTECT_FAILED');
    expect(
      keyStoreError(() =>
        unprotectPrivateKey(
          { v: 2, provider: 'WINDOWS_DPAPI', keyId: 'x' },
          {
            stateDir,
            runner,
          },
        ),
      ).code,
    ).toBe('KEY_DESCRIPTOR_INVALID');
  });

  it('refuse sans repli clair les plateformes sans adaptateur natif', () => {
    const stateDir = tempDir('cc-unsupported-');
    const generated = generateInstallationKeyPair();
    const pem = generated.privateKeyPem;
    expect(
      keyStoreError(() =>
        protectPrivateKey(pem, {
          provider: 'MACOS_KEYCHAIN',
          stateDir,
          runner: fakeDpapiRunner(),
        }),
      ).code,
    ).toBe('KEYCHAIN_NATIVE_ADAPTER_REQUIRED');
    expect(
      keyStoreError(() =>
        protectPrivateKey(pem, {
          provider: 'TPM2',
          stateDir,
          runner: fakeDpapiRunner(),
        }),
      ).code,
    ).toBe('TPM_ADAPTER_REQUIRED');
    expect(
      keyStoreError(() =>
        protectPrivateKey(pem, {
          stateDir,
          platform: 'darwin',
          runner: fakeDpapiRunner(),
        }),
      ).code,
    ).toBe('KEY_PROTECTION_UNAVAILABLE');
    expect(
      keyStoreError(() =>
        protectPrivateKey(pem, {
          stateDir,
          platform: 'win32',
          runner: () => ({ status: 1, stdout: '' }),
        }),
      ).code,
    ).toBe('KEY_PROTECTION_UNAVAILABLE');
    expect(
      keyStoreError(() =>
        protectPrivateKey('pas-une-cle', {
          stateDir,
          provider: 'WINDOWS_DPAPI',
          runner: fakeDpapiRunner(),
        }),
      ).code,
    ).toBe('PRIVATE_KEY_INVALID');
    expect(
      protectPrivateKey(pem, {
        stateDir,
        platform: 'linux',
        runner: fakeSecretServiceRunner(),
      }),
    ).toMatchObject({
      provider: 'LINUX_SECRET_SERVICE',
      service: 'authority-legacy-runtime',
    });
  });

  it('scelle, relit et détruit une clé dans le Secret Service Linux', () => {
    const stateDir = tempDir('cc-linux-');
    const runner = fakeSecretServiceRunner();
    const generated = generateInstallationKeyPair();
    const descriptor = protectPrivateKey(generated.privateKeyPem, {
      provider: 'LINUX_SECRET_SERVICE',
      stateDir,
      runner,
    });
    expect(descriptor).toMatchObject({
      provider: 'LINUX_SECRET_SERVICE',
      service: 'authority-legacy-runtime',
    });
    expect(unprotectPrivateKey(descriptor, { stateDir, runner })).toBe(
      generated.privateKeyPem,
    );
    destroyProtectedKey(descriptor, { stateDir, runner });
    expect(
      keyStoreError(() => unprotectPrivateKey(descriptor, { stateDir, runner }))
        .code,
    ).toBe('KEY_UNPROTECT_FAILED');
  });
});

describe('enrôlement et état d’installation', () => {
  it('enrôle avec clé publique seule et n’écrit aucun secret dans l’état', async () => {
    const stateDir = join(tempDir('cc-enroll-ok-'), 'state');
    const calls: RouteCall[] = [];
    const fetchImpl = async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      const url = new URL(
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url,
      );
      const headers: Record<string, string> = {};
      if (init?.headers) {
        Object.assign(
          headers,
          init.headers as unknown as Record<string, string>,
        );
      }
      calls.push({
        method: (init?.method ?? 'GET').toUpperCase(),
        path: url.pathname,
        headers,
        body: typeof init?.body === 'string' ? init.body : '',
      });
      return new Response(JSON.stringify(enrollResponse()), { status: 201 });
    };
    const outcome = await enrollInstallation({
      baseUrl: `${TEST_BASE_URL}/`,
      stateDir,
      token: 'CCENR-TEST-TOKEN',
      appVersion: '1.0.15',
      hostname: 'poste-test',
      platform: 'win32',
      arch: 'x64',
      runner: fakeDpapiRunner(),
      fetchImpl,
      clock: () => NOW_MS,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].path).toBe(CONTROL_CENTER_PATHS.enroll);
    const request = JSON.parse(calls[0].body) as Record<string, unknown>;
    expect(request).toMatchObject({
      token: 'CCENR-TEST-TOKEN',
      appVersion: '1.0.15',
      platform: 'win32-x64',
      hostname: 'poste-test',
    });
    expect(String(request.machineFingerprint)).toMatch(/^cc-[0-9a-f]{64}$/);
    expect(String(request.publicKey)).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(request).not.toHaveProperty('privateKey');
    expect(outcome).toMatchObject({
      installationId: INSTALLATION_ID,
      instanceId: INSTANCE_ID,
      customerId: CUSTOMER_ID,
      edition: 'pro',
      environment: 'production',
      keyProtection: 'WINDOWS_DPAPI',
    });
    const rawState = readFileSync(join(stateDir, 'client-state.json'), 'utf8');
    expect(rawState).not.toContain('CCENR-TEST-TOKEN');
    expect(rawState).not.toMatch(/BEGIN PRIVATE KEY|privateKey/);
    const state = loadInstallationState(stateDir);
    expect(state.publicKey).toBe(request.publicKey);
    expect(state.keyProtection.provider).toBe('WINDOWS_DPAPI');
    const blobs = readdirSync(stateDir).filter((name) =>
      name.startsWith('installation-key-'),
    );
    expect(blobs).toHaveLength(1);
  });

  it('refuse jeton absent, état existant et URL non conforme', async () => {
    const stateDir = join(tempDir('cc-enroll-err-'), 'state');
    const base = {
      baseUrl: TEST_BASE_URL,
      stateDir,
      platform: 'win32' as const,
      runner: fakeDpapiRunner(),
      fetchImpl: jsonFetch(enrollResponse(), 201),
      env: {} as NodeJS.ProcessEnv,
    };
    expect((await enrollmentError(enrollInstallation(base))).code).toBe(
      'TOKEN_MISSING',
    );
    expect(
      (
        await enrollmentError(
          enrollInstallation({
            ...base,
            baseUrl: 'http://cc.example.test',
            token: 't',
          }),
        )
      ).code,
    ).toBe('URL_INVALID');
    await enrollInstallation({ ...base, token: 't' });
    expect(
      (await enrollmentError(enrollInstallation({ ...base, token: 't' }))).code,
    ).toBe('STATE_EXISTS');
    const reload = (dir: string): ControlCenterInstallationState =>
      loadInstallationState(dir);
    expect(thrownError(() => reload(join(stateDir, 'absent')))).toMatchObject({
      code: 'STATE_MISSING',
    });
    writeFileSync(join(stateDir, 'client-state.json'), '{"v":2}');
    expect(thrownError(() => reload(stateDir))).toMatchObject({
      code: 'STATE_INVALID',
    });
  });

  it('refuse fuite de clé privée, jeton rejeté et politique incompatible', async () => {
    const stateDir = join(tempDir('cc-enroll-leak-'), 'state');
    const base = {
      baseUrl: TEST_BASE_URL,
      stateDir,
      token: 'CCENR-TEST-TOKEN',
      platform: 'win32' as const,
      arch: 'x64',
      runner: fakeDpapiRunner(),
    };
    const leak = await enrollmentError(
      enrollInstallation({
        ...base,
        fetchImpl: jsonFetch(
          enrollResponse({ privateKey: 'BEGIN PRIVATE KEY' }),
          201,
        ),
      }),
    );
    expect(leak.code).toBe('PRIVATE_KEY_LEAK');
    expect(
      readdirSync(stateDir).filter((name) =>
        name.startsWith('installation-key-'),
      ),
    ).toEqual([]);
    const rejected = await enrollmentError(
      enrollInstallation({
        ...base,
        fetchImpl: jsonFetch({ code: 'CC.ENROLLMENT_TOKEN_INVALID' }, 403),
      }),
    );
    expect(rejected).toMatchObject({
      code: 'ENROLLMENT_REJECTED',
      status: 403,
    });
    expect(rejected.message).toContain('CC.ENROLLMENT_TOKEN_INVALID');
    expect(rejected.message).not.toContain('CCENR-TEST-TOKEN');
    const notAccepted = await enrollmentError(
      enrollInstallation({
        ...base,
        fetchImpl: jsonFetch(
          enrollResponse({
            clientPolicy: clientPolicy(['LINUX_SECRET_SERVICE']),
          }),
          201,
        ),
      }),
    );
    expect(notAccepted.code).toBe('KEY_PROTECTION_NOT_ACCEPTED');
    const invalidPolicy = await enrollmentError(
      enrollInstallation({
        ...base,
        fetchImpl: jsonFetch(
          enrollResponse({
            clientPolicy: { ...clientPolicy(), version: 2 },
          }),
          201,
        ),
      }),
    );
    expect(invalidPolicy.code).toBe('POLICY_INVALID');
    const network = await enrollmentError(
      enrollInstallation({
        ...base,
        fetchImpl: async () => {
          throw new TypeError('offline');
        },
      }),
    );
    expect(network.code).toBe('NETWORK_ERROR');
    const unavailable = await enrollmentError(
      enrollInstallation({
        ...base,
        stateDir: join(tempDir('cc-enroll-nokey-'), 'state'),
        runner: () => ({ status: 1, stdout: '' }),
      }),
    );
    expect(unavailable.code).toBe('KEY_PROTECTION_UNAVAILABLE');
  });
});

describe('politique d’ancres de confiance (statut)', () => {
  it('accepte ACTIVE et RETIRED, refuse REVOKED et statut absent', async () => {
    const fixture = buildBootstrapFixture(NOW_MS);
    expect(
      fixture.trustedKeys.map((key) =>
        isTrustAnchorKey({ ...key, status: 'RETIRED' }),
      ),
    ).toEqual([true, true, true]);
    expect(
      isTrustAnchorKey({ ...fixture.trustedKeys[0], status: 'REVOKED' }),
    ).toBe(false);
    expect(isTrustAnchorKey({ ...fixture.trustedKeys[0], status: null })).toBe(
      false,
    );

    const retiredKeys = fixture.trustedKeys.map((key) => ({
      ...key,
      status: 'RETIRED',
    }));
    const retiredRoutes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.bootstrap}`]: () => ({
        status: 200,
        body: fixture.body,
      }),
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: retiredKeys,
      }),
    });
    const retired = clientFixture(NOW_MS, retiredRoutes.fetchImpl);
    const refreshed = await retired.client.refresh();
    expect(refreshed.ok).toBe(true);
    expect(retired.client.evaluateOffline()).toMatchObject({
      ok: true,
      usable: true,
      licenseState: 'ACTIVE',
    });
    expect(readFileSync(retired.cachePath, 'utf8')).toContain('"RETIRED"');
  });

  it('refuse l’historique contenant une clé révoquée ou sans statut sans écraser le cache', async () => {
    const nowMs = Date.parse('2026-12-29T12:00:00.000Z');
    const fixture = buildBootstrapFixture(nowMs);
    let keys: ControlCenterTrustedKey[] = fixture.trustedKeys;
    const routes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.bootstrap}`]: () => ({
        status: 200,
        body: fixture.body,
      }),
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: keys,
      }),
    });
    const { client, cachePath } = clientFixture(nowMs, routes.fetchImpl);
    expect((await client.refresh()).ok).toBe(true);
    const before = readFileSync(cachePath, 'utf8');
    keys = fixture.trustedKeys.map((key, index) =>
      index === 0 ? { ...key, status: 'REVOKED' } : key,
    );
    const revoked = await client.refresh();
    expect(revoked).toMatchObject({
      ok: false,
      reason: 'KEY_HISTORY_INVALID',
      purged: false,
    });
    expect(readFileSync(cachePath, 'utf8')).toBe(before);
    keys = fixture.trustedKeys.map((key, index) =>
      index === 1 ? { ...key, status: null } : key,
    );
    expect(await client.refresh()).toMatchObject({
      ok: false,
      reason: 'KEY_HISTORY_INVALID',
    });
    expect(client.evaluateOffline()).toMatchObject({ ok: true, usable: true });
  });

  it('échoue en BUNDLE_KEY_UNKNOWN si l’ancre du bundle n’est pas ACTIVE/RETIRED', () => {
    const nowMs = Date.parse('2026-12-30T12:00:00.000Z');
    const fixture = buildBootstrapFixture(nowMs);
    const result = verifyBootstrap(fixture.body, {
      trustedKeys: fixture.trustedKeys.map((key) => ({
        ...key,
        status: 'REVOKED',
      })),
      expected: fixture.expected,
      now: BigInt(nowMs) * 1_000_000n,
    });
    expect(result).toMatchObject({
      ok: false,
      reason: 'BUNDLE_KEY_UNKNOWN',
    });
  });
});

describe('commandes, résultats et télémétrie', () => {
  it('vérifie une commande signée et rejette les altérations avec codes stables', async () => {
    const { state } = await enrolledInstallation();
    const key = signingKey('lic-command-0001');
    const trustedKeys: ControlCenterTrustedKey[] = [
      { keyId: key.keyId, publicKey: key.publicKey, status: 'ACTIVE' },
    ];
    const now = BigInt(NOW_MS) * 1_000_000n;
    const valid = commandEnvelope(key, state, NOW_MS, {
      parameters: { includeMetrics: true },
    });
    expect(
      verifyDeliveredCommand(valid, { trustedKeys, state, now }),
    ).toMatchObject({ ok: true });
    expect(
      verifyDeliveredCommand('pas-un-objet', { trustedKeys, state, now }),
    ).toEqual({ ok: false, code: 'COMMAND_FORMAT_INVALID' });
    expect(
      verifyDeliveredCommand(
        { ...valid, document: { ...valid.document, alg: 'rsa' } },
        { trustedKeys, state, now },
      ),
    ).toEqual({ ok: false, code: 'COMMAND_FORMAT_INVALID' });
    expect(
      verifyDeliveredCommand(
        {
          ...valid,
          document: {
            ...valid.document,
            payload: { ...valid.document.payload, commandType: 'REBOOT' },
          },
        },
        { trustedKeys, state, now },
      ),
    ).toEqual({ ok: false, code: 'COMMAND_SIGNATURE_INVALID' });
    expect(
      verifyDeliveredCommand(
        {
          ...valid,
          document: signedDocument(valid.document.payload, signingKey('autre')),
        },
        { trustedKeys, state, now },
      ),
    ).toEqual({ ok: false, code: 'COMMAND_KEY_UNKNOWN' });
    expect(
      verifyDeliveredCommand(
        {
          ...valid,
          document: signedDocument(
            { ...valid.document.payload, targetInstanceId: randomUUID() },
            key,
          ),
        },
        { trustedKeys, state, now },
      ),
    ).toEqual({ ok: false, code: 'COMMAND_BINDING_MISMATCH' });
    expect(
      verifyDeliveredCommand(
        {
          ...valid,
          document: signedDocument(
            { ...valid.document.payload, idempotencyKey: '  ' },
            key,
          ),
        },
        { trustedKeys, state, now },
      ),
    ).toEqual({ ok: false, code: 'COMMAND_BINDING_MISMATCH' });
    const reboot = commandEnvelope(key, state, NOW_MS, {
      commandType: 'REBOOT',
    });
    expect(verifyDeliveredCommand(reboot, { trustedKeys, state, now })).toEqual(
      { ok: false, code: 'COMMAND_UNKNOWN_TYPE' },
    );
    const expired = commandEnvelope(key, state, NOW_MS, {
      expiresAt: iso(NOW_MS - 1000),
    });
    expect(
      verifyDeliveredCommand(expired, { trustedKeys, state, now }),
    ).toEqual({ ok: false, code: 'COMMAND_EXPIRED' });
  });

  it('exécute HEALTH_CHECK, rapporte le résultat signé et déduplique via le registre', async () => {
    const { stateDir, state, runner } = await enrolledInstallation();
    const key = signingKey('lic-command-0001');
    const trustedKeys: ControlCenterTrustedKey[] = [
      { keyId: key.keyId, publicKey: key.publicKey, status: 'ACTIVE' },
    ];
    const command = commandEnvelope(key, state, NOW_MS);
    const routes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: trustedKeys,
      }),
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 200,
        body: { commands: [command] },
      }),
      'POST *result': () => ({ status: 200, body: { replayed: false } }),
    });
    const client = clientFor(state, stateDir, runner, routes.fetchImpl);
    const first = await processCommands(client, state, stateDir, {
      clock: () => NOW_MS,
    });
    expect(first).toMatchObject({
      ok: true,
      installationId: INSTALLATION_ID,
      pulled: 1,
      reported: 1,
      skipped: [],
    });
    expect(first.results?.[0]).toMatchObject({
      commandId: command.commandId,
      commandType: 'HEALTH_CHECK',
      status: 'SUCCEEDED',
      reported: true,
      replayed: false,
      code: null,
    });
    const resultCalls = routes.calls.filter((call) =>
      call.path.endsWith('/result'),
    );
    expect(resultCalls).toHaveLength(1);
    expect(resultCalls[0].path).toBe(
      `${CONTROL_CENTER_PATHS.commands}/${command.commandId}/result`,
    );
    expect(resultCalls[0].headers['X-Installation-Id']).toBe(INSTALLATION_ID);
    expect(resultCalls[0].headers['X-Request-Signature']).toBeTruthy();
    const resultBody = JSON.parse(resultCalls[0].body) as {
      status: string;
      data: Record<string, unknown>;
    };
    expect(resultBody.status).toBe('SUCCEEDED');
    expect(resultBody.data).toMatchObject({
      cache_present: false,
      usable: false,
      key_protection: 'WINDOWS_DPAPI',
    });
    const ledgerRaw = readFileSync(
      join(stateDir, 'commands-ledger.json'),
      'utf8',
    );
    expect(ledgerRaw).not.toMatch(/PRIVATE KEY|CCENR-TEST-TOKEN/);
    const ledger = JSON.parse(ledgerRaw) as {
      entries: Record<string, { outcome: string; reportedAt: string | null }>;
    };
    expect(ledger.entries[command.commandId]).toMatchObject({
      outcome: 'REPORTED',
    });
    expect(ledger.entries[command.commandId].reportedAt).toBeTruthy();
    const second = await processCommands(client, state, stateDir, {
      clock: () => NOW_MS,
    });
    expect(second).toMatchObject({ ok: true, pulled: 1, reported: 0 });
    expect(second.skipped).toEqual([
      { commandId: command.commandId, code: 'COMMAND_ALREADY_REPORTED' },
    ]);
    expect(
      routes.calls.filter((call) => call.path.endsWith('/result')),
    ).toHaveLength(1);
  });

  it('ignore les commandes forgées, expirées ou en conflit d’idempotence sans POST', async () => {
    const { stateDir, state, runner } = await enrolledInstallation();
    const key = signingKey('lic-command-0001');
    const revoked = signingKey('lic-command-revoked');
    const trustedKeys: ControlCenterTrustedKey[] = [
      { keyId: key.keyId, publicKey: key.publicKey, status: 'ACTIVE' },
      { keyId: revoked.keyId, publicKey: revoked.publicKey, status: 'REVOKED' },
    ];
    const forged = commandEnvelope(key, state, NOW_MS);
    forged.document = {
      ...forged.document,
      payload: {
        ...forged.document.payload,
        parameters: { injected: true },
      },
    };
    const expired = commandEnvelope(key, state, NOW_MS, {
      expiresAt: iso(NOW_MS - 5000),
    });
    const fromRevoked = commandEnvelope(revoked, state, NOW_MS);
    const routes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: trustedKeys,
      }),
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 200,
        body: { commands: [forged, expired, fromRevoked] },
      }),
      'POST *result': () => ({ status: 200, body: { replayed: false } }),
    });
    const client = clientFor(state, stateDir, runner, routes.fetchImpl);
    const result = await processCommands(client, state, stateDir, {
      clock: () => NOW_MS,
    });
    expect(result).toMatchObject({ ok: true, pulled: 3, reported: 0 });
    expect(result.skipped).toEqual([
      { commandId: forged.commandId, code: 'COMMAND_SIGNATURE_INVALID' },
      { commandId: expired.commandId, code: 'COMMAND_EXPIRED' },
      { commandId: fromRevoked.commandId, code: 'COMMAND_KEY_UNKNOWN' },
    ]);
    expect(
      routes.calls.filter((call) => call.path.endsWith('/result')),
    ).toHaveLength(0);
  });

  it('signale un conflit d’idempotence et conserve les résultats 409 définitifs', async () => {
    const { stateDir, state, runner } = await enrolledInstallation();
    const key = signingKey('lic-command-0001');
    const trustedKeys: ControlCenterTrustedKey[] = [
      { keyId: key.keyId, publicKey: key.publicKey, status: 'ACTIVE' },
    ];
    const commandId = randomUUID();
    const firstCommand = commandEnvelope(key, state, NOW_MS, {
      commandId,
      idempotencyKey: 'idem-1',
    });
    const conflicting = commandEnvelope(key, state, NOW_MS, {
      commandId,
      idempotencyKey: 'idem-2',
    });
    const resultRoutes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: trustedKeys,
      }),
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 200,
        body: { commands: [firstCommand] },
      }),
      'POST *result': () => ({
        status: 409,
        body: { code: 'CC.COMMAND_EXPIRED' },
      }),
    });
    const client = clientFor(state, stateDir, runner, resultRoutes.fetchImpl);
    const rejected = await processCommands(client, state, stateDir, {
      clock: () => NOW_MS,
    });
    expect(rejected.results?.[0]).toMatchObject({
      commandId,
      reported: false,
      code: 'CC.COMMAND_EXPIRED',
    });
    const ledger = JSON.parse(
      readFileSync(join(stateDir, 'commands-ledger.json'), 'utf8'),
    ) as {
      entries: Record<string, { outcome: string; reportedAt: string | null }>;
    };
    expect(ledger.entries[commandId].outcome).toBe('CC.COMMAND_EXPIRED');
    expect(ledger.entries[commandId].reportedAt).toBeTruthy();
    const conflictRoutes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: trustedKeys,
      }),
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 200,
        body: { commands: [conflicting] },
      }),
      'POST *result': () => ({ status: 200, body: { replayed: false } }),
    });
    const conflictClient = clientFor(
      state,
      stateDir,
      runner,
      conflictRoutes.fetchImpl,
    );
    const conflict = await processCommands(conflictClient, state, stateDir, {
      clock: () => NOW_MS,
    });
    expect(conflict).toMatchObject({ ok: true, reported: 0 });
    expect(conflict.skipped).toEqual([
      { commandId, code: 'COMMAND_IDEMPOTENCY_MISMATCH' },
    ]);
    expect(
      conflictRoutes.calls.filter((call) => call.path.endsWith('/result')),
    ).toHaveLength(0);
  });

  it('purge le cache uniquement sur code de révocation et expose LEDGER_INVALID', async () => {
    const { stateDir, state, runner } = await enrolledInstallation();
    const cachePath = join(stateDir, 'runtime-cache.json');
    writeFileSync(cachePath, '{}');
    const revokedRoutes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 403,
        body: { code: 'CC.INSTALLATION_REVOKED' },
      }),
    });
    const revokedClient = clientFor(
      state,
      stateDir,
      runner,
      revokedRoutes.fetchImpl,
    );
    const revoked = await processCommands(revokedClient, state, stateDir, {
      clock: () => NOW_MS,
    });
    expect(revoked).toMatchObject({
      ok: false,
      reason: 'CC.INSTALLATION_REVOKED',
      status: 403,
      purged: true,
    });
    expect(existsSync(cachePath)).toBe(false);
    writeFileSync(cachePath, '{}');
    const forbiddenRoutes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 403,
        body: { code: 'CC.SIGNATURE_INVALID' },
      }),
    });
    const forbidden = await processCommands(
      clientFor(state, stateDir, runner, forbiddenRoutes.fetchImpl),
      state,
      stateDir,
      { clock: () => NOW_MS },
    );
    expect(forbidden).toMatchObject({
      ok: false,
      reason: 'CC.SIGNATURE_INVALID',
      purged: false,
    });
    expect(existsSync(cachePath)).toBe(true);
    writeFileSync(join(stateDir, 'commands-ledger.json'), '{"v":9}');
    const routes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: [],
      }),
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 200,
        body: { commands: [] },
      }),
    });
    const invalid = await processCommands(
      clientFor(state, stateDir, runner, routes.fetchImpl),
      state,
      stateDir,
      { clock: () => NOW_MS },
    );
    expect(invalid).toMatchObject({ ok: false, reason: 'LEDGER_INVALID' });
  });

  it('exécute SYNC_NOW et COLLECT_TELEMETRY sans exposer de secrets', async () => {
    const { stateDir, state, runner } = await enrolledInstallation();
    const fixture = buildBootstrapFixture(NOW_MS);
    const key = signingKey('lic-command-0001');
    const trustedKeys: ControlCenterTrustedKey[] = [
      ...fixture.trustedKeys,
      { keyId: key.keyId, publicKey: key.publicKey, status: 'ACTIVE' },
    ];
    const syncCommand = commandEnvelope(key, state, NOW_MS, {
      commandType: 'SYNC_NOW',
      parameters: { scope: 'ENTITLEMENTS' },
    });
    const routes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.bootstrap}`]: () => ({
        status: 200,
        body: fixture.body,
      }),
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: trustedKeys,
      }),
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 200,
        body: { commands: [syncCommand] },
      }),
      'POST *result': () => ({ status: 200, body: { replayed: true } }),
    });
    const client = clientFor(state, stateDir, runner, routes.fetchImpl);
    const sync = await processCommands(client, state, stateDir, {
      clock: () => NOW_MS,
    });
    expect(sync).toMatchObject({ ok: true, reported: 1 });
    expect(sync.results?.[0]).toMatchObject({
      commandType: 'SYNC_NOW',
      status: 'SUCCEEDED',
      replayed: true,
    });
    const resultBody = JSON.parse(
      routes.calls.find((call) => call.path.endsWith('/result'))?.body ?? '{}',
    ) as { data: Record<string, unknown> };
    expect(resultBody.data).toMatchObject({
      scope: 'ENTITLEMENTS',
      license: 'ACTIVE',
      entitlement: 'ACTIVE',
      usable: true,
    });

    const invalidScope = await executeCommand(
      {
        commandType: 'SYNC_NOW',
        parameters: { scope: 'EVERYTHING' },
      },
      { client, state, clock: () => NOW_MS },
    );
    expect(invalidScope).toMatchObject({ status: 'FAILED' });
    expect(invalidScope.summary).toContain('Unsupported sync scope');

    const telemetry = commandEnvelope(key, state, NOW_MS, {
      commandType: 'COLLECT_TELEMETRY',
      parameters: { includeMetrics: true },
    });
    const telemetryCalls: RouteCall[] = [];
    const telemetryRoutes = routedFetch({
      [`GET ${CONTROL_CENTER_PATHS.telemetry}`]: () => ({
        status: 200,
        body: {},
      }),
      [`POST ${CONTROL_CENTER_PATHS.telemetry}`]: (call) => {
        telemetryCalls.push(call);
        return { status: 200, body: {} };
      },
      [`GET ${CONTROL_CENTER_PATHS.keysHistory}`]: () => ({
        status: 200,
        body: trustedKeys,
      }),
      [`GET ${CONTROL_CENTER_PATHS.commands}`]: () => ({
        status: 200,
        body: { commands: [telemetry] },
      }),
      'POST *result': () => ({ status: 200, body: { replayed: false } }),
    });
    const telemetryClient = clientFor(
      state,
      stateDir,
      runner,
      telemetryRoutes.fetchImpl,
    );
    const collected = await processCommands(telemetryClient, state, stateDir, {
      clock: () => NOW_MS,
    });
    expect(collected).toMatchObject({ ok: true, reported: 1 });
    expect(telemetryCalls).toHaveLength(1);
    const payload = JSON.parse(telemetryCalls[0].body) as Record<
      string,
      unknown
    >;
    expect(Object.keys(payload).sort()).toEqual([
      'appVersion',
      'collectedAt',
      'components',
      'health',
      'metrics',
    ]);
    expect(payload).toMatchObject({
      appVersion: '1.0.15',
      health: 'OK',
      collectedAt: iso(NOW_MS),
      components: [{ name: 'runtime', status: 'UP' }],
      metrics: { cache_present: 1, rights_usable: 1 },
    });
    const rawTelemetry = telemetryCalls[0].body;
    expect(rawTelemetry).not.toContain(INSTALLATION_ID);
    expect(rawTelemetry).not.toContain(CUSTOMER_ID);
    expect(rawTelemetry).not.toContain('poste-test');
    expect(rawTelemetry).not.toMatch(/PRIVATE KEY|CCENR-TEST-TOKEN/);
  });

  it('envoie la télémétrie signée et gère refus et indisponibilité', async () => {
    const { stateDir, state, runner } = await enrolledInstallation();
    const okRoutes = routedFetch({
      [`POST ${CONTROL_CENTER_PATHS.telemetry}`]: () => ({
        status: 200,
        body: {},
      }),
    });
    const ok = await sendTelemetry(
      clientFor(state, stateDir, runner, okRoutes.fetchImpl),
      state,
      { clock: () => NOW_MS },
    );
    expect(ok).toMatchObject({
      ok: true,
      installationId: INSTALLATION_ID,
      health: 'DEGRADED',
      usable: false,
      cachePresent: false,
      collectedAt: iso(NOW_MS),
    });
    const postCall = okRoutes.calls[0];
    expect(postCall.method).toBe('POST');
    expect(postCall.headers['X-Installation-Id']).toBe(INSTALLATION_ID);
    expect(postCall.headers['X-Request-Signature']).toBeTruthy();
    const cachePath = join(stateDir, 'runtime-cache.json');
    writeFileSync(cachePath, '{}');
    const revokedRoutes = routedFetch({
      [`POST ${CONTROL_CENTER_PATHS.telemetry}`]: () => ({
        status: 403,
        body: { code: 'CC.CUSTOMER_INACTIVE' },
      }),
    });
    const revoked = await sendTelemetry(
      clientFor(state, stateDir, runner, revokedRoutes.fetchImpl),
      state,
      { clock: () => NOW_MS },
    );
    expect(revoked).toMatchObject({
      ok: false,
      reason: 'CC.CUSTOMER_INACTIVE',
      status: 403,
      purged: true,
    });
    expect(existsSync(cachePath)).toBe(false);
    const offline = await sendTelemetry(
      clientFor(state, stateDir, runner, async () => {
        throw new TypeError('offline');
      }),
      state,
      { clock: () => NOW_MS },
    );
    expect(offline).toEqual({ ok: false, reason: 'NETWORK_ERROR' });
  });
});

describe('service NestJS en mode état chiffré', () => {
  it('charge l’état, la clé protégée et les intervalles dédiés', async () => {
    const { stateDir, state, runner } = await enrolledInstallation();
    const configured = loadControlCenterRuntime(
      {
        AUTHORITY_CC_STATE_DIR: stateDir,
        AUTHORITY_CC_COMMANDS_INTERVAL_MS: '15000',
        AUTHORITY_CC_TELEMETRY_INTERVAL_MS: '120000',
        AUTHORITY_CC_ENFORCE: '1',
      },
      { runner, platform: 'win32' },
    );
    expect(configured).toMatchObject({
      status: 'configured',
      enforce: true,
      stateDir,
    });
    expect(configured.config).toMatchObject({
      baseUrl: TEST_BASE_URL,
      installationId: state.installationId,
      cachePath: join(stateDir, 'runtime-cache.json'),
    });
    expect(configured.installation?.instanceId).toBe(state.instanceId);
    expect(configured.privateKey).not.toBeNull();
    const missing = loadControlCenterRuntime(
      { AUTHORITY_CC_STATE_DIR: join(stateDir, 'absent') },
      { runner, platform: 'win32' },
    );
    expect(missing).toMatchObject({
      status: 'invalid',
      reason: 'STATE_MISSING',
    });
    const noRunner = loadControlCenterRuntime(
      { AUTHORITY_CC_STATE_DIR: stateDir },
      { runner: () => ({ status: 1, stdout: '' }), platform: 'win32' },
    );
    expect(noRunner).toMatchObject({
      status: 'invalid',
      reason: 'KEY_UNPROTECT_FAILED',
    });
    expect(loadControlCenterRuntime({})).toMatchObject({
      status: 'not_configured',
    });
    rmSync(join(stateDir, state.keyProtection.blob as string), {
      force: true,
    });
    const blobMissing = loadControlCenterRuntime(
      { AUTHORITY_CC_STATE_DIR: stateDir },
      { runner, platform: 'win32' },
    );
    expect(blobMissing).toMatchObject({
      status: 'invalid',
      reason: 'KEY_BLOB_MISSING',
    });
  });

  it('exige l’état d’installation pour commandes et télémétrie', async () => {
    const originalEnv = process.env;
    process.env = {};
    try {
      const service = new ControlCenterService();
      expect(await service.processCommands()).toEqual({
        ok: false,
        reason: 'STATE_REQUIRED',
      });
      expect(await service.sendTelemetry()).toEqual({
        ok: false,
        reason: 'STATE_REQUIRED',
      });
      service.onModuleDestroy();
    } finally {
      process.env = originalEnv;
    }
  });

  it('protège les endpoints commands et telemetry par license.manage', async () => {
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ControlCenterController.prototype.commands,
      ),
    ).toBe(PERMISSION_KEYS.licenseManage);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ControlCenterController.prototype.telemetry,
      ),
    ).toBe(PERMISSION_KEYS.licenseManage);
    const controller = new ControlCenterController({
      processCommands: async () => ({ ok: true, reported: 0 }),
      sendTelemetry: async () => ({ ok: true }),
    } as unknown as ControlCenterService);
    await expect(controller.commands()).resolves.toEqual({
      ok: true,
      reported: 0,
    });
    await expect(controller.telemetry()).resolves.toEqual({ ok: true });
  });
});
