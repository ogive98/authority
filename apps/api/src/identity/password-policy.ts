import { IDENTITY_DEFAULTS } from './identity.constants';

export const PASSWORD_MAX_LENGTH = 128;

/**
 * Vérifie la robustesse d'un mot de passe avant hachage.
 * Le minimum reste configurable par société ; le plancher global est
 * IDENTITY_DEFAULTS.passwordMinLength (8).
 */
export interface PasswordPolicyContext {
  /** Minimum imposé par la société (préférences), 8 par défaut. */
  minLength?: number;
  /** Identifiants du compte (e-mail, username, nom) interdits dans le mot de passe. */
  identifiers?: Array<string | null | undefined>;
}

/**
 * Mots de passe les plus courants / issus de fuites. Couvre les variantes
 * usuelles FR/IT/EN saisies en minuscules.
 */
const COMMON_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '12345',
  '111111',
  '000000',
  '121212',
  '654321',
  'password',
  'password1',
  'password123',
  'passw0rd',
  'p@ssw0rd',
  'pass1234',
  'motdepasse',
  'motdepasse1',
  'motdepasse123',
  'azerty',
  'azerty123',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  'abc123',
  'abcd1234',
  'admin',
  'admin123',
  'administrator',
  'root',
  'toor',
  'letmein',
  'welcome',
  'welcome1',
  'welcome123',
  'iloveyou',
  'monkey',
  'dragon',
  'sunshine',
  'princess',
  'football',
  'baseball',
  'superman',
  'batman',
  'trustno1',
  'master',
  'shadow',
  'michael',
  'jennifer',
  'login',
  'login123',
  'default',
  'changeme',
  'secret',
  'secret123',
  'user',
  'user123',
  'test',
  'test123',
  'demo',
  'demo123',
  'temp123',
  'italia',
  'italia123',
  'ciao',
  'ciaociao',
  'napoli',
  'juventus',
  'milan',
  'roma',
  'amore',
  'sole',
  'sole123',
  'tunisie',
  'tunisia',
  'tunis123',
  'tunisie123',
  'tunisia123',
  'france',
  'france123',
  'paris',
  'marseille',
  'bonjour',
  'bonjour123',
  'salut',
  'salut123',
  'fromage',
  'fromage123',
  'fattorie',
  'covelli',
]);

const SIMPLE_SEQUENCES =
  /(012345|123456|234567|345678|456789|567890|abcdef|qwerty|azerty)/;

export function passwordPolicyError(
  password: string,
  ctx: PasswordPolicyContext = {},
): string | null {
  const value = password.trim();
  const minLength = Math.max(
    IDENTITY_DEFAULTS.passwordMinLength,
    ctx.minLength ?? IDENTITY_DEFAULTS.passwordMinLength,
  );

  if (value.length < minLength) {
    return `Le mot de passe doit faire au moins ${minLength} caractères.`;
  }
  if (value.length > PASSWORD_MAX_LENGTH) {
    return `Le mot de passe ne peut pas dépasser ${PASSWORD_MAX_LENGTH} caractères.`;
  }

  const normalized = value.toLowerCase();
  // « Password123! » → « password123 » : la ponctuation finale ne sauve pas
  // un mot de passe de la liste des plus courants.
  const compact = normalized.replace(/[^a-z0-9]/g, '');

  if (COMMON_PASSWORDS.has(normalized) || COMMON_PASSWORDS.has(compact)) {
    return 'Ce mot de passe est trop courant. Choisissez-en un autre.';
  }
  if (/^(.)\1+$/.test(value)) {
    return 'Le mot de passe est trop simple (caractère unique répété).';
  }

  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) =>
    re.test(value),
  ).length;
  if (classes < 3) {
    return 'Le mot de passe doit mélanger au moins trois types de caractères (minuscules, majuscules, chiffres, symboles).';
  }

  if (SIMPLE_SEQUENCES.test(normalized)) {
    return 'Le mot de passe contient une suite de caractères trop simple.';
  }

  for (const raw of ctx.identifiers ?? []) {
    const id = raw?.trim().toLowerCase();
    if (!id || id.length < 4) continue;
    const bare = id.includes('@') ? (id.split('@')[0] ?? id) : id;
    if (bare.length >= 4 && normalized.includes(bare)) {
      return 'Le mot de passe ne doit pas contenir votre identifiant ou votre nom.';
    }
  }

  return null;
}
