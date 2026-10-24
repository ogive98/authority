const {
  PrismaClient,
  IamGrantSubject,
  IamGrantEffect,
  IamLifecycleStatus,
} = require('@prisma/client');

const p = new PrismaClient();

const PERMISSION_KEY = 'sales.order.wizard';
const ROLES = ['admin', 'accountant'];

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
    return 'reactivated';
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
  return 'created';
}

(async () => {
  const companies = await p.orgCompany.findMany({
    where: { deletedAt: null },
    select: { id: true, code: true },
  });

  let touched = 0;
  for (const c of companies) {
    for (const role of ROLES) {
      const outcome = await upsertGrant({
        permissionKey: PERMISSION_KEY,
        subjectType: IamGrantSubject.ROLE,
        subjectId: role,
        companyId: c.id,
      });
      touched += 1;
      console.log(`${outcome} ${PERMISSION_KEY} → role:${role} @ ${c.code}`);
    }
  }

  const granted = await p.iamGrant.count({
    where: {
      permissionKey: PERMISSION_KEY,
      subjectType: IamGrantSubject.ROLE,
      effect: IamGrantEffect.ALLOW,
      status: IamLifecycleStatus.ACTIVE,
    },
  });
  console.log(
    `Done. ${touched} upsert(s) on ${companies.length} company(ies) — ${granted} active role grant(s) for ${PERMISSION_KEY}`,
  );
  await p.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await p.$disconnect();
  process.exit(1);
});
