/**
 * Enable every catalogued module still DISABLED for one company (dependency order).
 * Guarded: prints the plan unless --apply is passed; targets a single --company CODE.
 *
 * Usage (from apps/api):
 *   node scripts/enable-all-modules.cjs --company DEMO --apply
 */
const { PrismaClient, ModModuleStatus } = require('@prisma/client');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const companyIdx = args.indexOf('--company');
const companyCode = companyIdx >= 0 ? args[companyIdx + 1] : null;
if (!companyCode) {
  console.error('Refusing: pass --company <CODE> (and --apply to write).');
  process.exit(2);
}

const ORDER = [
  'master_data',
  'customers',
  'inventory',
  'sales',
  'production',
  'payroll',
];

const p = new PrismaClient();

(async () => {
  const company = await p.orgCompany.findFirst({
    where: { code: companyCode, deletedAt: null },
    select: { id: true, code: true },
  });
  if (!company) {
    console.error('Company not found:', companyCode);
    process.exit(2);
  }
  const rows = await p.modModuleState.findMany({
    where: { companyId: company.id },
    select: { moduleKey: true, status: true },
  });
  const disabled = rows
    .filter((r) => r.status !== ModModuleStatus.ENABLED)
    .map((r) => r.moduleKey);
  const ordered = [
    ...ORDER.filter((k) => disabled.includes(k)),
    ...disabled.filter((k) => !ORDER.includes(k)).sort(),
  ];
  console.log(
    'company',
    company.code,
    'disabled',
    disabled.length,
    JSON.stringify(ordered),
  );
  if (!apply) {
    console.log('dry-run: nothing written (pass --apply to enable).');
    return;
  }
  for (const moduleKey of ordered) {
    await p.modModuleState.upsert({
      where: { companyId_moduleKey: { companyId: company.id, moduleKey } },
      update: { status: ModModuleStatus.ENABLED, version: { increment: 1 } },
      create: { companyId: company.id, moduleKey, status: ModModuleStatus.ENABLED },
    });
    console.log('ENABLED', moduleKey);
  }
  const after = await p.modModuleState.findMany({
    where: { companyId: company.id },
    select: { moduleKey: true, status: true },
  });
  const still = after.filter((r) => r.status !== ModModuleStatus.ENABLED);
  console.log(
    'done: enabled',
    after.length - still.length,
    '/',
    after.length,
    still.length ? 'still disabled: ' + still.map((r) => r.moduleKey).join(',') : '',
  );
})()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => p.$disconnect());
