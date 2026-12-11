/**
 * Provisionne (ou met à jour) le compte Super Admin d'une installation
 * AUTHORITY existante — sans jamais écrire d'identifiant en clair dans le
 * dépôt ni dans un fichier.
 *
 * Usage (depuis apps/api, ou via la racine) :
 *   npm run provision:super-admin -w api
 *
 * Variables facultatives (sinon invite interactive, mot de passe masqué) :
 *   AUTHORITY_SUPER_ADMIN_USERNAME, AUTHORITY_SUPER_ADMIN_EMAIL,
 *   AUTHORITY_SUPER_ADMIN_PASSWORD, AUTHORITY_SUPER_ADMIN_TOTP_SECRET,
 *   AUTHORITY_SUPER_ADMIN_DISPLAY_NAME
 *
 * Pour une installation desktop, pointez AUTHORITY_ENV_FILE vers son .env
 * (%APPDATA%\authority-desktop\.env) : DATABASE_URL et la clé MFA de cette
 * installation remplacent alors celles du dépôt.
 */
import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import * as argon2 from 'argon2';
import {
  IamGrantEffect,
  IamGrantSubject,
  IamLifecycleStatus,
  IamMfaPurpose,
  PrismaClient,
} from '@prisma/client';
import { passwordPolicyError } from '../src/identity/password-policy';
import { encryptMfaSecret } from '../src/super-admin/mfa-crypto';
import {
  generateRecoveryBatch,
  RECOVERY_CODE_COUNT,
} from '../src/super-admin/recovery-codes';

const ENV_FILE_OVERRIDE = process.env.AUTHORITY_ENV_FILE?.trim();
config({
  path: ENV_FILE_OVERRIDE || resolve(__dirname, '../../../.env'),
  // Un .env d'installation explicite doit primer sur celui du dépôt.
  override: Boolean(ENV_FILE_OVERRIDE),
});

const prisma = new PrismaClient();
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/;

function generateTotpSecret(): string {
  const bytes = randomBytes(16);
  let secret = '';
  for (const byte of bytes) secret += BASE32_ALPHABET[byte % 32];
  return secret;
}

// Une seule interface readline pour toutes les invites : en recréer une
// après close() casse l'affichage sur console TTY (invite muette + blocage).
let rl: ReturnType<typeof createInterface> | null = null;
function getRl(): ReturnType<typeof createInterface> {
  if (!rl) {
    rl = createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
  }
  return rl;
}

function closeRl(): void {
  rl?.close();
  rl = null;
}

function ask(question: string): Promise<string> {
  return new Promise((resolveAnswer) => {
    getRl().question(question, (answer) => resolveAnswer(answer));
  });
}

function askHidden(question: string): Promise<string> {
  return new Promise((resolveAnswer) => {
    const iface = getRl();
    const mutable = iface as unknown as {
      _writeToOutput: (text: string) => void;
    };
    const show = mutable._writeToOutput.bind(iface);
    // Affiche la question, masque la frappe et l'écho du retour ligne.
    mutable._writeToOutput = (text: string) => {
      if (text === question) show(text);
    };
    iface.question(question, (answer) => {
      mutable._writeToOutput = show;
      process.stdout.write('\n');
      resolveAnswer(answer);
    });
  });
}

function required(value: string, label: string): string {
  if (!value.trim()) throw new Error(`${label} est requis.`);
  return value.trim();
}

async function main() {
  let username =
    process.env.AUTHORITY_SUPER_ADMIN_USERNAME?.trim().toLowerCase() ?? '';
  if (!username) {
    username = (await ask('Identifiant super-admin (ex. clientpassager) : '))
      .trim()
      .toLowerCase();
  }
  if (!USERNAME_PATTERN.test(username)) {
    throw new Error(
      'Identifiant invalide : 3 à 64 caractères, lettres/chiffres/._- (sans espace ni @).',
    );
  }

  // Même e-mail par défaut que le seed : si un compte super-admin a déjà été
  // créé au premier démarrage, le provisionnement met à jour CE compte au lieu
  // d'en créer un second.
  const email =
    process.env.AUTHORITY_SUPER_ADMIN_EMAIL?.trim().toLowerCase() ||
    'superadmin@authority.local';
  const displayName =
    process.env.AUTHORITY_SUPER_ADMIN_DISPLAY_NAME?.trim() || 'Super Admin';

  let password = process.env.AUTHORITY_SUPER_ADMIN_PASSWORD?.trim() ?? '';
  if (!password) {
    password = await askHidden('Mot de passe super-admin : ');
    const confirmation = await askHidden('Confirmer le mot de passe : ');
    if (password !== confirmation) {
      throw new Error('Les deux saisies diffèrent.');
    }
  }
  password = required(password, 'Le mot de passe');

  const policyError = passwordPolicyError(password, {
    identifiers: [username, email, displayName],
  });
  if (policyError) throw new Error(policyError);

  const clash = await prisma.iamUser.findFirst({
    where: { username, NOT: { email } },
    select: { email: true },
  });
  if (clash) {
    throw new Error(
      `L'identifiant « ${username} » est déjà utilisé par ${clash.email}.`,
    );
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
  });

  const user = await prisma.iamUser.upsert({
    where: { email },
    update: {
      username,
      passwordHash,
      displayName,
      status: 'ACTIVE',
      mfaEnabled: true,
      deletedAt: null,
      version: { increment: 1 },
    },
    create: {
      email,
      username,
      passwordHash,
      displayName,
      status: 'ACTIVE',
      mfaEnabled: true,
    },
  });

  await prisma.iamSuperAdminMembership.upsert({
    where: { userId: user.id },
    update: { status: IamLifecycleStatus.ACTIVE },
    create: { userId: user.id, status: IamLifecycleStatus.ACTIVE },
  });

  // Parité avec la création de comptes en admin : sans ces deux droits USER,
  // /api/v1/identity/me répond 403 après rattachement à une société.
  for (const permissionKey of [
    'identity.self.read',
    'identity.session.revoke',
  ]) {
    const existing = await prisma.iamGrant.findFirst({
      where: {
        subjectType: IamGrantSubject.USER,
        subjectId: user.id,
        permissionKey,
        status: IamLifecycleStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (!existing) {
      await prisma.iamGrant.create({
        data: {
          permissionKey,
          effect: IamGrantEffect.ALLOW,
          subjectType: IamGrantSubject.USER,
          subjectId: user.id,
        },
      });
    }
  }

  const device = await prisma.iamMfaDevice.findFirst({
    where: {
      userId: user.id,
      purpose: IamMfaPurpose.SUPER_ADMIN,
      status: IamLifecycleStatus.ACTIVE,
    },
  });

  let otpauthUri: string | null = null;
  const envSecret = process.env.AUTHORITY_SUPER_ADMIN_TOTP_SECRET?.trim();
  if (envSecret) {
    const data = {
      secretEnc: encryptMfaSecret(envSecret),
      status: IamLifecycleStatus.ACTIVE,
    };
    if (device) {
      await prisma.iamMfaDevice.update({ where: { id: device.id }, data });
    } else {
      await prisma.iamMfaDevice.create({
        data: { userId: user.id, purpose: IamMfaPurpose.SUPER_ADMIN, ...data },
      });
    }
  } else if (!device) {
    const secret = generateTotpSecret();
    await prisma.iamMfaDevice.create({
      data: {
        userId: user.id,
        purpose: IamMfaPurpose.SUPER_ADMIN,
        secretEnc: encryptMfaSecret(secret),
        status: IamLifecycleStatus.ACTIVE,
      },
    });
    otpauthUri = `otpauth://totp/AUTHORITY:${encodeURIComponent(email)}?secret=${secret}&issuer=AUTHORITY`;
  }

  console.log('');
  console.log('Super-admin provisionné sur cette installation.');
  console.log(`  Identifiant : ${username}`);
  console.log(`  E-mail      : ${email}`);
  console.log(`  URL         : /super-admin/login`);
  console.log(
    `  MFA         : ${otpauthUri ? 'nouveau secret TOTP (affiché une seule fois)' : 'périphérique existant conservé'}`,
  );
  if (otpauthUri) {
    console.log(`  otpauth     : ${otpauthUri}`);
  }

  // Les clés de secours ne sont régénérées que si aucune série active
  // n'existe (ou sur demande explicite) : un simple reset de mot de passe
  // ne doit pas invalider des clés déjà rangées hors ligne.
  const unusedCodes = await prisma.iamRecoveryCode.count({
    where: { userId: user.id, usedAt: null },
  });
  const rotateRecovery =
    process.env.AUTHORITY_SUPER_ADMIN_ROTATE_RECOVERY?.trim() === 'true';
  let recoveryCodes: string[] = [];
  if (rotateRecovery || unusedCodes !== RECOVERY_CODE_COUNT) {
    const batch = await generateRecoveryBatch();
    await prisma.$transaction([
      prisma.iamRecoveryCode.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.iamRecoveryCode.createMany({
        data: batch.hashes.map((codeHash, index) => ({
          userId: user.id,
          batchId: batch.batchId,
          position: index + 1,
          codeHash,
        })),
      }),
    ]);
    recoveryCodes = batch.codes;
  }
  console.log(
    `  Clés        : ${recoveryCodes.length > 0 ? 'nouvelles clés de secours (affichées une seule fois)' : 'série existante conservée'}`,
  );
  recoveryCodes.forEach((code, index) => {
    console.log(`    ${index + 1}. ${code}`);
  });
  console.log('');

  const outPath = process.env.AUTHORITY_SUPER_ADMIN_OUT?.trim();
  if (outPath) {
    const lines = [
      'AUTHORITY — accès Super Admin',
      '',
      `Identifiant : ${username}`,
      `E-mail      : ${email}`,
      `URL         : /super-admin/login`,
    ];
    if (otpauthUri) {
      lines.push(`otpauth     : ${otpauthUri}`);
    }
    if (recoveryCodes.length > 0) {
      lines.push('', 'Clés de secours (à usage unique) :');
      recoveryCodes.forEach((code, index) => {
        lines.push(`  ${index + 1}. ${code}`);
      });
    }
    lines.push(
      '',
      "Ces secrets sont propres à cette installation et ne sont affichés qu'une fois.",
      '',
    );
    writeFileSync(outPath, lines.join('\r\n'), {
      encoding: 'utf8',
      mode: 0o600,
    });
    console.log(`Secrets écrits dans : ${outPath}`);
    console.log('');
  }

  closeRl();
}

main()
  .catch((error: unknown) => {
    closeRl();
    console.error(
      `Échec du provisionnement : ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
