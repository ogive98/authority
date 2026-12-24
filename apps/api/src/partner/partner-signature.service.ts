import { Injectable } from '@nestjs/common';
import {
  createHash,
  createPublicKey,
  verify as cryptoVerify,
  type KeyObject,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PARTNER_AUTH } from './partner.constants';

export interface PartnerSignatureInput {
  keyId: string;
  timestamp: string;
  nonce: string;
  signature: string;
  method: string;
  pathWithQuery: string;
  body: Buffer;
  now?: number;
}

export type PartnerVerification =
  { ok: true; keyId: string } | { ok: false; reason: string };

export interface PartnerCanonicalInput {
  method: string;
  pathWithQuery: string;
  timestamp: string;
  nonce: string;
  bodyHashHex: string;
}

/**
 * Chaîne canonique signée :
 * `METHODE\nchemin?requete\nhorodatage\nnonce\nsha256hex(corps brut)`.
 */
export function buildPartnerCanonicalString(
  input: PartnerCanonicalInput,
): string {
  return [
    input.method.toUpperCase(),
    input.pathWithQuery,
    input.timestamp,
    input.nonce,
    input.bodyHashHex,
  ].join('\n');
}

export function partnerBodyHash(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex');
}

/** Horodatage UNIX en secondes (10 chiffres) ou en millisecondes (13 chiffres). */
function parseTimestampMs(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d{10,13}$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) return null;
  return value.length > 10 ? parsed : parsed * 1000;
}

function decodeSignature(raw: string): Buffer | null {
  const value = raw.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const decoded = Buffer.from(value, 'base64url');
    return decoded.length === 64 ? decoded : null;
  } catch {
    return null;
  }
}

function normalizePem(raw: string | undefined): string | null {
  if (!raw) return null;
  const pem = raw.replace(/\\n/g, '\n').trim();
  return pem.length > 0 ? pem : null;
}

/**
 * Vérifie les requêtes signées du Control Center (Ed25519, clé publique
 * uniquement). Sans clé configurée, tout appel est refusé (fail closed).
 */
@Injectable()
export class PartnerSignatureService {
  private readonly seenNonces = new Map<string, number>();
  private lastSweep = 0;

  verify(input: PartnerSignatureInput): PartnerVerification {
    const now = input.now ?? Date.now();
    this.sweepExpiredNonces(now);

    const keyId = input.keyId.trim();
    if (!keyId) return { ok: false, reason: 'missing_key_id' };

    const pem = this.resolvePublicKeyPem(keyId);
    if (!pem) return { ok: false, reason: 'unknown_key' };

    const timestampMs = parseTimestampMs(input.timestamp);
    if (timestampMs === null) {
      return { ok: false, reason: 'invalid_timestamp' };
    }
    if (Math.abs(now - timestampMs) > PARTNER_AUTH.maxSkewMs) {
      return { ok: false, reason: 'timestamp_out_of_window' };
    }

    const nonce = input.nonce.trim();
    if (!PARTNER_AUTH.noncePattern.test(nonce)) {
      return { ok: false, reason: 'invalid_nonce' };
    }

    const signature = decodeSignature(input.signature);
    if (!signature) {
      return { ok: false, reason: 'invalid_signature_encoding' };
    }

    let publicKey: KeyObject;
    try {
      publicKey = createPublicKey(pem);
    } catch {
      return { ok: false, reason: 'invalid_public_key' };
    }
    if (publicKey.asymmetricKeyType !== 'ed25519') {
      return { ok: false, reason: 'unsupported_key_type' };
    }

    const canonical = buildPartnerCanonicalString({
      method: input.method,
      pathWithQuery: input.pathWithQuery,
      timestamp: input.timestamp,
      nonce: input.nonce,
      bodyHashHex: partnerBodyHash(input.body),
    });

    const valid = cryptoVerify(
      null,
      Buffer.from(canonical, 'utf8'),
      publicKey,
      signature,
    );
    if (!valid) return { ok: false, reason: 'bad_signature' };

    const nonceKey = `${keyId}:${nonce}`;
    if (this.seenNonces.has(nonceKey)) {
      return { ok: false, reason: 'replayed_nonce' };
    }
    this.seenNonces.set(nonceKey, now + PARTNER_AUTH.nonceTtlMs);
    return { ok: true, keyId };
  }

  reset(): void {
    this.seenNonces.clear();
    this.lastSweep = 0;
  }

  private resolvePublicKeyPem(keyId: string): string | null {
    const multiRaw = process.env.AUTHORITY_PARTNER_PUBLIC_KEYS;
    if (multiRaw && multiRaw.trim().length > 0) {
      try {
        const parsed: unknown = JSON.parse(multiRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const candidate = (parsed as Record<string, unknown>)[keyId];
          if (typeof candidate === 'string') {
            return normalizePem(candidate);
          }
        }
      } catch {
        return null;
      }
    }

    const configuredKeyId =
      process.env.AUTHORITY_PARTNER_KEY_ID?.trim() || 'default';
    if (keyId !== configuredKeyId) return null;

    const inline = normalizePem(process.env.AUTHORITY_PARTNER_PUBLIC_KEY);
    if (inline) return inline;

    const filePath = process.env.AUTHORITY_PARTNER_PUBLIC_KEY_FILE?.trim();
    if (filePath) {
      try {
        return normalizePem(readFileSync(filePath, 'utf8'));
      } catch {
        return null;
      }
    }
    return null;
  }

  private sweepExpiredNonces(now: number): void {
    if (now - this.lastSweep < 30_000 && this.seenNonces.size < 1000) return;
    this.lastSweep = now;
    for (const [key, expiresAt] of this.seenNonces) {
      if (expiresAt <= now) this.seenNonces.delete(key);
    }
  }
}
