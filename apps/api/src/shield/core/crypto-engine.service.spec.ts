import {
  ShieldCryptoEngine,
  DEFAULT_KDF_PARAMS,
} from './crypto-engine.service';
import {
  VAULT_PREAMBLE_BYTES,
  decodeVaultContainer,
  sha384Hex,
} from './vault-format';
import { randomBytes } from 'node:crypto';

const TEST_KDF = { ...DEFAULT_KDF_PARAMS, timeCost: 1, memoryCost: 8192 };

function vaultInput(engine: ShieldCryptoEngine, kek: Buffer, text: string) {
  return {
    plaintext: Buffer.from(text, 'utf8'),
    kek,
    header: {
      itemId: '11111111-1111-1111-1111-111111111111',
      companyId: '22222222-2222-2222-2222-222222222222',
      coreFileId: '33333333-3333-3333-3333-333333333333',
      category: 'INVOICE',
      mime: 'application/pdf',
      keyId: '44444444-4444-4444-4444-444444444444',
    },
  };
}

describe('ShieldCryptoEngine', () => {
  const engine = new ShieldCryptoEngine();
  let kek: Buffer;

  beforeAll(async () => {
    kek = await engine.deriveKek(
      'correct horse battery staple',
      randomBytes(16),
      TEST_KDF,
    );
  });

  it('chiffre et déchiffre un conteneur .authvault', () => {
    const text = 'Facture FAC-2026-001 — montant 1 234,56 TND';
    const result = engine.encryptVault(vaultInput(engine, kek, text));

    expect(result.container.subarray(0, 8).toString('ascii')).toBe('AUTHVLT1');
    expect(result.container.includes(Buffer.from(text))).toBe(false);
    expect(result.header.plaintextSize).toBe(String(Buffer.byteLength(text)));
    expect(result.header.plaintextSha256).toMatch(/^[a-f0-9]{64}$/);

    const { plaintext, header } = engine.decryptVault(result.container, kek);
    expect(plaintext.toString('utf8')).toBe(text);
    expect(header.itemId).toBe('11111111-1111-1111-1111-111111111111');
    expect(header.category).toBe('INVOICE');
  });

  it('produit un digest SHA-384 du ciphertext dans le trailer', () => {
    const result = engine.encryptVault(vaultInput(engine, kek, 'archive'));
    const decoded = decodeVaultContainer(result.container);
    expect(decoded.trailer.ciphertextSha384).toBe(
      sha384Hex(decoded.ciphertext),
    );
    expect(decoded.trailer.authTag).toHaveLength(16);
  });

  it('refuse une mauvaise KEK', () => {
    const result = engine.encryptVault(vaultInput(engine, kek, 'secret'));
    const wrong = randomBytes(32);
    expect(() => engine.decryptVault(result.container, wrong)).toThrow(
      'SHIELD.KEK_UNWRAP_FAILED',
    );
  });

  it('refuse un header altéré (AAD)', () => {
    const result = engine.encryptVault(vaultInput(engine, kek, 'secret'));
    const tampered = Buffer.from(result.container);
    const categoryAt = tampered.indexOf(Buffer.from('INVOICE'));
    expect(categoryAt).toBeGreaterThan(VAULT_PREAMBLE_BYTES);
    tampered[categoryAt] = 'J'.charCodeAt(0);
    expect(() => engine.decryptVault(tampered, kek)).toThrow(
      'SHIELD.VAULT_DECRYPT_FAILED',
    );
  });

  it('refuse un ciphertext altéré', () => {
    const result = engine.encryptVault(vaultInput(engine, kek, 'secret'));
    const decoded = decodeVaultContainer(result.container);
    const headerLength = result.container.readUInt32BE(12);
    const ciphertextAt = VAULT_PREAMBLE_BYTES + headerLength;
    const tampered = Buffer.from(result.container);
    tampered[ciphertextAt] = tampered[ciphertextAt] ^ 0xff;
    expect(tampered[ciphertextAt]).not.toBe(decoded.ciphertext[0]);
    expect(() => engine.decryptVault(tampered, kek)).toThrow(
      'SHIELD.VAULT_DIGEST_MISMATCH',
    );
  });

  it('signe et vérifie le digest SHA-384 avec Ed25519', () => {
    const { privateKey, publicKeyPem } = engine.generateSigningKeyPair();
    const result = engine.encryptVault({
      ...vaultInput(engine, kek, 'document signé'),
      signingPrivateKey: privateKey,
    });
    const decoded = decodeVaultContainer(result.container);
    expect(decoded.trailer.signature).toHaveLength(64);

    const { plaintext } = engine.decryptVault(result.container, kek, {
      signingPublicKey: publicKeyPem,
    });
    expect(plaintext.toString('utf8')).toBe('document signé');

    const other = engine.generateSigningKeyPair();
    expect(() =>
      engine.decryptVault(result.container, kek, {
        signingPublicKey: other.publicKeyPem,
      }),
    ).toThrow('SHIELD.VAULT_SIGNATURE_INVALID');
  });

  it.each(['header', 'option'] as const)(
    'refuse une signature retirée lorsque %s l’exige',
    (requirement) => {
      const signing = engine.generateSigningKeyPair();
      const input = vaultInput(engine, kek, 'document signé');
      const result = engine.encryptVault({
        ...input,
        header: {
          ...input.header,
          signatureKeyId: requirement === 'header' ? 'sign-key-1' : undefined,
        },
        signingPrivateKey: signing.privateKey,
      });
      const options = {
        signingPublicKey: signing.publicKeyPem,
        requireSignature: requirement === 'option',
      };
      expect(
        engine.decryptVault(result.container, kek, options).plaintext,
      ).toEqual(input.plaintext);
      expect(result.container[result.container.length - 1]).toBe(64);
      const stripped = Buffer.concat([
        result.container.subarray(0, -65),
        Buffer.from([0]),
      ]);
      expect(decodeVaultContainer(stripped).trailer.signature).toBeNull();
      expect(() => engine.decryptVault(stripped, kek, options)).toThrow(
        'SHIELD.VAULT_SIGNATURE_REQUIRED',
      );
    },
  );

  it('autorise unsigned uniquement sans exigence de signature', () => {
    const input = vaultInput(engine, kek, 'archive');
    const result = engine.encryptVault(input);
    const options = { signingPublicKey: undefined, requireSignature: true };
    expect(engine.decryptVault(result.container, kek).plaintext).toEqual(
      input.plaintext,
    );
    expect(() => engine.decryptVault(result.container, kek, options)).toThrow(
      'SHIELD.VAULT_SIGNATURE_REQUIRED',
    );
  });

  it('exige la clé publique quand une signature est présente', () => {
    const { privateKey } = engine.generateSigningKeyPair();
    const result = engine.encryptVault({
      ...vaultInput(engine, kek, 'signé'),
      signingPrivateKey: privateKey,
    });
    expect(() => engine.decryptVault(result.container, kek)).toThrow(
      'SHIELD.VAULT_SIGNATURE_KEY_REQUIRED',
    );
  });

  it('refuse un magic invalide', () => {
    const container = Buffer.alloc(96);
    container.write('NOTVAULT', 0, 'ascii');
    expect(() => decodeVaultContainer(container)).toThrow(
      'SHIELD.VAULT_MAGIC_INVALID',
    );
  });

  it('dérive une KEK stable et sensible à la phrase secrète', async () => {
    const salt = randomBytes(16);
    const a = await engine.deriveKek(
      'phrase de test très longue',
      salt,
      TEST_KDF,
    );
    const b = await engine.deriveKek(
      'phrase de test très longue',
      salt,
      TEST_KDF,
    );
    const c = await engine.deriveKek(
      'autre phrase très longue',
      salt,
      TEST_KDF,
    );
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a).toHaveLength(32);
  });

  it('refuse une phrase secrète trop courte', async () => {
    await expect(
      engine.deriveKek('court', randomBytes(16), TEST_KDF),
    ).rejects.toThrow('SHIELD.KEK_PASSPHRASE_TOO_SHORT');
  });
});
