import { HttpException, HttpStatus } from '@nestjs/common';
import { isIP } from 'node:net';
import { createHash, randomInt } from 'node:crypto';
import type { Request } from 'express';
import { SUPER_ADMIN_ERROR_CODES } from './super-admin.constants';

const ENROLLMENT_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizeAddress(raw: string): string {
  const value = (raw || '').trim().toLowerCase();
  if (value.startsWith('::ffff:')) return value.slice(7);
  if (value.startsWith('[') && value.includes(']')) {
    return value.slice(1, value.indexOf(']'));
  }
  return value;
}

function isLoopback(address: string): boolean {
  const value = normalizeAddress(address);
  return value === '::1' || value === '127.0.0.1' || value.startsWith('127.');
}

function isTailnet(address: string): boolean {
  const value = normalizeAddress(address);
  if (value.startsWith('fd7a:115c:a1e0:')) return true;
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return false;
  const [first, second] = value.split('.').map((part) => Number(part));
  return first === 100 && second >= 64 && second <= 127;
}

/**
 * Refuse toute requête qui ne vient ni de la boucle locale ni du tailnet.
 * Le web et l'API restent liés à 127.0.0.1 ; Tailscale Serve est le seul
 * chemin distant. Les en-têtes de proxy sont vérifiés en défense en
 * profondeur : une exposition publique accidentelle est rejetée.
 */
export function assertTailnetOrLoopback(req: Request): void {
  const remote = normalizeAddress(req.socket?.remoteAddress ?? '');
  if (!isLoopback(remote) && !isTailnet(remote)) {
    throw new HttpException(
      {
        code: SUPER_ADMIN_ERROR_CODES.FORBIDDEN,
        message: 'Accès réservé au tailnet ou à cette machine.',
      },
      HttpStatus.FORBIDDEN,
    );
  }

  const forwarded = req.headers['x-forwarded-for'];
  const chain = Array.isArray(forwarded)
    ? forwarded.join(',')
    : (forwarded ?? '');
  for (const hop of chain.split(',')) {
    const raw = hop.trim();
    if (!raw) continue;
    const withoutPort = raw
      .replace(/^\[([^\]]+)\](?::\d+)?$/, '$1')
      .replace(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/, '$1');
    if (!isLoopback(withoutPort) && !isTailnet(withoutPort)) {
      throw new HttpException(
        {
          code: SUPER_ADMIN_ERROR_CODES.FORBIDDEN,
          message: 'Accès distant hors tailnet refusé.',
        },
        HttpStatus.FORBIDDEN,
      );
    }
  }
}

export type WebAuthnContext = {
  rpID: string;
  origin: string;
};

function originOf(req: Request): string {
  return req.header('origin') ?? req.header('referer') ?? '';
}

/**
 * Calcule le rpID/origine WebAuthn à partir de la requête.
 * WebAuthn exige HTTPS (ou http://localhost) et un nom de domaine :
 * les adresses IP sont refusées par les navigateurs.
 */
export function webauthnContext(req: Request): WebAuthnContext {
  const origin = originOf(req).trim();
  if (!origin) {
    throw new HttpException(
      {
        code: SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        message: 'Origine WebAuthn absente.',
      },
      HttpStatus.BAD_REQUEST,
    );
  }

  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new HttpException(
      {
        code: SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        message: 'Origine WebAuthn invalide.',
      },
      HttpStatus.BAD_REQUEST,
    );
  }

  const host = url.hostname.toLowerCase();
  const localHttp =
    url.protocol === 'http:' && (host === 'localhost' || isLoopback(host));
  if (url.protocol !== 'https:' && !localHttp) {
    throw new HttpException(
      {
        code: SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        message:
          'Les clés d’accès exigent HTTPS (activez le service Tailscale).',
      },
      HttpStatus.BAD_REQUEST,
    );
  }
  if (isIP(host) > 0) {
    throw new HttpException(
      {
        code: SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        message:
          'Les clés d’accès ne fonctionnent pas sur une adresse IP : ouvrez l’adresse Tailscale (…ts.net).',
      },
      HttpStatus.BAD_REQUEST,
    );
  }

  const configured = process.env.AUTHORITY_WEBAUTHN_RP_ID?.trim().toLowerCase();
  if (configured) {
    if (host !== configured && !host.endsWith(`.${configured}`)) {
      throw new HttpException(
        {
          code: SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
          message: `Origine hors du domaine autorisé (${configured}).`,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  return {
    rpID: configured || host,
    origin: url.origin,
  };
}

export function generateEnrollmentCode(): string {
  let code = '';
  for (let index = 0; index < 10; index += 1) {
    code += ENROLLMENT_ALPHABET[randomInt(ENROLLMENT_ALPHABET.length)];
  }
  return code;
}

export function hashEnrollmentCode(code: string): string {
  return createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}
