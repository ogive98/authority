import { randomBytes, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

/**
 * Clés de secours Super Admin : 3 clés à usage unique, stockées uniquement
 * sous forme d'empreintes. Elles ne traversent jamais le réseau public :
 * l'endpoint qui les vérifie est réservé à la boucle locale.
 */
export const RECOVERY_CODE_COUNT = 3;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECOVERY_BODY_LENGTH = 10;

export type RecoveryBatch = {
  batchId: string;
  codes: string[];
  hashes: string[];
};

export function generateRecoveryCode(): string {
  const bytes = randomBytes(RECOVERY_BODY_LENGTH);
  let body = '';
  for (const byte of bytes) body += RECOVERY_ALPHABET[byte % 32];
  return `${body.slice(0, 5)}-${body.slice(5)}`;
}

export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function hashRecoveryCode(code: string): Promise<string> {
  return argon2.hash(normalizeRecoveryCode(code), {
    type: argon2.argon2id,
  });
}

export async function generateRecoveryBatch(): Promise<RecoveryBatch> {
  const batchId = randomUUID();
  const codes: string[] = [];
  while (codes.length < RECOVERY_CODE_COUNT) {
    const candidate = generateRecoveryCode();
    if (!codes.includes(candidate)) codes.push(candidate);
  }
  const hashes: string[] = [];
  for (const code of codes) hashes.push(await hashRecoveryCode(code));
  return { batchId, codes, hashes };
}

async function matchHashesToCodes(
  hashes: string[],
  codes: string[],
): Promise<boolean> {
  if (hashes.length !== codes.length || hashes.length === 0) return false;
  const used = new Array(codes.length).fill(false);

  const assign = async (hashIndex: number): Promise<boolean> => {
    if (hashIndex === hashes.length) return true;
    const hash = hashes[hashIndex];
    for (let codeIndex = 0; codeIndex < codes.length; codeIndex += 1) {
      if (used[codeIndex]) continue;
      const normalized = normalizeRecoveryCode(codes[codeIndex]);
      if (normalized.length < 8) continue;
      if (await argon2.verify(hash, normalized)) {
        used[codeIndex] = true;
        if (await assign(hashIndex + 1)) return true;
        used[codeIndex] = false;
      }
    }
    return false;
  };

  return assign(0);
}

/**
 * Vérifie que les trois clés soumises correspondent exactement aux trois
 * empreintes du jeu (ordre indifférent). Les clés vides ou dupliquées sont
 * refusées.
 */
export async function verifyRecoverySet(
  hashes: string[],
  submitted: string[],
): Promise<boolean> {
  const codes = submitted.map(normalizeRecoveryCode);
  if (codes.length !== RECOVERY_CODE_COUNT) return false;
  if (codes.some((code) => code.length < 8)) return false;
  if (new Set(codes).size !== codes.length) return false;
  return matchHashesToCodes(hashes, codes);
}
