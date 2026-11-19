import {
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';

const STATUS_BY_CODE: Record<string, number> = {
  'SHIELD.KEYRING_EXISTS': 409,
  'SHIELD.KEYRING_NOT_CONFIGURED': 404,
  'SHIELD.KEYRING_INVALID_PASSPHRASE': 401,
  'SHIELD.KEYRING_INVALID_RECOVERY': 401,
  'SHIELD.KEYRING_RECOVERY_MISSING': 404,
  'SHIELD.KEYRING_LOCKED': 423,
  'SHIELD.KEYRING_KEY_NOT_FOUND': 404,
  'SHIELD.KEYRING_SIGNING_MISSING': 404,
  'SHIELD.AUDIT_CHAIN_EMPTY': 409,
  'SHIELD.RECOVERY_NO_BACKUP': 404,
  'SHIELD.VAULT_NOT_FOUND': 404,
  'SHIELD.VAULT_ALREADY_ENCRYPTED': 409,
  'SHIELD.VAULT_DUPLICATE_CONTENT': 409,
  'SHIELD.DOCUMENT_MISMATCH': 409,
  'SHIELD.VAULT_NOT_ENCRYPTED': 409,
  'SHIELD.VAULT_METADATA_MISMATCH': 409,
  'SHIELD.VAULT_SIGNATURE_REQUIRED': 409,
  'SHIELD.VAULT_SIGNATURE_INVALID': 409,
  'SHIELD.VAULT_SIGNATURE_KEY_REQUIRED': 409,
  'SHIELD.VAULT_DIGEST_MISMATCH': 409,
  'SHIELD.VAULT_DECRYPT_FAILED': 409,
  'SHIELD.VAULT_PLAINTEXT_HASH_MISMATCH': 409,
  'SHIELD.VAULT_TRUNCATED': 422,
  'SHIELD.VAULT_MAGIC_INVALID': 422,
  'SHIELD.VAULT_VERSION_UNSUPPORTED': 422,
  'SHIELD.VAULT_HEADER_INVALID': 422,
  'SHIELD.VAULT_TAG_INVALID': 422,
  'SHIELD.FILE_MISSING': 404,
  'SHIELD.PERMISSION_DENIED': 403,
};

/** Convertit les codes `SHIELD.*` des services en HTTP propres. */
export function shieldHttpError(error: unknown): never {
  const raw = error instanceof Error ? error.message : String(error);
  const code = raw.split(':')[0];
  const status = STATUS_BY_CODE[code];
  const message =
    raw === code ? undefined : raw.slice(code.length + 1).trim() || undefined;
  const body = { code, message: message ?? code };

  if (error instanceof HttpException) throw error;
  if (status === 404) throw new NotFoundException(body);
  if (status === 409) throw new ConflictException(body);
  if (status === 401) throw new UnauthorizedException(body);
  if (status === 403) throw new ForbiddenException(body);
  if (status === 422) throw new UnprocessableEntityException(body);
  if (status === 423) throw new HttpException(body, 423);
  throw new HttpException(body, 500);
}
