import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from 'node:crypto';
import type { ControlCenterDocument } from './control-center.constants';

const SPKI_BASE64_PATTERN = /^[A-Za-z0-9+/=]+$/;
const PKCS8_BASE64_PATTERN = /^[A-Za-z0-9+/=\s]+$/;

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  const encoded = JSON.stringify(value);
  return encoded === undefined ? 'null' : encoded;
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function payloadHash(document: {
  payload: Record<string, unknown>;
}): string {
  return sha256Hex(canonicalJson(document.payload));
}

/** Instant ISO-8601 en nanosecondes epoch, pour comparaison sans perte. */
export function instantNanos(value: unknown): bigint | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  if (!match) {
    return null;
  }
  const millis = Date.parse(`${match[1]}${match[3]}`);
  if (Number.isNaN(millis)) {
    return null;
  }
  const fraction = BigInt((match[2] ?? '').padEnd(9, '0'));
  return BigInt(millis) * 1_000_000n + fraction;
}

export function nowNanos(clock: () => number = Date.now): bigint {
  return BigInt(clock()) * 1_000_000n;
}

export function publicKeyFromSpkiBase64(spkiBase64: string): KeyObject | null {
  if (!SPKI_BASE64_PATTERN.test(spkiBase64)) {
    return null;
  }
  try {
    const key = createPublicKey({
      key: Buffer.from(spkiBase64, 'base64'),
      format: 'der',
      type: 'spki',
    });
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  }
}

export function verifyEnvelope(
  envelope: ControlCenterDocument | null | undefined,
  publicKeySpkiBase64: string,
): boolean {
  try {
    if (
      !envelope ||
      envelope.v !== 1 ||
      envelope.alg !== 'ed25519' ||
      typeof envelope.keyId !== 'string' ||
      typeof envelope.signature !== 'string' ||
      !envelope.payload ||
      typeof envelope.payload !== 'object' ||
      Array.isArray(envelope.payload)
    ) {
      return false;
    }
    const publicKey = publicKeyFromSpkiBase64(publicKeySpkiBase64);
    if (!publicKey) {
      return false;
    }
    const signature = Buffer.from(envelope.signature, 'base64url');
    if (signature.length !== 64) {
      return false;
    }
    return cryptoVerify(
      null,
      Buffer.from(canonicalJson(envelope.payload), 'utf8'),
      publicKey,
      signature,
    );
  } catch {
    return false;
  }
}

/** Empreinte SHA-256 hex (minuscules) de la clé publique SPKI encodée. */
export function fingerprint(spkiBase64: string): string {
  return createHash('sha256')
    .update(Buffer.from(spkiBase64, 'base64'))
    .digest('hex');
}

export function generateInstallationKeyPair(): {
  privateKeyPem: string;
  publicKeySpkiBase64: string;
  fingerprint: string;
} {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeySpkiBase64 = publicKey
    .export({ type: 'spki', format: 'der' })
    .toString('base64');
  return {
    privateKeyPem: privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString(),
    publicKeySpkiBase64,
    fingerprint: fingerprint(publicKeySpkiBase64),
  };
}

export function loadPrivateKey(raw: string): KeyObject | null {
  const value = raw.replace(/\\n/g, '\n').trim();
  if (!value) {
    return null;
  }
  try {
    const key = value.includes('-----BEGIN')
      ? createPrivateKey({ key: value, format: 'pem' })
      : createPrivateKey({
          key: Buffer.from(value.replace(/\s+/g, ''), 'base64'),
          format: 'der',
          type: 'pkcs8',
        });
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  }
}

export function isValidPrivateKeyRaw(raw: string): boolean {
  return loadPrivateKey(raw) !== null;
}

export function publicKeySpkiBase64(privateKey: KeyObject): string {
  const exported = createPublicKey(privateKey).export({
    type: 'spki',
    format: 'der',
  });
  return Buffer.isBuffer(exported)
    ? exported.toString('base64')
    : Buffer.from(exported).toString('base64');
}

export function signInstallationRequest(
  privateKey: KeyObject,
  method: string,
  pathWithQuery: string,
  timestampMs: number,
  rawBody = '',
): string {
  const message = [
    method.toUpperCase(),
    pathWithQuery,
    String(timestampMs),
    sha256Hex(rawBody),
  ].join('\n');
  return cryptoSign(null, Buffer.from(message, 'utf8'), privateKey).toString(
    'base64',
  );
}

export function isPkcs8Base64(value: string): boolean {
  const compact = value.replace(/\s+/g, '');
  return (
    PKCS8_BASE64_PATTERN.test(value) &&
    compact.length % 4 === 0 &&
    loadPrivateKey(value) !== null
  );
}
