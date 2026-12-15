import { IamLifecycleStatus, IamUserStatus } from '@prisma/client';
import { ProvisionalClockService } from './provisional-clock.service';

const DAY = 24 * 60 * 60 * 1000;

type UserRow = {
  id: string;
  status: IamUserStatus;
  expiresAt: Date | null;
  provisionalStartedAt: Date | null;
  provisionalDurationMs: bigint | null;
  provisionalRemainingMs: bigint | null;
  provisionalLastTickAt: Date | null;
  provisionalLastUptimeMs: bigint | null;
};

describe('ProvisionalClockService', () => {
  let prisma: {
    iamUser: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
    iamSession: { updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let service: ProvisionalClockService;
  let current: UserRow;
  let uptime: number;
  let wall: number;

  function makeUser(patch: Partial<UserRow> = {}): UserRow {
    return {
      id: 'user-1',
      status: IamUserStatus.ACTIVE,
      expiresAt: null,
      provisionalStartedAt: null,
      provisionalDurationMs: BigInt(3 * DAY),
      provisionalRemainingMs: BigInt(3 * DAY),
      provisionalLastTickAt: null,
      provisionalLastUptimeMs: null,
      ...patch,
    };
  }

  beforeEach(() => {
    uptime = 100_000;
    wall = 1_800_000_000_000;
    current = makeUser();
    prisma = {
      iamUser: {
        findUnique: jest.fn(async () => ({ ...current })),
        findMany: jest.fn(async () => [{ id: current.id }]),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          current = { ...current, ...data } as UserRow;
          return current;
        }),
      },
      iamSession: { updateMany: jest.fn(async () => ({ count: 1 })) },
      $transaction: jest.fn(async (ops: Array<Promise<unknown>>) =>
        Promise.all(ops),
      ),
    };
    service = new ProvisionalClockService(prisma as never);
    (service as unknown as { uptimeMs: () => number }).uptimeMs = () => uptime;
    (service as unknown as { wallNowMs: () => number }).wallNowMs = () => wall;
  });

  it('does not consume the countdown before the first login', async () => {
    uptime += 2 * DAY;
    const state = await service.syncUser('user-1');
    expect(state).toMatchObject({
      provisional: true,
      started: false,
      expired: false,
      remainingMs: 3 * DAY,
    });
    expect(prisma.iamUser.update).not.toHaveBeenCalled();
  });

  it('starts the countdown at full duration on first login', async () => {
    const state = await service.startOnLogin('user-1');
    expect(state).toMatchObject({
      started: true,
      expired: false,
      remainingMs: 3 * DAY,
    });
    expect(current.provisionalStartedAt).toEqual(new Date(wall));
    expect(current.provisionalRemainingMs).toBe(BigInt(3 * DAY));
    expect(current.provisionalLastUptimeMs).toBe(BigInt(uptime));
    expect(prisma.iamUser.update).toHaveBeenCalledTimes(1);
  });

  it('consumes from the monotonic uptime, not the PC clock', async () => {
    await service.startOnLogin('user-1');
    // PC clock jumps back one year, uptime advances 60 s: still 60 s consumed.
    wall -= 365 * DAY;
    uptime += 60_000;
    const state = await service.syncUser('user-1');
    expect(state?.remainingMs).toBe(3 * DAY - 60_000);
    expect(current.provisionalRemainingMs).toBe(BigInt(3 * DAY - 60_000));
  });

  it('ignores a PC clock jump forward while uptime is unchanged', async () => {
    await service.startOnLogin('user-1');
    wall += 30 * DAY;
    const state = await service.syncUser('user-1');
    expect(state?.remainingMs).toBe(3 * DAY);
    expect(state?.expired).toBe(false);
  });

  it('never refunds time when the clock is rolled back after a reboot', async () => {
    await service.startOnLogin('user-1');
    current = {
      ...current,
      provisionalRemainingMs: BigInt(DAY),
      provisionalLastTickAt: new Date(wall),
      provisionalLastUptimeMs: BigInt(50_000),
    };
    // Reboot (uptime reset) + clock rolled back: clamped delta = 0.
    uptime = 20_000;
    wall -= 10 * DAY;
    const state = await service.syncUser('user-1');
    expect(state?.remainingMs).toBe(DAY);
    expect(state?.expired).toBe(false);
  });

  it('expires the account and revokes sessions when the budget reaches zero', async () => {
    await service.startOnLogin('user-1');
    current = {
      ...current,
      provisionalRemainingMs: BigInt(10_000),
      provisionalLastTickAt: new Date(wall),
      provisionalLastUptimeMs: BigInt(uptime),
    };
    uptime += 20_000;
    const state = await service.syncUser('user-1');
    expect(state).toMatchObject({ expired: true, remainingMs: 0 });
    expect(current.status).toBe(IamUserStatus.DISABLED);
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.iamSession.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        status: IamLifecycleStatus.ACTIVE,
      },
      data: { status: IamLifecycleStatus.REVOKED },
    });
  });

  it('migrates a legacy expiresAt account onto the internal clock', async () => {
    current = makeUser({
      expiresAt: new Date(wall + DAY),
      provisionalDurationMs: null,
      provisionalRemainingMs: null,
    });
    const state = await service.syncUser('user-1');
    expect(state).toMatchObject({
      started: true,
      expired: false,
      remainingMs: DAY,
      durationMs: DAY,
    });
    expect(current.provisionalDurationMs).toBe(BigInt(DAY));
    expect(current.provisionalLastUptimeMs).toBe(BigInt(uptime));
  });
});
