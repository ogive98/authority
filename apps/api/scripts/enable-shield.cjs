const {
  PrismaClient,
  ModModuleStatus,
  IamGrantSubject,
  IamGrantEffect,
  IamLifecycleStatus,
} = require('@prisma/client');

const p = new PrismaClient();

const PERMS = [
  'shield.read',
  'shield.manage',
  'shield.audit',
  'shield.backup',
  'shield.repair',
  'shield.health',
];
const ROLES = ['admin'];

async function upsertGrant(params) {
  const existing = await p.iamGrant.findFirst({
    where: {
      permissionKey: params.permissionKey,
      subjectType: params.subjectType,
      subjectId: params.subjectId,
      companyId: params.companyId ?? null,
      effect: params.effect ?? IamGrantEffect.ALLOW,
    },
  });
  if (existing) {
    await p.iamGrant.update({
      where: { id: existing.id },
      data: { status: IamLifecycleStatus.ACTIVE },
    });
    return false;
  }
  await p.iamGrant.create({
    data: {
      permissionKey: params.permissionKey,
      subjectType: params.subjectType,
      subjectId: params.subjectId,
      companyId: params.companyId,
      effect: params.effect ?? IamGrantEffect.ALLOW,
      status: IamLifecycleStatus.ACTIVE,
    },
  });
  return true;
}

(async () => {
  const companies = await p.orgCompany.findMany({
    where: { deletedAt: null },
    select: { id: true, code: true },
  });

  let created = 0;
  for (const company of companies) {
    await p.modModuleState.upsert({
      where: {
        companyId_moduleKey: { companyId: company.id, moduleKey: 'shield' },
      },
      update: { status: ModModuleStatus.ENABLED },
      create: {
        companyId: company.id,
        moduleKey: 'shield',
        status: ModModuleStatus.ENABLED,
      },
    });
    console.log('ENABLED shield for', company.code);

    for (const role of ROLES) {
      for (const permissionKey of PERMS) {
        const inserted = await upsertGrant({
          permissionKey,
          subjectType: IamGrantSubject.ROLE,
          subjectId: role,
          companyId: company.id,
        });
        if (inserted) created += 1;
      }
    }
  }

  const states = await p.modModuleState.findMany({
    where: { moduleKey: 'shield' },
    select: { status: true },
  });
  console.log(
    `shield grants created: ${created}; module states: ${states
      .map((s) => s.status)
      .join(',') || 'none'}`,
  );

  await p.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await p.$disconnect();
  process.exit(1);
});
