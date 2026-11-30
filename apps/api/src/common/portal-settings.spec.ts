import {
  defaultPortalSettings,
  mergePortalSettings,
  parsePortalSettings,
} from './portal-settings';

describe('portal-settings', () => {
  it('active tout par défaut quand la valeur est absente ou invalide', () => {
    const settings = parsePortalSettings(null);
    expect(settings.customer.orders).toBe(true);
    expect(settings.employee.bulletins).toBe(true);
    expect(Object.values(settings.customer).every(Boolean)).toBe(true);
    expect(Object.values(settings.employee).every(Boolean)).toBe(true);
  });

  it('relit les booléens stockés et ignore les clés inconnues', () => {
    const settings = parsePortalSettings({
      customer: { orders: false, bogus: false },
      employee: { conges: false, messages: 'yes' },
    });
    expect(settings.customer.orders).toBe(false);
    expect(settings.customer.finance).toBe(true);
    expect(settings.employee.conges).toBe(false);
    expect(settings.employee.messages).toBe(true);
    expect('bogus' in settings.customer).toBe(false);
  });

  it('ignore les valeurs non booléennes au moment de la lecture', () => {
    const settings = parsePortalSettings({
      customer: { claims: 0 },
      employee: { avances: null },
    });
    expect(settings.customer.claims).toBe(true);
    expect(settings.employee.avances).toBe(true);
  });

  it('fusionne un patch partiel sans toucher aux autres clés', () => {
    const next = mergePortalSettings(defaultPortalSettings(), {
      customer: { orders: false },
      employee: { bulletins: false },
    });
    expect(next.customer.orders).toBe(false);
    expect(next.customer.finance).toBe(true);
    expect(next.employee.bulletins).toBe(false);
    expect(next.employee.conges).toBe(true);
  });
});
