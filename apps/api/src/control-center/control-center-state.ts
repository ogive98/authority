import { existsSync, readFileSync } from 'node:fs';
import { hostname as osHostname } from 'node:os';
import { join, resolve } from 'node:path';
import {
  CONTROL_CENTER_CACHE_FILE,
  CONTROL_CENTER_DEFAULT_APP_VERSION,
  CONTROL_CENTER_LEDGER_FILE,
  CONTROL_CENTER_STATE_FILE,
  CONTROL_CENTER_STATE_VERSION,
  normalizeControlCenterBaseUrl,
  type ControlCenterInstallationState,
} from './control-center.constants';
import {
  fingerprint as keyFingerprint,
  generateInstallationKeyPair,
  sha256Hex,
} from './control-center-crypto';
import {
  destroyProtectedKey,
  detectProvider,
  KeyStoreError,
  normalizeProvider,
  protectPrivateKey,
  type CommandRunner,
  type KeyProtectionProvider,
} from './control-center-key-store';
import {
  ensurePrivateDir,
  readJsonFile,
  writePrivateJsonAtomic,
} from './control-center-store';

export interface ControlCenterStatePaths {
  directory: string;
  statePath: string;
  cachePath: string;
  ledgerPath: string;
}

export function statePaths(stateDir: string): ControlCenterStatePaths {
  const directory = resolve(stateDir);
  return {
    directory,
    statePath: join(directory, CONTROL_CENTER_STATE_FILE),
    cachePath: join(directory, CONTROL_CENTER_CACHE_FILE),
    ledgerPath: join(directory, CONTROL_CENTER_LEDGER_FILE),
  };
}

export class EnrollmentError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'EnrollmentError';
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function nonEmpty(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export function loadInstallationState(
  stateDir: string,
): ControlCenterInstallationState {
  const paths = statePaths(stateDir);
  if (!existsSync(paths.statePath)) {
    throw new EnrollmentError(
      'STATE_MISSING',
      'État d’enrôlement introuvable.',
    );
  }
  const parsed = record(readJsonFile(paths.statePath));
  if (
    !parsed ||
    parsed.v !== CONTROL_CENTER_STATE_VERSION ||
    !nonEmpty(parsed.baseUrl) ||
    !nonEmpty(parsed.installationId) ||
    !nonEmpty(parsed.instanceId) ||
    !nonEmpty(parsed.customerId) ||
    !nonEmpty(parsed.edition) ||
    !nonEmpty(parsed.environment) ||
    !nonEmpty(parsed.publicKey) ||
    !nonEmpty(parsed.fingerprint) ||
    !nonEmpty(parsed.appVersion) ||
    !record(parsed.keyProtection)
  ) {
    throw new EnrollmentError(
      'STATE_INVALID',
      'État d’enrôlement incomplet ou incompatible.',
    );
  }
  return parsed as unknown as ControlCenterInstallationState;
}

function readToken(options: EnrollInstallationOptions): string {
  if (options.tokenFile && options.tokenFile.trim() !== '') {
    try {
      const token = readFileSync(
        resolve(options.tokenFile.trim()),
        'utf8',
      ).trim();
      if (token !== '') return token;
      throw new Error('empty');
    } catch {
      throw new EnrollmentError(
        'TOKEN_UNREADABLE',
        'Fichier de jeton illisible.',
      );
    }
  }
  const inline = options.token?.trim() ?? '';
  if (inline !== '') return inline;
  const fromEnv =
    (options.env ?? process.env).AUTHORITY_CC_ENROLLMENT_TOKEN?.trim() ?? '';
  if (fromEnv !== '') return fromEnv;
  throw new EnrollmentError(
    'TOKEN_MISSING',
    'Jeton absent : renseigner AUTHORITY_CC_ENROLLMENT_TOKEN ou fournir un fichier protégé.',
  );
}

function machineFingerprint(input: {
  hostname: string;
  platform: string;
  arch: string;
}): string {
  return `cc-${sha256Hex(
    `authority-runtime|${input.platform}|${input.arch}|${input.hostname}`,
  )}`;
}

function assertNoPrivateMaterial(body: unknown): void {
  const text = JSON.stringify(body ?? {});
  if (
    /privateKey|private_key|BEGIN PRIVATE KEY|BEGIN RSA PRIVATE KEY/i.test(text)
  ) {
    throw new EnrollmentError(
      'PRIVATE_KEY_LEAK',
      'La réponse serveur contient un matériel de clé privée ; enrôlement refusé.',
    );
  }
}

function verifyPolicy(policy: unknown, provider: KeyProtectionProvider): void {
  const policyRecord = record(policy);
  if (
    !policyRecord ||
    policyRecord.version !== 1 ||
    policyRecord.keyAlgorithm !== 'ed25519'
  ) {
    throw new EnrollmentError(
      'POLICY_INVALID',
      'Politique client absente ou incompatible.',
    );
  }
  const protection = record(policyRecord.keyProtection);
  const accepted = protection?.acceptedProviders;
  if (
    !protection ||
    protection.requirement !== 'OS_KEYSTORE_OR_TPM' ||
    protection.softwareFallbackAllowed !== false ||
    !Array.isArray(accepted) ||
    !accepted.includes(provider)
  ) {
    throw new EnrollmentError(
      'KEY_PROTECTION_NOT_ACCEPTED',
      `Le coffre ${provider} n’est pas accepté par la politique serveur.`,
    );
  }
  const cache = record(policyRecord.cache);
  if (
    !cache ||
    cache.version !== 1 ||
    cache.atomic !== true ||
    cache.plaintextSecretsAllowed !== false
  ) {
    throw new EnrollmentError(
      'POLICY_INVALID',
      'Politique de cache absente ou non conforme.',
    );
  }
  const enrollment = record(policyRecord.enrollment);
  if (
    !enrollment ||
    enrollment.tokenSingleUse !== true ||
    enrollment.requiresMachineFingerprint !== true ||
    enrollment.publicKeyOnly !== true
  ) {
    throw new EnrollmentError(
      'POLICY_INVALID',
      'Politique d’enrôlement absente ou non conforme.',
    );
  }
}

export interface EnrollInstallationOptions {
  baseUrl: string;
  stateDir: string;
  token?: string;
  tokenFile?: string;
  env?: NodeJS.ProcessEnv;
  appVersion?: string;
  hostname?: string;
  provider?: string | null;
  platform?: NodeJS.Platform;
  arch?: string;
  runner?: CommandRunner;
  fetchImpl?: typeof fetch;
  clock?: () => number;
  timeoutMs?: number;
}

export interface EnrollmentOutcome {
  installationId: string;
  instanceId: string;
  customerId: string;
  edition: string;
  environment: string;
  keyProtection: string;
  fingerprint: string;
  stateDir: string;
}

export async function enrollInstallation(
  options: EnrollInstallationOptions,
): Promise<EnrollmentOutcome> {
  const baseUrl = normalizeControlCenterBaseUrl(options.baseUrl ?? '');
  if (!baseUrl) {
    throw new EnrollmentError('URL_INVALID', 'URL du Control Center invalide.');
  }
  const paths = statePaths(options.stateDir);
  if (existsSync(paths.statePath)) {
    throw new EnrollmentError(
      'STATE_EXISTS',
      'Un état existe déjà dans ce répertoire ; réutiliser ou supprimer explicitement.',
    );
  }
  const token = readToken(options);
  const platform = options.platform ?? process.platform;
  const arch = options.arch ?? process.arch;
  const requested = normalizeProvider(options.provider);
  if (options.provider && !requested) {
    throw new EnrollmentError(
      'KEY_PROTECTION_UNAVAILABLE',
      'Fournisseur de coffre inconnu.',
    );
  }
  const detected = requested
    ? { provider: requested, reason: null }
    : detectProvider({ platform, runner: options.runner });
  const provider = detected.provider;
  if (!provider) {
    throw new EnrollmentError(
      'KEY_PROTECTION_UNAVAILABLE',
      detected.reason ?? 'Coffre OS/TPM indisponible.',
    );
  }
  ensurePrivateDir(paths.directory);
  const generated = generateInstallationKeyPair();
  let keyProtection: ControlCenterInstallationState['keyProtection'] | null =
    null;
  try {
    keyProtection = protectPrivateKey(generated.privateKeyPem, {
      provider,
      stateDir: paths.directory,
      runner: options.runner,
      platform,
    });
    const hostname =
      options.hostname?.trim() && options.hostname.trim() !== ''
        ? options.hostname.trim()
        : osHostname();
    const platformId = `${platform}-${arch}`;
    const appVersion =
      options.appVersion?.trim() && options.appVersion.trim() !== ''
        ? options.appVersion.trim().slice(0, 64)
        : CONTROL_CENTER_DEFAULT_APP_VERSION;
    const requestBody = {
      token,
      machineFingerprint: machineFingerprint({
        hostname,
        platform: platformId,
        arch,
      }),
      publicKey: generated.publicKeySpkiBase64,
      appVersion,
      platform: platformId,
      hostname,
    };
    const fetchImpl = options.fetchImpl ?? fetch;
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/control/v1/installations/enroll`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      });
    } catch (error) {
      throw new EnrollmentError(
        'NETWORK_ERROR',
        `Enrôlement injoignable (${error instanceof Error ? error.name : 'erreur réseau'}).`,
      );
    }
    const text = await response.text().catch(() => '');
    let body: unknown = {};
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = {};
    }
    const bodyRecord = record(body);
    if (response.status !== 201) {
      const code =
        typeof bodyRecord?.code === 'string' ? bodyRecord.code : 'inconnu';
      throw new EnrollmentError(
        'ENROLLMENT_REJECTED',
        `Enrôlement refusé (HTTP ${response.status}, code ${code}).`,
        response.status,
      );
    }
    assertNoPrivateMaterial(body);
    verifyPolicy(bodyRecord?.clientPolicy, provider);
    const installationId = nonEmpty(bodyRecord?.installationId);
    const instanceId = nonEmpty(bodyRecord?.instanceId);
    const client = record(bodyRecord?.client);
    const customerId = nonEmpty(client?.id);
    const edition = nonEmpty(bodyRecord?.edition);
    const environment = nonEmpty(bodyRecord?.environment);
    if (
      !installationId ||
      !instanceId ||
      !customerId ||
      !edition ||
      !environment
    ) {
      throw new EnrollmentError(
        'POLICY_INVALID',
        'Réponse d’enrôlement incomplète.',
      );
    }
    const clock = options.clock ?? Date.now;
    const state: ControlCenterInstallationState = {
      v: CONTROL_CENTER_STATE_VERSION,
      baseUrl,
      installationId,
      instanceId,
      customerId,
      edition,
      environment,
      publicKey: generated.publicKeySpkiBase64,
      appVersion,
      fingerprint:
        keyFingerprint(generated.publicKeySpkiBase64) ?? generated.fingerprint,
      keyProtection,
      enrolledAt: new Date(clock()).toISOString(),
    };
    writePrivateJsonAtomic(paths.statePath, state);
    return {
      installationId,
      instanceId,
      customerId,
      edition,
      environment,
      keyProtection: keyProtection.provider,
      fingerprint: state.fingerprint,
      stateDir: paths.directory,
    };
  } catch (error) {
    destroyProtectedKey(keyProtection, {
      stateDir: paths.directory,
      runner: options.runner,
    });
    if (error instanceof KeyStoreError) {
      throw new EnrollmentError(error.code, error.message);
    }
    throw error;
  }
}
