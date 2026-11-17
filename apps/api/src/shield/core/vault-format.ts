import { createHash } from 'node:crypto';

/**
 * Format binaire `.authvault` (version 1).
 *
 * [magic 8][version 1][flags 1][reserved 2][headerLength 4 BE][header JSON]
 * [ciphertext][authTag 16][sha384 ciphertext 48][signatureLength 1][signature]
 *
 * Le header JSON est utilisé tel quel comme AAD AES-256-GCM : toute
 * modification du moindre champ invalide le déchiffrement.
 */

export const VAULT_MAGIC = Buffer.from('AUTHVLT1', 'ascii');
export const VAULT_VERSION = 1;
export const VAULT_PREAMBLE_BYTES = VAULT_MAGIC.length + 8;
export const GCM_IV_BYTES = 12;
export const GCM_TAG_BYTES = 16;
export const SHA384_BYTES = 48;
export const ED25519_SIGNATURE_BYTES = 64;

export type VaultHeader = {
  format: 'authority.authvault';
  version: number;
  algorithm: 'aes-256-gcm';
  itemId: string;
  companyId: string;
  coreFileId: string;
  category: string;
  mime: string;
  keyId: string;
  wrapAlgorithm: 'aes-256-gcm';
  wrapIv: string;
  wrapTag: string;
  wrappedDek: string;
  iv: string;
  plaintextSize: string;
  ciphertextSize: string;
  plaintextSha256: string;
  signatureKeyId?: string;
};

export type VaultTrailer = {
  authTag: Buffer;
  ciphertextSha384: string;
  signature: Buffer | null;
};

export function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export function sha384Hex(data: Buffer): string {
  return createHash('sha384').update(data).digest('hex');
}

export function buildVaultPreamble(headerLength: number): Buffer {
  const preamble = Buffer.alloc(VAULT_PREAMBLE_BYTES);
  VAULT_MAGIC.copy(preamble, 0);
  preamble.writeUInt8(VAULT_VERSION, 8);
  preamble.writeUInt8(0, 9);
  preamble.writeUInt16BE(0, 10);
  preamble.writeUInt32BE(headerLength, 12);
  return preamble;
}

export function encodeVaultContainer(input: {
  header: VaultHeader;
  ciphertext: Buffer;
  authTag: Buffer;
  signature?: Buffer | null;
}): Buffer {
  const headerJson = Buffer.from(JSON.stringify(input.header), 'utf8');
  if (input.authTag.length !== GCM_TAG_BYTES) {
    throw new Error('SHIELD.VAULT_TAG_INVALID');
  }
  const signature = input.signature ?? null;
  if (signature && signature.length !== ED25519_SIGNATURE_BYTES) {
    throw new Error('SHIELD.VAULT_SIGNATURE_INVALID');
  }
  const preamble = buildVaultPreamble(headerJson.length);
  const digest = Buffer.from(sha384Hex(input.ciphertext), 'hex');
  const trailer = Buffer.alloc(
    GCM_TAG_BYTES + SHA384_BYTES + (signature?.length ?? 0) + 1,
  );
  let offset = 0;
  input.authTag.copy(trailer, offset);
  offset += GCM_TAG_BYTES;
  digest.copy(trailer, offset);
  offset += SHA384_BYTES;
  signature?.copy(trailer, offset);
  offset += signature?.length ?? 0;
  trailer.writeUInt8(signature?.length ?? 0, offset);
  return Buffer.concat([preamble, headerJson, input.ciphertext, trailer]);
}

export type DecodedVaultContainer = {
  header: VaultHeader;
  headerRaw: Buffer;
  ciphertext: Buffer;
  trailer: VaultTrailer;
};

export function decodeVaultContainer(container: Buffer): DecodedVaultContainer {
  if (
    container.length <
    VAULT_PREAMBLE_BYTES + GCM_TAG_BYTES + SHA384_BYTES + 1
  ) {
    throw new Error('SHIELD.VAULT_TRUNCATED');
  }
  if (!container.subarray(0, VAULT_MAGIC.length).equals(VAULT_MAGIC)) {
    throw new Error('SHIELD.VAULT_MAGIC_INVALID');
  }
  const version = container.readUInt8(8);
  if (version !== VAULT_VERSION) {
    throw new Error(`SHIELD.VAULT_VERSION_UNSUPPORTED:${version}`);
  }
  const headerLength = container.readUInt32BE(12);
  const headerStart = VAULT_PREAMBLE_BYTES;
  const headerEnd = headerStart + headerLength;
  const minTrailer = GCM_TAG_BYTES + SHA384_BYTES + 1;
  if (headerLength === 0 || headerEnd + minTrailer > container.length) {
    throw new Error('SHIELD.VAULT_HEADER_INVALID');
  }
  const headerRaw = container.subarray(headerStart, headerEnd);
  let header: VaultHeader;
  try {
    header = JSON.parse(headerRaw.toString('utf8')) as VaultHeader;
  } catch {
    throw new Error('SHIELD.VAULT_HEADER_INVALID');
  }
  if (
    header.format !== 'authority.authvault' ||
    header.version !== VAULT_VERSION
  ) {
    throw new Error('SHIELD.VAULT_HEADER_INVALID');
  }
  const signatureLength = container.readUInt8(container.length - 1);
  const trailerStart = container.length - minTrailer - signatureLength;
  if (trailerStart < headerEnd) {
    throw new Error('SHIELD.VAULT_TRUNCATED');
  }
  if (signatureLength !== 0 && signatureLength !== ED25519_SIGNATURE_BYTES) {
    throw new Error('SHIELD.VAULT_SIGNATURE_INVALID');
  }
  const ciphertext = container.subarray(headerEnd, trailerStart);
  const authTag = container.subarray(
    trailerStart,
    trailerStart + GCM_TAG_BYTES,
  );
  const digest = container.subarray(
    trailerStart + GCM_TAG_BYTES,
    trailerStart + GCM_TAG_BYTES + SHA384_BYTES,
  );
  const signature =
    signatureLength > 0
      ? container.subarray(
          trailerStart + GCM_TAG_BYTES + SHA384_BYTES,
          trailerStart + GCM_TAG_BYTES + SHA384_BYTES + signatureLength,
        )
      : null;
  return {
    header,
    headerRaw,
    ciphertext,
    trailer: {
      authTag: Buffer.from(authTag),
      ciphertextSha384: digest.toString('hex'),
      signature: signature ? Buffer.from(signature) : null,
    },
  };
}
