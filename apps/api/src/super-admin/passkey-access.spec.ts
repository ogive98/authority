import { HttpException } from '@nestjs/common';
import type { Request } from 'express';
import {
  assertTailnetOrLoopback,
  generateEnrollmentCode,
  hashEnrollmentCode,
  webauthnContext,
} from './passkey-access';

function req(
  remoteAddress: string,
  headers: Record<string, string | string[]> = {},
): Request {
  return {
    socket: { remoteAddress },
    headers,
    header(name: string) {
      const value = headers[name.toLowerCase()];
      return Array.isArray(value) ? value[0] : value;
    },
  } as unknown as Request;
}

describe('passkey-access', () => {
  describe('assertTailnetOrLoopback', () => {
    it('accepte la boucle locale', () => {
      expect(() => assertTailnetOrLoopback(req('127.0.0.1'))).not.toThrow();
      expect(() => assertTailnetOrLoopback(req('::1'))).not.toThrow();
      expect(() =>
        assertTailnetOrLoopback(req('::ffff:127.0.0.1')),
      ).not.toThrow();
    });

    it('accepte les adresses Tailscale', () => {
      expect(() => assertTailnetOrLoopback(req('100.64.0.7'))).not.toThrow();
      expect(() =>
        assertTailnetOrLoopback(req('fd7a:115c:a1e0::42')),
      ).not.toThrow();
    });

    it('refuse une adresse publique', () => {
      try {
        assertTailnetOrLoopback(req('203.0.113.5'));
        throw new Error('attendu refusé');
      } catch (error) {
        expect(error).toBeInstanceOf(HttpException);
        expect((error as HttpException).getStatus()).toBe(403);
      }
    });

    it('refuse un relais hors tailnet', () => {
      expect(() =>
        assertTailnetOrLoopback(
          req('127.0.0.1', { 'x-forwarded-for': '203.0.113.9' }),
        ),
      ).toThrow(HttpException);
    });

    it('accepte un relais tailnet', () => {
      expect(() =>
        assertTailnetOrLoopback(
          req('127.0.0.1', { 'x-forwarded-for': '100.101.102.103, 127.0.0.1' }),
        ),
      ).not.toThrow();
    });
  });

  describe('webauthnContext', () => {
    const previous = process.env.AUTHORITY_WEBAUTHN_RP_ID;

    afterEach(() => {
      if (previous === undefined) {
        delete process.env.AUTHORITY_WEBAUTHN_RP_ID;
      } else {
        process.env.AUTHORITY_WEBAUTHN_RP_ID = previous;
      }
    });

    it('déduit le rpID du domaine tailnet HTTPS', () => {
      delete process.env.AUTHORITY_WEBAUTHN_RP_ID;
      expect(
        webauthnContext(
          req('100.64.0.7', { origin: 'https://poste.tailnet-abc.ts.net' }),
        ),
      ).toEqual({
        rpID: 'poste.tailnet-abc.ts.net',
        origin: 'https://poste.tailnet-abc.ts.net',
      });
    });

    it('accepte le http localhost de développement', () => {
      delete process.env.AUTHORITY_WEBAUTHN_RP_ID;
      expect(
        webauthnContext(req('127.0.0.1', { origin: 'http://localhost:3000' })),
      ).toEqual({ rpID: 'localhost', origin: 'http://localhost:3000' });
    });

    it('refuse le http non local', () => {
      expect(() =>
        webauthnContext(
          req('100.64.0.7', { origin: 'http://poste.tailnet-abc.ts.net' }),
        ),
      ).toThrow(HttpException);
    });

    it('refuse une adresse IP', () => {
      expect(() =>
        webauthnContext(req('100.64.0.7', { origin: 'https://100.64.0.7' })),
      ).toThrow(HttpException);
    });

    it('refuse un domaine hors du rpID configuré', () => {
      process.env.AUTHORITY_WEBAUTHN_RP_ID = 'poste.tailnet-abc.ts.net';
      expect(() =>
        webauthnContext(
          req('100.64.0.7', { origin: 'https://evil.example.com' }),
        ),
      ).toThrow(HttpException);
    });

    it('accepte un sous-domaine du rpID configuré', () => {
      process.env.AUTHORITY_WEBAUTHN_RP_ID = 'tailnet-abc.ts.net';
      expect(
        webauthnContext(
          req('100.64.0.7', { origin: 'https://poste.tailnet-abc.ts.net' }),
        ).rpID,
      ).toBe('tailnet-abc.ts.net');
    });
  });

  describe('code d’enrôlement', () => {
    it('génère 10 caractères non ambigus', () => {
      const code = generateEnrollmentCode();
      expect(code).toHaveLength(10);
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    });

    it('normalise la casse avant hachage', () => {
      expect(hashEnrollmentCode(' abcdefghij ')).toBe(
        hashEnrollmentCode('ABCDEFGHIJ'),
      );
    });
  });
});
