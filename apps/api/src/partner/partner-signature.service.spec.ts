import {
  generateKeyPairSync,
  sign as cryptoSign,
  type KeyObject,
} from 'node:crypto';
import {
  buildPartnerCanonicalString,
  partnerBodyHash,
  PartnerSignatureService,
} from './partner-signature.service';

const ENV_KEYS = [
  'AUTHORITY_PARTNER_PUBLIC_KEY',
  'AUTHORITY_PARTNER_PUBLIC_KEYS',
  'AUTHORITY_PARTNER_KEY_ID',
  'AUTHORITY_PARTNER_PUBLIC_KEY_FILE',
] as const;

const KEY_ID = 'control-center-test';
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);

describe('PartnerSignatureService', () => {
  let privateKey: KeyObject;
  let publicPem: string;
  const originalEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeAll(() => {
    const pair = generateKeyPairSync('ed25519');
    privateKey = pair.privateKey;
    publicPem = pair.publicKey
      .export({ type: 'spki', format: 'pem' })
      .toString();
    for (const key of ENV_KEYS) {
      const value = process.env[key];
      if (value !== undefined) originalEnv[key] = value;
    }
  });

  afterAll(() => {
    for (const key of ENV_KEYS) {
      const value = originalEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    process.env.AUTHORITY_PARTNER_PUBLIC_KEY = publicPem;
    process.env.AUTHORITY_PARTNER_KEY_ID = KEY_ID;
  });

  function buildInput(
    overrides: {
      keyId?: string;
      method?: string;
      pathWithQuery?: string;
      timestamp?: string;
      nonce?: string;
      body?: Buffer;
      now?: number;
    } = {},
  ) {
    const method = overrides.method ?? 'GET';
    const pathWithQuery =
      overrides.pathWithQuery ?? '/api/partner/v1/companies?limit=10';
    const timestamp = overrides.timestamp ?? String(Math.floor(NOW / 1000));
    const nonce = overrides.nonce ?? 'nonce-0123456789abcdef';
    const body = overrides.body ?? Buffer.alloc(0);
    const canonical = buildPartnerCanonicalString({
      method,
      pathWithQuery,
      timestamp,
      nonce,
      bodyHashHex: partnerBodyHash(body),
    });
    const signature = cryptoSign(
      null,
      Buffer.from(canonical, 'utf8'),
      privateKey,
    ).toString('base64url');
    return {
      keyId: overrides.keyId ?? KEY_ID,
      method,
      pathWithQuery,
      timestamp,
      nonce,
      body,
      signature,
      now: overrides.now ?? NOW,
    };
  }

  it('accepts a valid Ed25519 signature', () => {
    const service = new PartnerSignatureService();
    expect(service.verify(buildInput())).toEqual({ ok: true, keyId: KEY_ID });
  });

  it('covers the raw body hash in the signature', () => {
    const service = new PartnerSignatureService();
    const input = buildInput({ body: Buffer.from('{"a":1}') });
    expect(service.verify(input)).toEqual({ ok: true, keyId: KEY_ID });

    const tampered = { ...input, body: Buffer.from('{"a":2}') };
    expect(service.verify(tampered)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  it('rejects a tampered path or query string', () => {
    const service = new PartnerSignatureService();
    const input = { ...buildInput(), pathWithQuery: '/api/partner/v1/audit' };
    expect(service.verify(input)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  it('rejects an expired timestamp outside the 5 minute window', () => {
    const service = new PartnerSignatureService();
    const stale = buildInput({
      timestamp: String(Math.floor((NOW - 301_000) / 1000)),
    });
    expect(service.verify(stale)).toEqual({
      ok: false,
      reason: 'timestamp_out_of_window',
    });
  });

  it('accepts an epoch-millisecond timestamp', () => {
    const service = new PartnerSignatureService();
    const ms = buildInput({ timestamp: String(NOW) });
    expect(service.verify(ms)).toEqual({ ok: true, keyId: KEY_ID });
  });

  it('rejects a replayed nonce', () => {
    const service = new PartnerSignatureService();
    const input = buildInput();
    expect(service.verify(input)).toEqual({ ok: true, keyId: KEY_ID });
    expect(service.verify(input)).toEqual({
      ok: false,
      reason: 'replayed_nonce',
    });
  });

  it('rejects an unknown key id without leaking details', () => {
    const service = new PartnerSignatureService();
    expect(service.verify(buildInput({ keyId: 'other-key' }))).toEqual({
      ok: false,
      reason: 'unknown_key',
    });
  });

  it('fails closed when no public key is configured', () => {
    delete process.env.AUTHORITY_PARTNER_PUBLIC_KEY;
    const service = new PartnerSignatureService();
    expect(service.verify(buildInput())).toEqual({
      ok: false,
      reason: 'unknown_key',
    });
  });

  it('supports a multi-key JSON map', () => {
    delete process.env.AUTHORITY_PARTNER_PUBLIC_KEY;
    process.env.AUTHORITY_PARTNER_PUBLIC_KEYS = JSON.stringify({
      'cc-map': publicPem,
    });
    const service = new PartnerSignatureService();
    expect(service.verify(buildInput({ keyId: 'cc-map' }))).toEqual({
      ok: true,
      keyId: 'cc-map',
    });
  });

  it('rejects malformed nonce, timestamp and signature encodings', () => {
    const service = new PartnerSignatureService();
    expect(service.verify(buildInput({ nonce: 'short' }))).toEqual({
      ok: false,
      reason: 'invalid_nonce',
    });
    expect(service.verify(buildInput({ timestamp: 'tomorrow' }))).toEqual({
      ok: false,
      reason: 'invalid_timestamp',
    });
    const badSig = { ...buildInput(), signature: '***not-base64***' };
    expect(service.verify(badSig)).toEqual({
      ok: false,
      reason: 'invalid_signature_encoding',
    });
  });
});
