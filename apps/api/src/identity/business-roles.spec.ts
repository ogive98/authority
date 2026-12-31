import { isCataloguedPermission } from '../permissions/permission.constants';
import {
  BUSINESS_ROLE_CATALOGUE,
  BUSINESS_ROLE_CODES,
  ROLE_PERMISSION_PACKS,
} from './business-roles';

describe('business role packs', () => {
  it('only references catalogued permission keys', () => {
    for (const role of BUSINESS_ROLE_CODES) {
      for (const key of ROLE_PERMISSION_PACKS[role]) {
        expect(isCataloguedPermission(key)).toBe(true);
      }
    }
  });

  it('has no duplicate key inside a pack', () => {
    for (const role of BUSINESS_ROLE_CODES) {
      const keys = ROLE_PERMISSION_PACKS[role];
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('describes every business role', () => {
    expect(BUSINESS_ROLE_CATALOGUE.map((r) => r.code)).toEqual([
      ...BUSINESS_ROLE_CODES,
    ]);
  });

  it('grants admin every module hub permission (D334)', () => {
    for (const key of [
      'forge.read',
      'forge.write',
      'forge.approve',
      'analytics.read',
      'bom.read',
      'bom.write',
      'bom.activate',
      'costing.read',
      'costing.run',
    ]) {
      expect(ROLE_PERMISSION_PACKS.admin).toContain(key);
    }
  });

  it('opens the order cycle wizard to admin and accountant (D336)', () => {
    expect(ROLE_PERMISSION_PACKS.admin).toContain('sales.order.wizard');
    expect(ROLE_PERMISSION_PACKS.accountant).toContain('sales.order.wizard');
    expect(ROLE_PERMISSION_PACKS.operator).not.toContain('sales.order.wizard');
    expect(ROLE_PERMISSION_PACKS.employee).not.toContain('sales.order.wizard');
  });
});
