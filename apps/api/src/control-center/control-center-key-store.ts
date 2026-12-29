import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  CONTROL_CENTER_KEY_STORE_VERSION,
  type ControlCenterKeyProtection,
} from './control-center.constants';
import {
  ensurePrivateDir,
  writePrivateBytesAtomic,
} from './control-center-store';

export const KEY_PROTECTION_PROVIDERS = {
  WINDOWS_DPAPI: 'WINDOWS_DPAPI',
  MACOS_KEYCHAIN: 'MACOS_KEYCHAIN',
  LINUX_SECRET_SERVICE: 'LINUX_SECRET_SERVICE',
  TPM2: 'TPM2',
} as const;

export type KeyProtectionProvider =
  (typeof KEY_PROTECTION_PROVIDERS)[keyof typeof KEY_PROTECTION_PROVIDERS];

const SERVICE = 'authority-legacy-runtime';
const DPAPI_ENTROPY = 'authority-legacy-runtime-client-v1';
const PRIVATE_KEY_HEADER = '-----BEGIN PRIVATE KEY-----';

const DPAPI_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$b64 = [Console]::In.ReadToEnd()
$bytes = [Convert]::FromBase64String($b64.Trim())
$entropy = [Text.Encoding]::UTF8.GetBytes('${DPAPI_ENTROPY}')
$out = [Security.Cryptography.ProtectedData]::__MODE__($bytes, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Out.Write([Convert]::ToBase64String($out))
`;

export class KeyStoreError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'KeyStoreError';
  }
}

export interface RunnerResult {
  status: number | null;
  stdout?: string | null;
  stderr?: string | null;
}

export interface RunnerOptions {
  input?: string;
  timeout?: number;
}

export type CommandRunner = (
  command: string,
  args: string[],
  options?: RunnerOptions,
) => RunnerResult;

export const defaultRunner: CommandRunner = (command, args, options = {}) =>
  spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
    ...options,
  });

function commandAvailable(
  runner: CommandRunner,
  command: string,
  args: string[],
): boolean {
  const result = runner(command, args, { timeout: 10_000 });
  return result?.status === 0;
}

export function detectProvider({
  platform = process.platform,
  runner = defaultRunner,
}: { platform?: NodeJS.Platform; runner?: CommandRunner } = {}): {
  provider: KeyProtectionProvider | null;
  reason: string | null;
} {
  if (platform === 'win32') {
    return commandAvailable(runner, 'powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$PSVersionTable.PSVersion.Major',
    ])
      ? { provider: KEY_PROTECTION_PROVIDERS.WINDOWS_DPAPI, reason: null }
      : { provider: null, reason: 'POWERSHELL_UNAVAILABLE' };
  }
  if (platform === 'linux') {
    return commandAvailable(runner, 'sh', ['-c', 'command -v secret-tool'])
      ? {
          provider: KEY_PROTECTION_PROVIDERS.LINUX_SECRET_SERVICE,
          reason: null,
        }
      : { provider: null, reason: 'SECRET_SERVICE_UNAVAILABLE' };
  }
  if (platform === 'darwin') {
    return { provider: null, reason: 'KEYCHAIN_NATIVE_ADAPTER_REQUIRED' };
  }
  return { provider: null, reason: 'UNSUPPORTED_PLATFORM' };
}

export function normalizeProvider(
  value: string | null | undefined,
): KeyProtectionProvider | null {
  if (!value || value === 'auto') {
    return null;
  }
  const upper = String(value).trim().toUpperCase().replaceAll('-', '_');
  return (Object.values(KEY_PROTECTION_PROVIDERS) as string[]).includes(upper)
    ? (upper as KeyProtectionProvider)
    : null;
}

function runDpapi(
  mode: 'Protect' | 'Unprotect',
  input: string,
  runner: CommandRunner,
): string {
  const result = runner(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      DPAPI_SCRIPT.replace('__MODE__', mode),
    ],
    { input, timeout: 30_000 },
  );
  if (
    result?.status !== 0 ||
    typeof result.stdout !== 'string' ||
    result.stdout.trim() === ''
  ) {
    throw new KeyStoreError(
      mode === 'Protect' ? 'KEY_PROTECT_FAILED' : 'KEY_UNPROTECT_FAILED',
      `DPAPI ${mode} a échoué (code ${result?.status ?? 'inconnu'}).`,
    );
  }
  return result.stdout.trim();
}

function secretTool(
  runner: CommandRunner,
  args: string[],
  input: string | undefined,
  failureCode: string,
): string {
  const result = runner('secret-tool', args, { input, timeout: 30_000 });
  if (result?.status !== 0) {
    throw new KeyStoreError(
      failureCode,
      `Secret Service a échoué (code ${result?.status ?? 'inconnu'}).`,
    );
  }
  return typeof result.stdout === 'string' ? result.stdout : '';
}

export interface ProtectKeyOptions {
  provider?: string | null;
  stateDir: string;
  runner?: CommandRunner;
  platform?: NodeJS.Platform;
}

export function protectPrivateKey(
  privateKeyPem: string,
  {
    provider = null,
    stateDir,
    runner = defaultRunner,
    platform = process.platform,
  }: ProtectKeyOptions,
): ControlCenterKeyProtection {
  if (
    typeof privateKeyPem !== 'string' ||
    !privateKeyPem.includes(PRIVATE_KEY_HEADER)
  ) {
    throw new KeyStoreError(
      'PRIVATE_KEY_INVALID',
      'Clé privée PEM absente ou non prise en charge.',
    );
  }
  if (!stateDir) {
    throw new KeyStoreError('STATE_DIR_REQUIRED', 'Répertoire d’état requis.');
  }
  const selected =
    normalizeProvider(provider) ??
    detectProvider({ platform, runner }).provider;
  if (!selected) {
    throw new KeyStoreError(
      'KEY_PROTECTION_UNAVAILABLE',
      'Aucun coffre OS/TPM disponible ; aucun repli en clair n’est autorisé.',
    );
  }
  const keyId = randomUUID();
  if (selected === KEY_PROTECTION_PROVIDERS.WINDOWS_DPAPI) {
    const ciphertext = runDpapi(
      'Protect',
      Buffer.from(privateKeyPem, 'utf8').toString('base64'),
      runner,
    );
    const blob = `installation-key-${keyId}.dpapi`;
    ensurePrivateDir(stateDir);
    writePrivateBytesAtomic(
      join(stateDir, blob),
      Buffer.from(ciphertext, 'base64'),
    );
    return {
      v: CONTROL_CENTER_KEY_STORE_VERSION,
      provider: selected,
      keyId,
      scope: 'CurrentUser',
      blob,
    };
  }
  if (selected === KEY_PROTECTION_PROVIDERS.LINUX_SECRET_SERVICE) {
    secretTool(
      runner,
      [
        'store',
        `--label=Authority runtime client ${keyId}`,
        'service',
        SERVICE,
        'account',
        keyId,
      ],
      privateKeyPem,
      'KEY_PROTECT_FAILED',
    );
    return {
      v: CONTROL_CENTER_KEY_STORE_VERSION,
      provider: selected,
      keyId,
      service: SERVICE,
      account: keyId,
    };
  }
  if (selected === KEY_PROTECTION_PROVIDERS.MACOS_KEYCHAIN) {
    throw new KeyStoreError(
      'KEYCHAIN_NATIVE_ADAPTER_REQUIRED',
      'L’adaptateur Keychain natif doit être fourni par l’édition macOS (l’interface security expose le secret en argument).',
    );
  }
  throw new KeyStoreError(
    'TPM_ADAPTER_REQUIRED',
    'L’adaptateur TPM2 natif doit être fourni par l’édition (le client n’implémente pas de scellement TPM direct).',
  );
}

export function unprotectPrivateKey(
  descriptor: ControlCenterKeyProtection | null | undefined,
  {
    stateDir,
    runner = defaultRunner,
  }: { stateDir: string; runner?: CommandRunner },
): string {
  if (
    !descriptor ||
    descriptor.v !== CONTROL_CENTER_KEY_STORE_VERSION ||
    typeof descriptor.provider !== 'string'
  ) {
    throw new KeyStoreError(
      'KEY_DESCRIPTOR_INVALID',
      'Descripteur de clé protégée invalide.',
    );
  }
  let pem: string;
  if (descriptor.provider === KEY_PROTECTION_PROVIDERS.WINDOWS_DPAPI) {
    if (!descriptor.blob || !stateDir) {
      throw new KeyStoreError('KEY_DESCRIPTOR_INVALID', 'Blob DPAPI absent.');
    }
    let ciphertext: string;
    try {
      ciphertext = readFileSync(join(stateDir, descriptor.blob)).toString(
        'base64',
      );
    } catch {
      throw new KeyStoreError(
        'KEY_BLOB_MISSING',
        'Blob de clé protégée introuvable.',
      );
    }
    pem = Buffer.from(
      runDpapi('Unprotect', ciphertext, runner),
      'base64',
    ).toString('utf8');
  } else if (
    descriptor.provider === KEY_PROTECTION_PROVIDERS.LINUX_SECRET_SERVICE
  ) {
    if (!descriptor.service || !descriptor.account) {
      throw new KeyStoreError(
        'KEY_DESCRIPTOR_INVALID',
        'Référence Secret Service incomplète.',
      );
    }
    pem = secretTool(
      runner,
      ['lookup', 'service', descriptor.service, 'account', descriptor.account],
      undefined,
      'KEY_UNPROTECT_FAILED',
    );
  } else if (descriptor.provider === KEY_PROTECTION_PROVIDERS.MACOS_KEYCHAIN) {
    throw new KeyStoreError(
      'KEYCHAIN_NATIVE_ADAPTER_REQUIRED',
      'Adaptateur Keychain natif requis par l’édition macOS.',
    );
  } else if (descriptor.provider === KEY_PROTECTION_PROVIDERS.TPM2) {
    throw new KeyStoreError(
      'TPM_ADAPTER_REQUIRED',
      'Adaptateur TPM2 natif requis par l’édition.',
    );
  } else {
    throw new KeyStoreError(
      'KEY_DESCRIPTOR_INVALID',
      'Fournisseur de coffre inconnu.',
    );
  }
  if (typeof pem !== 'string' || !pem.includes(PRIVATE_KEY_HEADER)) {
    throw new KeyStoreError(
      'KEY_UNPROTECT_FAILED',
      'Le coffre n’a pas restitué une clé privée valide.',
    );
  }
  return pem;
}

export function destroyProtectedKey(
  descriptor: ControlCenterKeyProtection | null | undefined,
  {
    stateDir,
    runner = defaultRunner,
  }: { stateDir: string; runner?: CommandRunner },
): void {
  if (!descriptor) {
    return;
  }
  if (
    descriptor.provider === KEY_PROTECTION_PROVIDERS.WINDOWS_DPAPI &&
    descriptor.blob &&
    stateDir
  ) {
    rmSync(join(stateDir, descriptor.blob), { force: true });
    return;
  }
  if (
    descriptor.provider === KEY_PROTECTION_PROVIDERS.LINUX_SECRET_SERVICE &&
    descriptor.service &&
    descriptor.account
  ) {
    try {
      runner(
        'secret-tool',
        ['clear', 'service', descriptor.service, 'account', descriptor.account],
        { timeout: 10_000 },
      );
    } catch {
      // La suppression au mieux ne doit pas masquer l'erreur initiale.
    }
  }
}
