import {
  createPublicKey,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  canonicalJson,
  fingerprint,
  generateInstallationKeyPair,
  instantNanos,
  loadPrivateKey,
  payloadHash,
  publicKeyFromSpkiBase64,
  publicKeySpkiBase64,
  sha256Hex,
  signInstallationRequest,
  verifyEnvelope,
} from './control-center-crypto';
import {
  evaluateCache,
  needsRefresh,
  readCache,
  RuntimeBootstrapClient,
  verifyBootstrap,
  writeCacheAtomic,
} from './control-center-client';
import {
  CONTROL_CENTER_PATHS,
  type ControlCenterBootstrapBody,
  type ControlCenterCache,
  type ControlCenterDocument,
  type ControlCenterExpectedBinding,
  type ControlCenterTrustedKey,
} from './control-center.constants';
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

function buildFixture(
  options: {
    nowMs: number;
    issuedAtMs?: number;
    offlineCacheUntilMs?: number;
    refreshAfterMs?: number;
    licenseExpiresAtMs?: number;
    graceDays?: number;
    entitlementFromMs?: number;
    entitlementExpiresAtMs?: number;
    licenseState?: string;
    entitlementState?: string;
  } = { nowMs: Date.now() },
): {
  body: ControlCenterBootstrapBody;
  expected: ControlCenterExpectedBinding;
  trustedKeys: ControlCenterTrustedKey[];
  bundleKey: SigningKey;
  licenseKey: SigningKey;
  entitlementKey: SigningKey;
} {
  const nowMs = options.nowMs;
  const issuedAtMs = options.issuedAtMs ?? nowMs - 60_000;
  const offlineCacheUntilMs =
    options.offlineCacheUntilMs ?? issuedAtMs + DAY_MS;
  const refreshAfterMs = options.refreshAfterMs ?? issuedAtMs + 15 * 60_000;
  const bundleKey = signingKey('lic-bundle-0001');
  const licenseKey = signingKey('lic-license-0001');
  const entitlementKey = signingKey('lic-entitlement-0001');
  const expected: ControlCenterExpectedBinding = {
    installationId: '11111111-1111-4111-8111-111111111111',
    instanceId: '22222222-2222-4222-8222-222222222222',
    customerId: '33333333-3333-4333-8333-333333333333',
    edition: 'pro',
    environment: 'production',
  };
  const assignmentId = '44444444-4444-4444-8444-444444444444';
  const licenseState = options.licenseState ?? 'ACTIVE';
  const entitlementState = options.entitlementState ?? 'ACTIVE';
  const licenseDocument = ['ACTIVE', 'GRACE', 'EXPIRED'].includes(licenseState)
    ? signedDocument(
        {
          licenseId: 'license-1',
          customerId: expected.customerId,
          edition: expected.edition,
          plan: 'pro',
          expiresAt: iso(options.licenseExpiresAtMs ?? nowMs + 30 * DAY_MS),
          graceDays: options.graceDays ?? 0,
        },
        licenseKey,
      )
    : null;
  const entitlementDocument =
    entitlementState === 'ACTIVE'
      ? signedDocument(
          {
            assignmentId,
            customerId: expected.customerId,
            instanceId: expected.instanceId,
            effectiveFrom: iso(options.entitlementFromMs ?? nowMs - HOUR_MS),
            expiresAt: iso(
              options.entitlementExpiresAtMs ?? nowMs + 30 * DAY_MS,
            ),
            modules: ['core', 'portal'],
            limits: { users: 100 },
          },
          entitlementKey,
        )
      : null;
  const bundlePayload: Record<string, unknown> = {
    bundleVersion: 1,
    issuer: 'authority-control-center',
    ...expected,
    licenseState,
    entitlementState,
    issuedAt: iso(issuedAtMs),
    refreshAfter: iso(refreshAfterMs),
    offlineCacheUntil: iso(offlineCacheUntilMs),
  };
  if (licenseDocument) {
    bundlePayload.licenseDocumentHash = payloadHash(licenseDocument);
  }
  if (entitlementDocument) {
    bundlePayload.entitlementDocumentHash = payloadHash(entitlementDocument);
  }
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
    license: { state: licenseState, document: licenseDocument },
    entitlement: {
      state: entitlementState,
      assignmentId: entitlementDocument ? assignmentId : null,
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
  return { body, expected, trustedKeys, bundleKey, licenseKey, entitlementKey };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe('control-center-crypto', () => {
  it('produit un JSON canonique trié et un hash SHA-256 stable', () => {
    expect(
      canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: true } }),
    ).toBe('{"a":{"c":true,"d":[2,{"y":2,"z":1}]},"b":1}');
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('signe et vérifie une enveloppe Ed25519, refuse toute altération', () => {
    const key = signingKey('lic-test');
    const document = signedDocument({ a: 1, b: 'x' }, key);
    expect(verifyEnvelope(document, key.publicKey)).toBe(true);
    expect(
      verifyEnvelope({ ...document, payload: { a: 1, b: 'y' } }, key.publicKey),
    ).toBe(false);
    expect(
      verifyEnvelope(
        { ...document, signature: 'A'.repeat(document.signature.length) },
        key.publicKey,
      ),
    ).toBe(false);
    expect(verifyEnvelope(document, 'not-a-key')).toBe(false);
  });

  it('génère et recharge une clé d’installation PEM ou PKCS#8 base64', () => {
    const generated = generateInstallationKeyPair();
    expect(generated.fingerprint).toBe(
      fingerprint(generated.publicKeySpkiBase64),
    );
    expect(generated.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    const pem = loadPrivateKey(generated.privateKeyPem);
    expect(pem).not.toBeNull();
    expect(publicKeySpkiBase64(pem as KeyObject)).toBe(
      generated.publicKeySpkiBase64,
    );
    const pair = generateKeyPairSync('ed25519');
    const pkcs8 = pair.privateKey
      .export({ type: 'pkcs8', format: 'der' })
      .toString('base64');
    expect(loadPrivateKey(pkcs8)).not.toBeNull();
    expect(loadPrivateKey('')).toBeNull();
    expect(loadPrivateKey('not-a-key')).toBeNull();
  });

  it('signe une requête GET vérifiable avec la clé publique de l’installation', () => {
    const pair = generateKeyPairSync('ed25519');
    const publicKey = createPublicKey(pair.privateKey);
    const timestamp = 1_700_000_000_000;
    const signature = signInstallationRequest(
      pair.privateKey,
      'GET',
      CONTROL_CENTER_PATHS.bootstrap,
      timestamp,
      '',
    );
    const message = `GET\n${CONTROL_CENTER_PATHS.bootstrap}\n${timestamp}\n${sha256Hex('')}`;
    expect(
      cryptoVerify(
        null,
        Buffer.from(message, 'utf8'),
        publicKey,
        Buffer.from(signature, 'base64'),
      ),
    ).toBe(true);
    expect(
      publicKeyFromSpkiBase64(
        publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
      ),
    ).not.toBeNull();
  });

  it('convertit les instants ISO-8601 en nanosecondes', () => {
    expect(instantNanos('2026-01-01T00:00:00.000Z')).toBe(
      1_767_225_600_000_000_000n,
    );
    expect(instantNanos('2026-01-01T00:00:00.000000001Z')).toBe(
      1_767_225_600_000_000_001n,
    );
    expect(instantNanos('invalid')).toBeNull();
  });
});

describe('verifyBootstrap', () => {
  const nowMs = Date.parse('2026-12-25T12:00:00.000Z');
  const now = instantNanos(iso(nowMs)) as bigint;

  it('accepte un bundle lié, documents signés ACTIVE et calcule les fenêtres', () => {
    const fixture = buildFixture({ nowMs });
    const verified = verifyBootstrap(fixture.body, {
      trustedKeys: fixture.trustedKeys,
      expected: fixture.expected,
      now,
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) {
      return;
    }
    expect(verified.license.state).toBe('ACTIVE');
    expect(verified.entitlement.state).toBe('ACTIVE');
    expect(verified.payload.issuer).toBe('authority-control-center');
    const issued = instantNanos(verified.payload.issuedAt) as bigint;
    expect(instantNanos(verified.payload.refreshAfter)! - issued).toBe(
      900n * 1_000_000_000n,
    );
    expect(instantNanos(verified.payload.offlineCacheUntil)! - issued).toBe(
      BigInt(DAY_MS) * 1_000_000n,
    );
    expect(needsRefresh(verified.payload, issued)).toBe(false);
    expect(
      needsRefresh(
        verified.payload,
        (instantNanos(verified.payload.refreshAfter) as bigint) + 1n,
      ),
    ).toBe(true);
  });

  it('accepte une sortie NONE sans document ni hash', () => {
    const fixture = buildFixture({
      nowMs,
      licenseState: 'NONE',
      entitlementState: 'NONE',
    });
    const verified = verifyBootstrap(fixture.body, {
      trustedKeys: fixture.trustedKeys,
      expected: fixture.expected,
      now,
    });
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.license.payload).toBeNull();
      expect(verified.entitlement.payload).toBeNull();
    }
  });

  it('rejette les altérations, clés inconnues et incohérences', () => {
    const fixture = buildFixture({ nowMs });
    const verifyWith = (
      body: ControlCenterBootstrapBody,
      overrides: Record<string, unknown> = {},
    ) =>
      verifyBootstrap(body, {
        trustedKeys: fixture.trustedKeys,
        expected: fixture.expected,
        now,
        ...overrides,
      });
    const mutate = (
      change: (body: ControlCenterBootstrapBody) => void,
    ): ControlCenterBootstrapBody => {
      const copy = clone(fixture.body);
      change(copy);
      return copy;
    };

    expect(verifyWith(mutate(() => undefined))).toMatchObject({ ok: true });

    expect(
      verifyWith(
        mutate((body) => {
          body.bundle!.payload.edition = 'enterprise';
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_SIGNATURE_INVALID' });

    expect(
      verifyWith(
        mutate((body) => {
          body.bundle!.signature = 'A'.repeat(body.bundle!.signature.length);
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_SIGNATURE_INVALID' });

    expect(
      verifyWith(
        mutate((body) => {
          body.bundle!.keyId = 'lic-inconnue';
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_KEY_UNKNOWN' });

    expect(
      verifyWith(
        mutate((body) => {
          body.signing = {
            ...body.signing,
            publicKey: signingKey('autre').publicKey,
          };
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_SIGNING_KEY_MISMATCH' });

    expect(
      verifyWith(fixture.body, {
        expected: { ...fixture.expected, edition: 'standard' },
      }),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_BINDING_MISMATCH' });

    expect(
      verifyWith(fixture.body, {
        expected: {
          ...fixture.expected,
          installationId: '99999999-9999-4999-8999-999999999999',
        },
      }),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_BINDING_MISMATCH' });

    expect(
      verifyWith(fixture.body, {
        expected: {
          ...fixture.expected,
          customerId: '88888888-8888-4888-8888-888888888888',
        },
      }),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_BINDING_MISMATCH' });

    expect(
      verifyWith(
        mutate((body) => {
          body.installation = { id: '99999999-9999-4999-8999-999999999999' };
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_BINDING_MISMATCH' });

    const offlineUntil = instantNanos(
      fixture.body.bundle!.payload.offlineCacheUntil,
    ) as bigint;
    expect(verifyWith(fixture.body, { now: offlineUntil + 1n })).toMatchObject({
      ok: false,
      reason: 'BUNDLE_STALE',
    });

    expect(
      verifyWith(fixture.body, {
        lastIssuedAt: instantNanos(fixture.body.bundle!.payload.issuedAt),
      }),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_REPLAYED' });
  });

  it('vérifie les documents licence et entitlement liés au bundle', () => {
    const fixture = buildFixture({ nowMs });
    const verifyWith = (body: ControlCenterBootstrapBody) =>
      verifyBootstrap(body, {
        trustedKeys: fixture.trustedKeys,
        expected: fixture.expected,
        now,
      });
    const mutate = (
      change: (body: ControlCenterBootstrapBody) => void,
    ): ControlCenterBootstrapBody => {
      const copy = clone(fixture.body);
      change(copy);
      return copy;
    };

    expect(
      verifyWith(
        mutate((body) => {
          body.license!.document = clone(body.entitlement!.document);
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'LICENSE_HASH_MISMATCH' });

    expect(
      verifyWith(
        mutate((body) => {
          body.license!.document!.payload.plan = 'enterprise';
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'LICENSE_SIGNATURE_INVALID' });

    expect(
      verifyWith(
        mutate((body) => {
          body.entitlement!.document!.payload.modules = ['core', 'admin'];
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'ENTITLEMENT_SIGNATURE_INVALID' });

    expect(
      verifyWith(
        mutate((body) => {
          body.license!.document!.keyId = 'lic-inconnue';
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'LICENSE_KEY_UNKNOWN' });

    expect(
      verifyWith(
        mutate((body) => {
          body.license!.state = 'NONE';
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'BUNDLE_DOCUMENT_INCONSISTENT' });
  });
});

describe('evaluateCache', () => {
  const nowMs = Date.parse('2026-12-25T12:00:00.000Z');
  const now = instantNanos(iso(nowMs)) as bigint;

  function cacheFrom(
    fixture: ReturnType<typeof buildFixture>,
  ): ControlCenterCache {
    return {
      cacheVersion: 1,
      acceptedAt: iso(nowMs),
      expected: fixture.expected,
      trustedKeys: fixture.trustedKeys,
      lastIssuedAt: String(fixture.body.bundle!.payload.issuedAt),
      response: fixture.body,
    };
  }

  it('retourne NO_CACHE sans cache valide et faille fermée', () => {
    const fixture = buildFixture({ nowMs });
    expect(
      evaluateCache(null, { expected: fixture.expected, now }),
    ).toMatchObject({ ok: false, reason: 'NO_CACHE' });
    expect(
      evaluateCache(
        { ...cacheFrom(fixture), cacheVersion: 2 },
        { expected: fixture.expected, now },
      ),
    ).toMatchObject({ ok: false, reason: 'NO_CACHE' });
  });

  it('évalue les droits hors ligne ACTIVE et GRACE', () => {
    const active = buildFixture({ nowMs });
    const evaluated = evaluateCache(cacheFrom(active), {
      expected: active.expected,
      now,
    });
    expect(evaluated).toMatchObject({
      ok: true,
      usable: true,
      licenseState: 'ACTIVE',
      modules: ['core', 'portal'],
    });
    if (evaluated.ok) {
      expect(evaluated.limits.users).toBe(100);
    }

    const grace = buildFixture({
      nowMs,
      licenseExpiresAtMs: nowMs - HOUR_MS,
      graceDays: 1,
    });
    expect(
      evaluateCache(cacheFrom(grace), { expected: grace.expected, now }),
    ).toMatchObject({ ok: true, usable: true, licenseState: 'GRACE' });
  });

  it('échoue fermé au-delà des fenêtres de licence, grâce, entitlement et cache', () => {
    const expired = buildFixture({
      nowMs,
      licenseExpiresAtMs: nowMs - 2 * DAY_MS,
      graceDays: 1,
    });
    expect(
      evaluateCache(cacheFrom(expired), { expected: expired.expected, now }),
    ).toMatchObject({ ok: false, usable: false, reason: 'LICENSE_EXPIRED' });

    const expiredEntitlement = buildFixture({
      nowMs,
      entitlementExpiresAtMs: nowMs - HOUR_MS,
    });
    expect(
      evaluateCache(cacheFrom(expiredEntitlement), {
        expected: expiredEntitlement.expected,
        now,
      }),
    ).toMatchObject({
      ok: false,
      usable: false,
      reason: 'ENTITLEMENT_EXPIRED',
    });

    const notEffective = buildFixture({
      nowMs,
      entitlementFromMs: nowMs + HOUR_MS,
    });
    expect(
      evaluateCache(cacheFrom(notEffective), {
        expected: notEffective.expected,
        now,
      }),
    ).toMatchObject({
      ok: false,
      usable: false,
      reason: 'ENTITLEMENT_NOT_EFFECTIVE',
    });

    const none = buildFixture({
      nowMs,
      licenseState: 'NONE',
      entitlementState: 'NONE',
    });
    expect(
      evaluateCache(cacheFrom(none), { expected: none.expected, now }),
    ).toMatchObject({ ok: false, usable: false, reason: 'LICENSE_REQUIRED' });

    const revoked = buildFixture({ nowMs, licenseState: 'REVOKED' });
    expect(
      evaluateCache(cacheFrom(revoked), { expected: revoked.expected, now }),
    ).toMatchObject({ ok: false, usable: false, reason: 'LICENSE_REVOKED' });

    const inactiveEntitlement = buildFixture({
      nowMs,
      entitlementState: 'NONE',
    });
    expect(
      evaluateCache(cacheFrom(inactiveEntitlement), {
        expected: inactiveEntitlement.expected,
        now,
      }),
    ).toMatchObject({
      ok: false,
      usable: false,
      reason: 'ENTITLEMENT_INACTIVE',
    });

    const active = buildFixture({ nowMs });
    const offlineUntil = instantNanos(
      active.body.bundle!.payload.offlineCacheUntil,
    ) as bigint;
    expect(
      evaluateCache(cacheFrom(active), {
        expected: active.expected,
        now: offlineUntil + 1n,
      }),
    ).toMatchObject({ ok: false, usable: false, reason: 'CACHE_EXPIRED' });
  });
});

function requestUrl(input: string | URL | Request): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.toString() : input.url;
}

function headerRecord(init?: RequestInit): Record<string, string> {
  const headers = new Headers(init?.headers);
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

describe('RuntimeBootstrapClient', () => {
  let workDir: string;

  beforeEach(() => {
    workDir = mkdtempSync(join(tmpdir(), 'cc-legacy-runtime-'));
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  function fakeFetch(options: {
    fixture: ReturnType<typeof buildFixture>;
    installationPublicKey: string;
    onRequest?: (url: string, init: RequestInit) => void;
  }): typeof fetch {
    const { fixture } = options;
    return async (input: string | URL | Request, init?: RequestInit) => {
      const url = requestUrl(input);
      const headers = headerRecord(init);
      options.onRequest?.(url, init ?? {});
      if (url.endsWith(CONTROL_CENTER_PATHS.keysHistory)) {
        return new Response(JSON.stringify(fixture.trustedKeys), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith(CONTROL_CENTER_PATHS.bootstrap)) {
        const publicKey = publicKeyFromSpkiBase64(
          options.installationPublicKey,
        );
        const timestamp = headers['x-request-timestamp'] ?? '';
        const message = `GET\n${CONTROL_CENTER_PATHS.bootstrap}\n${timestamp}\n${sha256Hex('')}`;
        const signatureOk =
          publicKey !== null &&
          cryptoVerify(
            null,
            Buffer.from(message, 'utf8'),
            publicKey,
            Buffer.from(headers['x-request-signature'] ?? '', 'base64'),
          );
        if (
          headers['x-installation-id'] !== fixture.expected.installationId ||
          !signatureOk
        ) {
          return new Response(
            JSON.stringify({ code: 'CC.SIGNATURE_INVALID' }),
            { status: 403 },
          );
        }
        return new Response(JSON.stringify(fixture.body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    };
  }

  it('rafraîchit via requête signée, écrit un cache atomique sans clé privée et évalue hors ligne', async () => {
    const nowMs = Date.parse('2026-12-25T12:00:00.000Z');
    const fixture = buildFixture({ nowMs });
    const installation = generateInstallationKeyPair();
    const privateKey = loadPrivateKey(installation.privateKeyPem) as KeyObject;
    const cachePath = join(workDir, 'nested', 'bootstrap.json');
    let seenHeaders: Record<string, string> = {};
    const client = new RuntimeBootstrapClient({
      baseUrl: 'https://cc.example.test/',
      installationId: fixture.expected.installationId,
      privateKey,
      cachePath,
      expected: fixture.expected,
      clock: () => nowMs,
      fetchImpl: fakeFetch({
        fixture,
        installationPublicKey: installation.publicKeySpkiBase64,
        onRequest: (url, requestInit) => {
          if (url.endsWith(CONTROL_CENTER_PATHS.bootstrap)) {
            seenHeaders = headerRecord(requestInit);
          }
        },
      }),
    });
    const result = await client.refresh();
    expect(result.ok).toBe(true);
    expect(seenHeaders['x-installation-id']).toBe(
      fixture.expected.installationId,
    );
    expect(seenHeaders['x-request-timestamp']).toBe(String(nowMs));
    expect(seenHeaders['x-request-signature']).toBeTruthy();
    expect(client.cacheExists()).toBe(true);
    const cache = readCache(cachePath);
    expect(cache?.cacheVersion).toBe(1);
    expect(cache?.lastIssuedAt).toBe(fixture.body.bundle!.payload.issuedAt);
    expect(cache?.trustedKeys.length).toBe(3);
    const raw = readFileSync(cachePath, 'utf8');
    expect(raw).not.toMatch(/privateKey|private_key|BEGIN PRIVATE KEY/i);
    const leftovers = readdirSync(join(workDir, 'nested')).filter((name) =>
      name.endsWith('.tmp'),
    );
    expect(leftovers).toEqual([]);
    expect(client.evaluateOffline()).toMatchObject({
      ok: true,
      usable: true,
      licenseState: 'ACTIVE',
    });
  });

  it('rejette un rejeu de issuedAt déjà accepté', async () => {
    const nowMs = Date.parse('2026-12-25T12:00:00.000Z');
    const fixture = buildFixture({ nowMs });
    const installation = generateInstallationKeyPair();
    const privateKey = loadPrivateKey(installation.privateKeyPem) as KeyObject;
    const cachePath = join(workDir, 'bootstrap.json');
    const client = new RuntimeBootstrapClient({
      baseUrl: 'https://cc.example.test',
      installationId: fixture.expected.installationId,
      privateKey,
      cachePath,
      expected: fixture.expected,
      clock: () => nowMs,
      fetchImpl: fakeFetch({
        fixture,
        installationPublicKey: installation.publicKeySpkiBase64,
      }),
    });
    expect((await client.refresh()).ok).toBe(true);
    const replay = await client.refresh();
    expect(replay).toMatchObject({
      ok: false,
      reason: 'BUNDLE_REPLAYED',
      purged: false,
    });
  });

  it('purge le cache uniquement sur les codes de révocation', async () => {
    const nowMs = Date.parse('2026-12-25T12:00:00.000Z');
    const fixture = buildFixture({ nowMs });
    const installation = generateInstallationKeyPair();
    const privateKey = loadPrivateKey(installation.privateKeyPem) as KeyObject;
    const cachePath = join(workDir, 'bootstrap.json');
    const seed: ControlCenterCache = {
      cacheVersion: 1,
      acceptedAt: iso(nowMs),
      expected: fixture.expected,
      trustedKeys: fixture.trustedKeys,
      lastIssuedAt: String(fixture.body.bundle!.payload.issuedAt),
      response: fixture.body,
    };
    writeCacheAtomic(cachePath, seed);
    const respond =
      (status: number, body: unknown): typeof fetch =>
      async () =>
        new Response(JSON.stringify(body), { status });

    const forbidden = new RuntimeBootstrapClient({
      baseUrl: 'https://cc.example.test',
      installationId: fixture.expected.installationId,
      privateKey,
      cachePath,
      expected: fixture.expected,
      clock: () => nowMs,
      fetchImpl: respond(403, { code: 'CC.SIGNATURE_INVALID' }),
    });
    const forbiddenResult = await forbidden.refresh();
    expect(forbiddenResult).toMatchObject({
      ok: false,
      reason: 'CC.SIGNATURE_INVALID',
      status: 403,
      purged: false,
    });
    expect(forbidden.cacheExists()).toBe(true);

    const revoked = new RuntimeBootstrapClient({
      baseUrl: 'https://cc.example.test',
      installationId: fixture.expected.installationId,
      privateKey,
      cachePath,
      expected: fixture.expected,
      clock: () => nowMs,
      fetchImpl: respond(403, { code: 'CC.INSTALLATION_REVOKED' }),
    });
    const revokedResult = await revoked.refresh();
    expect(revokedResult).toMatchObject({
      ok: false,
      reason: 'CC.INSTALLATION_REVOKED',
      status: 403,
      purged: true,
    });
    expect(revoked.cacheExists()).toBe(false);
    expect(revoked.evaluateOffline()).toMatchObject({
      ok: false,
      usable: false,
      reason: 'NO_CACHE',
    });
  });

  it('conserve le cache sur erreur réseau, HTTP non 200 ou historique absent', async () => {
    const nowMs = Date.parse('2026-12-25T12:00:00.000Z');
    const fixture = buildFixture({ nowMs });
    const installation = generateInstallationKeyPair();
    const privateKey = loadPrivateKey(installation.privateKeyPem) as KeyObject;
    const cachePath = join(workDir, 'bootstrap.json');
    writeCacheAtomic(cachePath, {
      cacheVersion: 1,
      acceptedAt: iso(nowMs),
      expected: fixture.expected,
      trustedKeys: fixture.trustedKeys,
      lastIssuedAt: String(fixture.body.bundle!.payload.issuedAt),
      response: fixture.body,
    });

    const offline = new RuntimeBootstrapClient({
      baseUrl: 'https://cc.example.test',
      installationId: fixture.expected.installationId,
      privateKey,
      cachePath,
      expected: fixture.expected,
      clock: () => nowMs,
      fetchImpl: async () => {
        throw new Error('offline simulation');
      },
    });
    expect(await offline.refresh()).toMatchObject({
      ok: false,
      reason: 'NETWORK_ERROR',
      purged: false,
    });
    expect(offline.cacheExists()).toBe(true);
    expect(offline.evaluateOffline()).toMatchObject({ usable: true });

    const serverError = new RuntimeBootstrapClient({
      baseUrl: 'https://cc.example.test',
      installationId: fixture.expected.installationId,
      privateKey,
      cachePath,
      expected: fixture.expected,
      clock: () => nowMs,
      fetchImpl: async () => new Response('{}', { status: 503 }),
    });
    expect(await serverError.refresh()).toMatchObject({
      ok: false,
      reason: 'HTTP_503',
      status: 503,
      purged: false,
    });

    const noHistory = new RuntimeBootstrapClient({
      baseUrl: 'https://cc.example.test',
      installationId: fixture.expected.installationId,
      privateKey,
      cachePath,
      expected: fixture.expected,
      clock: () => nowMs,
      fetchImpl: async (input: string | URL | Request) => {
        if (requestUrl(input).endsWith(CONTROL_CENTER_PATHS.keysHistory)) {
          return new Response('{}', { status: 500 });
        }
        return new Response(JSON.stringify(fixture.body), { status: 200 });
      },
    });
    expect(await noHistory.refresh()).toMatchObject({
      ok: false,
      reason: 'KEY_HISTORY_UNAVAILABLE',
      purged: false,
    });
  });
});

describe('ControlCenterService configuration', () => {
  const originalEnv = process.env;
  const validKey = generateInstallationKeyPair();
  const baseEnv: NodeJS.ProcessEnv = {
    AUTHORITY_CONTROL_CENTER_URL: 'https://cc.example.test',
    AUTHORITY_CC_INSTALLATION_ID: '11111111-1111-4111-8111-111111111111',
    AUTHORITY_CC_PRIVATE_KEY: validKey.privateKeyPem,
    AUTHORITY_CC_INSTANCE_ID: '22222222-2222-4222-8222-222222222222',
    AUTHORITY_CC_CUSTOMER_ID: '33333333-3333-4333-8333-333333333333',
    AUTHORITY_CC_EDITION: 'pro',
    AUTHORITY_CC_ENVIRONMENT: 'production',
  };

  beforeEach(() => {
    process.env = { ...originalEnv, ...baseEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('classe correctement les configurations absente, invalide et valide', () => {
    expect(loadControlCenterRuntime({})).toMatchObject({
      status: 'not_configured',
      reason: null,
    });
    expect(
      loadControlCenterRuntime({
        ...baseEnv,
        AUTHORITY_CONTROL_CENTER_URL: 'http://cc.example.test',
      }),
    ).toMatchObject({ status: 'invalid', reason: 'URL_INVALID' });
    expect(
      loadControlCenterRuntime({
        ...baseEnv,
        AUTHORITY_CONTROL_CENTER_URL: 'http://127.0.0.1:8090',
      }),
    ).toMatchObject({ status: 'configured' });
    expect(
      loadControlCenterRuntime({
        ...baseEnv,
        AUTHORITY_CC_INSTALLATION_ID: '',
      }),
    ).toMatchObject({ status: 'invalid', reason: 'INSTALLATION_ID_MISSING' });
    expect(
      loadControlCenterRuntime({
        ...baseEnv,
        AUTHORITY_CC_INSTANCE_ID: '',
      }),
    ).toMatchObject({ status: 'invalid', reason: 'BINDING_MISSING' });
    expect(
      loadControlCenterRuntime({
        ...baseEnv,
        AUTHORITY_CC_PRIVATE_KEY: 'not-a-key',
      }),
    ).toMatchObject({ status: 'invalid', reason: 'PRIVATE_KEY_INVALID' });
    expect(
      loadControlCenterRuntime({
        ...baseEnv,
        AUTHORITY_CC_PRIVATE_KEY: '',
        AUTHORITY_CC_PRIVATE_KEY_FILE: join(tmpdir(), 'absent-key-file.pem'),
      }),
    ).toMatchObject({ status: 'invalid', reason: 'PRIVATE_KEY_UNREADABLE' });
    const configured = loadControlCenterRuntime({
      ...baseEnv,
      AUTHORITY_CC_CACHE_FILE: join(tmpdir(), 'cache.json'),
      AUTHORITY_CC_ENFORCE: '1',
    });
    expect(configured).toMatchObject({
      status: 'configured',
      enforce: true,
      refreshIntervalMs: 300_000,
    });
    expect(configured.config?.cachePath).toBe(join(tmpdir(), 'cache.json'));
  });

  it('expose un état non configuré sans fuite de clé privée', () => {
    for (const key of Object.keys(baseEnv)) {
      delete process.env[key];
    }
    const service = new ControlCenterService();
    const status = service.getStatus();
    expect(status).toMatchObject({
      configured: false,
      configReason: null,
      enforce: false,
      bootstrap: { ok: false, usable: false, reason: 'NOT_CONFIGURED' },
    });
    expect(JSON.stringify(status)).not.toContain('PRIVATE KEY');
    service.onModuleDestroy();
  });

  it('expose l’empreinte SPKI et l’état hors ligne en configuration valide', () => {
    process.env.AUTHORITY_CC_CACHE_FILE = join(
      mkdtempSync(join(tmpdir(), 'cc-service-')),
      'bootstrap.json',
    );
    const service = new ControlCenterService();
    const status = service.getStatus();
    expect(status.configured).toBe(true);
    expect(status.keyFingerprint).toBe(validKey.fingerprint);
    expect(status.baseUrl).toBe('https://cc.example.test');
    expect(status.bootstrap).toMatchObject({
      ok: false,
      usable: false,
      reason: 'NO_CACHE',
    });
    service.onModuleDestroy();
    rmSync(join(process.env.AUTHORITY_CC_CACHE_FILE, '..'), {
      recursive: true,
      force: true,
    });
  });

  it('protège le rafraîchissement manuel par license.manage', () => {
    const metadata = Reflect.getMetadata(
      PERMISSION_METADATA_KEY,
      ControlCenterController.prototype.refresh,
    );
    expect(metadata).toBe(PERMISSION_KEYS.licenseManage);
    const controller = new ControlCenterController({
      getStatus: () => ({ configured: false }),
      refresh: async () => ({ ok: false }),
    } as unknown as ControlCenterService);
    expect(controller.status()).toEqual({ configured: false });
  });
});
