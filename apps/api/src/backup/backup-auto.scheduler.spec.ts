import { Logger } from '@nestjs/common';
import { BackupAutoScheduler } from './backup-auto.scheduler';
import type { BackupAutoService } from './backup-auto.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('BackupAutoScheduler', () => {
  it('keeps the API alive when the database is unreachable', async () => {
    const prisma = {
      modModuleState: {
        findMany: jest.fn().mockRejectedValue(new Error('P1001')),
      },
    } as unknown as PrismaService;
    const auto = {} as unknown as BackupAutoService;
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const scheduler = new BackupAutoScheduler(prisma, auto);

    await expect(scheduler.tick()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('auto-backup schedule skipped'),
    );

    warn.mockRestore();
  });
});
