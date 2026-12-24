import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { PARTNER_HEADERS, PARTNER_HTTP_CODE } from './partner.constants';
import {
  PartnerSignatureGuard,
  type PartnerRequest,
} from './partner-signature.guard';
import {
  buildPartnerCanonicalString,
  partnerBodyHash,
  PartnerSignatureService,
} from './partner-signature.service';

const KEY_ID = 'control-center-guard';
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);

function contextFor(req: PartnerRequest): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('PartnerSignatureGuard', () => {
  let privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  let publicPem: string;
  let guard: PartnerSignatureGuard;
  let previousKey: string | undefined;
  let previousKeyId: string | undefined;

  beforeAll(() => {
    const pair = generateKeyPairSync('ed25519');
    privateKey = pair.privateKey;
    publicPem = pair.publicKey
      .export({ type: 'spki', format: 'pem' })
      .toString();
    previousKey = process.env.AUTHORITY_PARTNER_PUBLIC_KEY;
    previousKeyId = process.env.AUTHORITY_PARTNER_KEY_ID;
    process.env.AUTHORITY_PARTNER_PUBLIC_KEY = publicPem;
    process.env.AUTHORITY_PARTNER_KEY_ID = KEY_ID;
    guard = new PartnerSignatureGuard(new PartnerSignatureService());
  });

  afterAll(() => {
    if (previousKey === undefined)
      delete process.env.AUTHORITY_PARTNER_PUBLIC_KEY;
    else process.env.AUTHORITY_PARTNER_PUBLIC_KEY = previousKey;
    if (previousKeyId === undefined)
      delete process.env.AUTHORITY_PARTNER_KEY_ID;
    else process.env.AUTHORITY_PARTNER_KEY_ID = previousKeyId;
  });

  function signedRequest(nonce: string): PartnerRequest {
    const method = 'GET';
    const pathWithQuery = '/api/partner/v1/license?companyId=abc';
    const timestamp = String(Math.floor(NOW / 1000));
    const body = Buffer.alloc(0);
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
    const headers: Record<string, string> = {
      [PARTNER_HEADERS.keyId]: KEY_ID,
      [PARTNER_HEADERS.timestamp]: timestamp,
      [PARTNER_HEADERS.nonce]: nonce,
      [PARTNER_HEADERS.signature]: signature,
    };
    return {
      method,
      originalUrl: pathWithQuery,
      headers,
      rawBody: body,
    } as unknown as PartnerRequest;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('accepts a correctly signed request and exposes the key id', () => {
    const req = signedRequest('guard-nonce-0123456789');
    expect(guard.canActivate(contextFor(req))).toBe(true);
    expect(req.partnerKeyId).toBe(KEY_ID);
  });

  it('rejects a request without signature headers', () => {
    const req = {
      method: 'GET',
      originalUrl: '/api/partner/v1/health',
      headers: {},
    } as unknown as PartnerRequest;
    expect(() => guard.canActivate(contextFor(req))).toThrow(
      UnauthorizedException,
    );
    try {
      guard.canActivate(contextFor(req));
    } catch (error) {
      const response = (error as UnauthorizedException).getResponse();
      expect(response).toMatchObject({
        code: PARTNER_HTTP_CODE.unauthenticated,
      });
    }
  });

  it('rejects a request whose signature does not match the URL', () => {
    const req = signedRequest('guard-nonce-abcdef0123456789');
    req.originalUrl = '/api/partner/v1/companies';
    expect(() => guard.canActivate(contextFor(req))).toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a replayed request with the same nonce', () => {
    const req = signedRequest('guard-nonce-replay-0123456789');
    expect(guard.canActivate(contextFor(req))).toBe(true);
    expect(() => guard.canActivate(contextFor(req))).toThrow(
      UnauthorizedException,
    );
  });
});
