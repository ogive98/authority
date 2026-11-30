import { isCataloguedPermission } from '../../../permissions/permission.constants';
import {
  BUSINESS_MODULE_KEYS,
  KERNEL_MODULE_KEYS,
} from '../../modules.constants';
import { payrollManifest } from './payroll.manifest';

describe('payroll manifest', () => {
  it('declares payroll capabilities with catalogued permissions', () => {
    expect(payrollManifest.capabilities.length).toBeGreaterThan(0);
    for (const capability of payrollManifest.capabilities) {
      expect(capability.key.startsWith('payroll.')).toBe(true);
      expect(capability.moduleId).toBe('payroll');
      const permissionKey = capability.permissionKey;
      expect(permissionKey).toBeDefined();
      expect(isCataloguedPermission(permissionKey ?? '')).toBe(true);
    }
  });

  it('publishes the full payroll permission set', () => {
    expect(payrollManifest.permissions).toEqual([
      'payroll.read',
      'payroll.write',
      'payroll.export',
      'payroll.post',
    ]);
  });

  it('depends only on catalogued modules', () => {
    const moduleKeys = new Set<string>([
      ...KERNEL_MODULE_KEYS,
      ...BUSINESS_MODULE_KEYS,
    ]);
    for (const dependency of payrollManifest.dependencies ?? []) {
      expect(moduleKeys.has(dependency)).toBe(true);
    }
  });
});
