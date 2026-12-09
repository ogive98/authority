import { ForbiddenException } from '@nestjs/common';
import type { IamUser } from '@prisma/client';
import { AttendanceController } from './attendance.controller';
import type { AttendanceService } from './attendance.service';
import type { PermissionService } from '../permissions/permission.service';

describe('AttendanceController — attendance.self scope', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const userId = '22222222-2222-2222-2222-222222222222';
  const ownId = '33333333-3333-3333-3333-333333333333';
  const otherId = '44444444-4444-4444-4444-444444444444';
  const user = { id: userId } as IamUser;
  const tenancy = { companyId, siteId: null } as never;

  function build(grants: string[], linkedEmployeeId: string | null = ownId) {
    const attendance = {
      getCalendar: jest.fn().mockResolvedValue([]),
      listAbsences: jest.fn().mockResolvedValue([]),
      resolveOwnEmployeeId: jest.fn().mockResolvedValue(linkedEmployeeId),
    };
    const permissions = {
      evaluate: jest.fn(async (_userId: string, key: string) =>
        grants.includes(key),
      ),
    };
    const controller = new AttendanceController(
      attendance as unknown as AttendanceService,
      permissions as unknown as PermissionService,
    );
    return { controller, attendance };
  }

  it('un droit attendance.self ouvre le calendrier de son propre employé', async () => {
    const { controller, attendance } = build(['attendance.self']);

    await controller.calendar(user, tenancy, {
      employeeId: ownId,
    });

    expect(attendance.resolveOwnEmployeeId).toHaveBeenCalledWith(
      companyId,
      userId,
    );
    expect(attendance.getCalendar).toHaveBeenCalledWith(companyId, {
      employeeId: ownId,
      from: undefined,
      to: undefined,
    });
  });

  it("refuse le calendrier d'un autre employé avec attendance.self seul", async () => {
    const { controller, attendance } = build(['attendance.self']);

    await expect(
      controller.calendar(user, tenancy, { employeeId: otherId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(attendance.getCalendar).not.toHaveBeenCalled();
  });

  it('liste les absences du seul employé lié au compte self', async () => {
    const { controller, attendance } = build(['attendance.self']);

    await controller.listAbsences(user, tenancy, {});

    expect(attendance.listAbsences).toHaveBeenCalledWith(companyId, {
      status: undefined,
      employeeId: ownId,
    });
  });

  it('refuse la liste des absences sans fiche employé liée', async () => {
    const { controller, attendance } = build(['attendance.self'], null);

    await expect(
      controller.listAbsences(user, tenancy, {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(attendance.listAbsences).not.toHaveBeenCalled();
  });

  it('un gestionnaire garde le filtre employé demandé', async () => {
    const { controller, attendance } = build(['attendance.manage']);

    await controller.listAbsences(user, tenancy, { employeeId: otherId });

    expect(attendance.listAbsences).toHaveBeenCalledWith(companyId, {
      status: undefined,
      employeeId: otherId,
    });
    expect(attendance.resolveOwnEmployeeId).not.toHaveBeenCalled();
  });
});
