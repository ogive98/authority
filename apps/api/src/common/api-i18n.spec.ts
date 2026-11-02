import { resolveApiLocale, translateApiMessage } from './api-i18n';
import { localizeNotification } from '../notifications/notifications.i18n';

describe('API i18n', () => {
  it('resolves the locale from the header, then the cookie', () => {
    const header = { headers: { 'x-authority-locale': 'it' } } as never;
    const cookie = {
      headers: {},
      cookies: { authority_locale: 'it' },
    } as never;
    expect(resolveApiLocale(header)).toBe('it');
    expect(resolveApiLocale(cookie)).toBe('it');
    expect(resolveApiLocale({ headers: {} } as never)).toBe('fr');
  });

  it('translates exact and class-validator messages, keeping French on demand', () => {
    expect(translateApiMessage('Facture introuvable.', 'it')).toBe(
      'Fattura non trovata.',
    );
    expect(translateApiMessage('email must be an email', 'it')).toBe(
      "email deve essere un'email",
    );
    expect(translateApiMessage('Facture introuvable.', 'fr')).toBe(
      'Facture introuvable.',
    );
  });

  it('rewrites stored notification templates for Italian readers', () => {
    const item = localizeNotification(
      {
        title: 'Promesse D-12 échue',
        body: 'C-1 · ACME — 12.500 TND · échéance 2026-11-01 (PENDING).',
      },
      'it',
    );
    expect(item.title).toBe('Promessa D-12 scaduta');
    expect(item.body).toBe(
      'C-1 · ACME — 12.500 TND · scadenza 2026-11-01 (PENDING).',
    );
  });
});
