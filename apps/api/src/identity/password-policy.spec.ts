import { passwordPolicyError } from './password-policy';

describe('passwordPolicyError', () => {
  it('accepte les mots de passe des comptes seedés', () => {
    for (const password of [
      'DemoPass123!',
      'LimitedPass123!',
      'AccountantPass123!',
      'PortalPass123!',
      'SuperAdminPass123!',
    ]) {
      expect(passwordPolicyError(password)).toBeNull();
    }
  });

  it('accepte un mot de passe long et varié', () => {
    expect(
      passwordPolicyError('Haithem112_varaderor1', {
        identifiers: ['clientpassager', 'clientpassager@authority.local'],
      }),
    ).toBeNull();
  });

  it('refuse sous la longueur minimale', () => {
    expect(passwordPolicyError('Ab1!')).toBe(
      'Le mot de passe doit faire au moins 8 caractères.',
    );
  });

  it('respecte le minimum imposé par la société', () => {
    expect(passwordPolicyError('Abcdef1!', { minLength: 16 })).toBe(
      'Le mot de passe doit faire au moins 16 caractères.',
    );
  });

  it('refuse les mots de passe courants', () => {
    expect(passwordPolicyError('Password123!')).not.toBeNull();
    expect(passwordPolicyError('password')).not.toBeNull();
    expect(passwordPolicyError('Azerty123')).not.toBeNull();
    expect(passwordPolicyError('MotDePasse1')).not.toBeNull();
  });

  it('exige au moins trois classes de caractères', () => {
    expect(passwordPolicyError('aaaaaaaa')).toBe(
      'Le mot de passe est trop simple (caractère unique répété).',
    );
    expect(passwordPolicyError('abcdefgh')).toBe(
      'Le mot de passe doit mélanger au moins trois types de caractères (minuscules, majuscules, chiffres, symboles).',
    );
    expect(passwordPolicyError('abcdEFGH')).toBe(
      'Le mot de passe doit mélanger au moins trois types de caractères (minuscules, majuscules, chiffres, symboles).',
    );
  });

  it("refuse les suites simples et l'identifiant du compte", () => {
    expect(passwordPolicyError('Xx123456Yy!')).not.toBeNull();
    expect(
      passwordPolicyError('Clientpassager1!', {
        identifiers: ['clientpassager'],
      }),
    ).toBe(
      "Le mot de passe ne doit pas contenir votre identifiant ou votre nom.",
    );
    expect(
      passwordPolicyError('Superadmin2026!', {
        identifiers: ['superadmin@authority.local'],
      }),
    ).not.toBeNull();
  });

  it('refuse les mots de passe trop longs', () => {
    expect(passwordPolicyError(`${'Aa1!'.repeat(40)}`)).toBe(
      'Le mot de passe ne peut pas dépasser 128 caractères.',
    );
  });
});
