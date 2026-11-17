import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import {
  GCM_IV_BYTES,
  VAULT_VERSION,
  buildVaultPreamble,
  decodeVaultContainer,
  encodeVaultContainer,
  sha256Hex,
  sha384Hex,
  type VaultHeader,
} from './vault-format';

export const SHIELD_KEK_BYTES = 32;
export const SHIELD_DEK_BYTES = 32;
const HKDF_INFO = Buffer.from('authority-shield-kek-v1', 'utf8');
const WRAP_AAD = Buffer.from('authority-shield-dek-wrap-v1', 'utf8');

export type ShieldKdfParams = {
  timeCost: number;
  memoryCost: number;
  parallelism: number;
  hashLength: number;
};

/** Argon2id coûteux : garder ces paramètres alignés sur le keyring stocké. */
export const DEFAULT_KDF_PARAMS: ShieldKdfParams = {
  timeCost: 3,
  memoryCost: 65536,
  parallelism: 1,
  hashLength: 32,
};

export type WrappedKeyMaterial = {
  wrappedKey: string;
  wrapIv: string;
  wrapTag: string;
};

export type ShieldVaultInput = {
  plaintext: Buffer;
  header: Omit<
    VaultHeader,
    | 'format'
    | 'version'
    | 'algorithm'
    | 'wrapAlgorithm'
    | 'wrapIv'
    | 'wrapTag'
    | 'wrappedDek'
    | 'iv'
    | 'plaintextSize'
    | 'ciphertextSize'
    | 'plaintextSha256'
  >;
  kek?: Buffer;
  dek?: Buffer;
  wrappedDek?: WrappedKeyMaterial;
  signingPrivateKey?: KeyObject | string;
};

export type ShieldVaultResult = {
  container: Buffer;
  header: VaultHeader;
  bytes: number;
  ciphertextSha384: string;
};

/** Crypto Engine SHIELD : AES-256-GCM, enveloppe DEK/KEK, Argon2id → HKDF, Ed25519. */
@Injectable()
export class ShieldCryptoEngine {
  generateDek(): Buffer {
    return randomBytes(SHIELD_DEK_BYTES);
  }

  generateSalt(): Buffer {
    return randomBytes(16);
  }

  /**
   * argon2 v0.45 n'expose pas de sortie brute : on dérive la KEK depuis la
   * chaîne PHC via HKDF-SHA256. Le PHC reste stable pour un même sel/params,
   * donc la KEK est reproductible sans réexécuter Argon2id par fichier.
   */
  async deriveKek(
    passphrase: string,
    salt: Buffer,
    params: ShieldKdfParams = DEFAULT_KDF_PARAMS,
  ): Promise<Buffer> {
    if (!passphrase || passphrase.length < 12) {
      throw new Error('SHIELD.KEK_PASSPHRASE_TOO_SHORT');
    }
    const phc = await argon2.hash(passphrase, {
      type: argon2.argon2id,
      salt,
      timeCost: params.timeCost,
      memoryCost: params.memoryCost,
      parallelism: params.parallelism,
      hashLength: params.hashLength,
    });
    const material = hkdfSync(
      'sha256',
      Buffer.from(phc, 'utf8'),
      salt,
      HKDF_INFO,
      SHIELD_KEK_BYTES,
    );
    return Buffer.from(material);
  }

  async verifyPassphrase(
    passphrase: string,
    salt: Buffer,
    params: ShieldKdfParams,
    expectedKek: Buffer,
  ): Promise<boolean> {
    try {
      const candidate = await this.deriveKek(passphrase, salt, params);
      return (
        candidate.length === expectedKek.length && candidate.equals(expectedKek)
      );
    } catch {
      return false;
    }
  }

  wrapKey(kek: Buffer, keyMaterial: Buffer): WrappedKeyMaterial {
    if (kek.length !== SHIELD_KEK_BYTES) {
      throw new Error('SHIELD.KEK_INVALID');
    }
    const iv = randomBytes(GCM_IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', kek, iv);
    cipher.setAAD(WRAP_AAD);
    const wrapped = Buffer.concat([cipher.update(keyMaterial), cipher.final()]);
    return {
      wrappedKey: wrapped.toString('base64'),
      wrapIv: iv.toString('base64'),
      wrapTag: cipher.getAuthTag().toString('base64'),
    };
  }

  unwrapKey(kek: Buffer, material: WrappedKeyMaterial): Buffer {
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        kek,
        Buffer.from(material.wrapIv, 'base64'),
      );
      decipher.setAAD(WRAP_AAD);
      decipher.setAuthTag(Buffer.from(material.wrapTag, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(material.wrappedKey, 'base64')),
        decipher.final(),
      ]);
    } catch {
      throw new Error('SHIELD.KEK_UNWRAP_FAILED');
    }
  }

  encryptVault(input: ShieldVaultInput): ShieldVaultResult {
    const dek = input.dek ?? this.generateDek();
    if (dek.length !== SHIELD_DEK_BYTES) {
      throw new Error('SHIELD.DEK_INVALID');
    }
    let wrapped: WrappedKeyMaterial;
    if (input.wrappedDek) {
      wrapped = input.wrappedDek;
    } else if (input.kek) {
      wrapped = this.wrapKey(input.kek, dek);
    } else {
      throw new Error('SHIELD.KEK_REQUIRED');
    }
    const iv = randomBytes(GCM_IV_BYTES);
    const header: VaultHeader = {
      format: 'authority.authvault',
      version: VAULT_VERSION,
      algorithm: 'aes-256-gcm',
      itemId: input.header.itemId,
      companyId: input.header.companyId,
      coreFileId: input.header.coreFileId,
      category: input.header.category,
      mime: input.header.mime,
      keyId: input.header.keyId,
      wrapAlgorithm: 'aes-256-gcm',
      wrapIv: wrapped.wrapIv,
      wrapTag: wrapped.wrapTag,
      wrappedDek: wrapped.wrappedKey,
      iv: iv.toString('base64'),
      plaintextSize: String(input.plaintext.length),
      ciphertextSize: String(input.plaintext.length),
      plaintextSha256: sha256Hex(input.plaintext),
      signatureKeyId: input.header.signatureKeyId,
    };
    const aad = this.headerAad(header);
    const cipher = createCipheriv('aes-256-gcm', dek, iv);
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([
      cipher.update(input.plaintext),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();
    const signature = input.signingPrivateKey
      ? this.signDigest(ciphertext, input.signingPrivateKey)
      : null;
    const container = encodeVaultContainer({
      header,
      ciphertext,
      authTag,
      signature,
    });
    return {
      container,
      header,
      bytes: container.length,
      ciphertextSha384: sha384Hex(ciphertext),
    };
  }

  decryptVault(
    container: Buffer,
    kek: Buffer,
    options: {
      signingPublicKey?: KeyObject | string;
      requireSignature?: boolean;
    } = {},
  ): { plaintext: Buffer; header: VaultHeader } {
    const decoded = decodeVaultContainer(container);
    const { header, headerRaw, ciphertext, trailer } = decoded;
    if (
      (options.requireSignature || header.signatureKeyId) &&
      !trailer.signature
    ) {
      throw new Error('SHIELD.VAULT_SIGNATURE_REQUIRED');
    }
    if (header.algorithm !== 'aes-256-gcm') {
      throw new Error('SHIELD.VAULT_ALGORITHM_UNSUPPORTED');
    }
    const dek = this.unwrapKey(kek, {
      wrappedKey: header.wrappedDek,
      wrapIv: header.wrapIv,
      wrapTag: header.wrapTag,
    });
    const digest = sha384Hex(ciphertext);
    if (digest !== trailer.ciphertextSha384) {
      throw new Error('SHIELD.VAULT_DIGEST_MISMATCH');
    }
    if (trailer.signature) {
      if (!options.signingPublicKey) {
        throw new Error('SHIELD.VAULT_SIGNATURE_KEY_REQUIRED');
      }
      if (
        !verify(
          null,
          Buffer.from(trailer.ciphertextSha384, 'hex'),
          this.asPublicKey(options.signingPublicKey),
          trailer.signature,
        )
      ) {
        throw new Error('SHIELD.VAULT_SIGNATURE_INVALID');
      }
    }
    let plaintext: Buffer;
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        dek,
        Buffer.from(header.iv, 'base64'),
      );
      decipher.setAAD(this.headerRawAad(headerRaw, headerLengthOf(container)));
      decipher.setAuthTag(trailer.authTag);
      plaintext = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]);
    } catch {
      throw new Error('SHIELD.VAULT_DECRYPT_FAILED');
    }
    if (sha256Hex(plaintext) !== header.plaintextSha256) {
      throw new Error('SHIELD.VAULT_PLAINTEXT_HASH_MISMATCH');
    }
    return { plaintext, header };
  }

  generateSigningKeyPair(): {
    privateKey: KeyObject;
    publicKey: KeyObject;
    publicKeyPem: string;
  } {
    const pair = generateKeyPairSync('ed25519');
    return {
      privateKey: pair.privateKey,
      publicKey: pair.publicKey,
      publicKeyPem: pair.publicKey
        .export({ type: 'spki', format: 'pem' })
        .toString(),
    };
  }

  signDigest(ciphertext: Buffer, privateKey: KeyObject | string): Buffer {
    const key =
      typeof privateKey === 'string'
        ? createPrivateKey(privateKey)
        : privateKey;
    return sign(null, Buffer.from(sha384Hex(ciphertext), 'hex'), key);
  }

  private asPublicKey(key: KeyObject | string): KeyObject {
    return typeof key === 'string' ? createPublicKey(key) : key;
  }

  private headerAad(header: VaultHeader): Buffer {
    const headerJson = Buffer.from(JSON.stringify(header), 'utf8');
    return Buffer.concat([buildVaultPreamble(headerJson.length), headerJson]);
  }

  private headerRawAad(headerRaw: Buffer, headerLength: number): Buffer {
    return Buffer.concat([buildVaultPreamble(headerLength), headerRaw]);
  }
}

function headerLengthOf(container: Buffer): number {
  return container.readUInt32BE(12);
}

export { GCM_TAG_BYTES } from './vault-format';
