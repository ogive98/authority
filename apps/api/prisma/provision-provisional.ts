/**
 * Crée (ou rafraîchit) le compte ERP provisoire d'une installation AUTHORITY.
 * Le compte porte un budget de jours (3 par défaut) géré par l'horloge interne
 * AUTHORITY : le compte à rebours démarre à la première connexion et n'est pas
 * lié à l'horloge du PC (voir ProvisionalClockService).
 *
 * Usage (depuis apps/api ou la racine) :
 *   npm run provision:provisional -w api
 *
 * Variables facultatives :
 *   AUTHORITY_ENV_FILE            .env de l'installation ciblée
 *   AUTHORITY_PROVISIONAL_EMAIL   provisoire@authority.local
 *   AUTHORITY_PROVISIONAL_USERNAME provisoire
 *   AUTHORITY_PROVISIONAL_PASSWORD mot de passe imposé (sinon généré)
 *   AUTHORITY_PROVISIONAL_DAYS    durée de validité, 3 par défaut
 *   AUTHORITY_PROVISIONAL_COMPANY code société, DEMO par défaut
 *   AUTHORITY_PROVISIONAL_ROLE    rôle société, admin par défaut
 *   AUTHORITY_PROVISIONAL_OUT     fichier local où écrire les identifiants
 *                                 (jamais dans le dépôt)
 */
import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import * as argon2 from 'argon2';
import {
  IamGrantEffect,
  IamGrantSubject,
  IamLifecycleStatus,
  PrismaClient,
} from '@prisma/client';
import { passwordPolicyError } from '../src/identity/password-policy';

const ENV_FILE_OVERRIDE = process.env.AUTHORITY_ENV_FILE?.trim();
config({
  path: ENV_FILE_OVERRIDE || resolve(__dirname, '../../../.env'),
  override: Boolean(ENV_FILE_OVERRIDE),
});

const prisma = new PrismaClient();

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/;

function generatedPassword(): string {
  // 4 classes garanties + 20 caractères aléatoires.
  return `Aa1!${randomBytes(15).toString('base64url')}`;
}

async function main() {
  const email =
    process.env.AUTHORITY_PROVISIONAL_EMAIL?.trim().toLowerCase() ||
    'provisoire@authority.local';
  const username =
    process.env.AUTHORITY_PROVISIONAL_USERNAME?.trim().toLowerCase() ||
    'provisoire';
  if (!USERNAME_PATTERN.test(username)) {
    throw new Error(
      'Identifiant invalide : 3 à 64 caractères, lettres/chiffres/._- (sans espace ni @).',
    );
  }

  const days = Number(process.env.AUTHORITY_PROVISIONAL_DAYS ?? '3');
  if (!Number.isFinite(days) || days <= 0 || days > 30) {
    throw new Error('AUTHORITY_PROVISIONAL_DAYS doit être entre 1 et 30.');
  }

  const companyCode =
    process.env.AUTHORITY_PROVISIONAL_COMPANY?.trim().toUpperCase() || 'DEMO';
  const roleCode =
    process.env.AUTHORITY_PROVISIONAL_ROLE?.trim() || 'admin';

  const company = await prisma.orgCompany.findUnique({
    where: { code: companyCode },
    select: { id: true, code: true },
  });
  if (!company) {
    throw new Error(`Société « ${companyCode} » introuvable dans cette base.`);
  }

  const passwordEnv = process.env.AUTHORITY_PROVISIONAL_PASSWORD?.trim();
  const password = passwordEnv || generatedPassword();
  const policyError = passwordPolicyError(password, {
    identifiers: [email, username, 'Compte provisoire'],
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
  const durationMs = BigInt(Math.round(days * 24 * 60 * 60 * 1000));

  const user = await prisma.iamUser.upsert({
    where: { email },
    update: {
      username,
      passwordHash,
      displayName: 'Compte provisoire',
      status: 'ACTIVE',
      expiresAt: null,
      provisionalStartedAt: null,
      provisionalDurationMs: durationMs,
      provisionalRemainingMs: durationMs,
      provisionalLastTickAt: null,
      provisionalLastUptimeMs: null,
      mustChangePassword: false,
      deletedAt: null,
      version: { increment: 1 },
    },
    create: {
      email,
      username,
      passwordHash,
      displayName: 'Compte provisoire',
      status: 'ACTIVE',
      expiresAt: null,
      provisionalDurationMs: durationMs,
      provisionalRemainingMs: durationMs,
    },
  });

  await prisma.orgUserAssignment.upsert({
    where: {
      companyId_userId: { companyId: company.id, userId: user.id },
    },
    update: { roleCode, deletedAt: null },
    create: { companyId: company.id, userId: user.id, roleCode },
  });

  // Sans ces droits USER, /api/v1/identity/me répond 403 après rattachement.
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

  const lines = [
    'AUTHORITY — accès provisoire',
    '',
    `Identifiant : ${username}`,
    `E-mail      : ${email}`,
    `Mot de passe: ${password}`,
    `Société     : ${company.code} (${roleCode})`,
    `Durée       : ${days} jour(s) à compter de la première connexion`,
    '',
    'Le compte à rebours interne démarre à la première connexion (horloge',
    "interne AUTHORITY, indépendante de l'heure du PC).",
    'Connectez-vous, puis créez un compte ERP permanent dans Utilisateurs.',
    "Ce mot de passe n'est affiché qu'une fois : conservez ce fichier hors ligne.",
    '',
  ];

  console.log('');
  console.log('Compte ERP provisoire provisionné.');
  console.log(`  Identifiant : ${username}`);
  console.log(`  E-mail      : ${email}`);
  console.log(`  Mot de passe: ${password}`);
  console.log(`  Société     : ${company.code} (${roleCode})`);
  console.log(
    `  Durée       : ${days} jour(s), compte à rebours au premier login`,
  );
  console.log('');

  const outPath = process.env.AUTHORITY_PROVISIONAL_OUT?.trim();
  if (outPath) {
    writeFileSync(outPath, lines.join('\r\n'), {
      encoding: 'utf8',
      mode: 0o600,
    });
    console.log(`Identifiants écrits dans : ${outPath}`);
    console.log('');
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      `Échec du provisionnement : ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
