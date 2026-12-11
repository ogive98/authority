import {
  generateRecoveryBatch,
  hashRecoveryCode,
  RECOVERY_CODE_COUNT,
  verifyRecoverySet,
} from './recovery-codes';

describe('recovery codes', () => {
  jest.setTimeout(30_000);

  it('generates three distinct formatted codes with one hash each', async () => {
    const batch = await generateRecoveryBatch();
    expect(batch.codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(batch.codes).size).toBe(RECOVERY_CODE_COUNT);
    expect(batch.hashes).toHaveLength(RECOVERY_CODE_COUNT);
    for (const code of batch.codes) {
      expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    }
    for (const hash of batch.hashes) {
      expect(hash).toMatch(/^\$argon2id\$/);
    }
  });

  it('accepts the exact set in any order and ignores case/separators', async () => {
    const batch = await generateRecoveryBatch();
    const shuffled = [batch.codes[2], batch.codes[0], batch.codes[1]].map(
      (code) => code.toLowerCase().replace('-', ' '),
    );
    await expect(verifyRecoverySet(batch.hashes, shuffled)).resolves.toBe(true);
  });

  it('rejects duplicates, wrong codes and incomplete sets', async () => {
    const batch = await generateRecoveryBatch();
    await expect(
      verifyRecoverySet(batch.hashes, [
        batch.codes[0],
        batch.codes[0],
        batch.codes[1],
      ]),
    ).resolves.toBe(false);
    await expect(
      verifyRecoverySet(batch.hashes, [
        batch.codes[0],
        batch.codes[1],
        'ZZZZZ-ZZZZZ',
      ]),
    ).resolves.toBe(false);
    await expect(
      verifyRecoverySet(batch.hashes, [batch.codes[0], batch.codes[1]]),
    ).resolves.toBe(false);
  });

  it('verifies against independently hashed codes', async () => {
    const hashes = await Promise.all([
      hashRecoveryCode('ABCDE-23456'),
      hashRecoveryCode('FGHJK-78923'),
      hashRecoveryCode('LMNPQ-45678'),
    ]);
    await expect(
      verifyRecoverySet(hashes, ['LMNPQ-45678', 'ABCDE-23456', 'FGHJK-78923']),
    ).resolves.toBe(true);
  });
});
