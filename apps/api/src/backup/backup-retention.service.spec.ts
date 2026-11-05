import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BackupRetentionService } from './backup-retention.service';

describe('BackupRetentionService (D306)', () => {
  let prisma: {
    setValue: { findFirst: jest.Mock };
    bckBackup: { findMany: jest.Mock; update: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditService: { append: jest.Mock };
  let outboxService: { enqueue: jest.Mock };
  let service: BackupRetentionService;

  beforeEach(() => {
    prisma = {
      setValue: { findFirst: jest.fn().mockResolvedValue(null) },
      bckBackup: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'old-1', locked: false, createdAt: new Date('2020-01-01') },
          { id: 'locked-1', locked: true, createdAt: new Date('2020-01-01') },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn((cb: (tx: unknown) => unknown) =>
        Promise.resolve(cb(prisma)),
      ),
    };
    auditService = { append: jest.fn().mockResolvedValue({ id: 'a1' }) };
    outboxService = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    service = new BackupRetentionService(
      prisma as never,
      auditService as never,
      outboxService as never,
    );
  });

  it('no-ops when retention disabled and not forced', async () => {
    const result = await service.runRetention('c1');
    expect(result.enabled).toBe(false);
    expect(result.softDeleted).toBe(0);
    expect(prisma.bckBackup.findMany).not.toHaveBeenCalled();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('deletes artifact files under the managed company root', async () => {
    const base = await mkdtemp(join(tmpdir(), 'bck-ret-'));
    jest.spyOn(process, 'cwd').mockReturnValue(base);
    const file = join(base, 'data', 'backups', 'c1', 'old.tar.gz');
    await mkdir(join(base, 'data', 'backups', 'c1'), { recursive: true });
    await writeFile(file, 'x', 'utf8');
    prisma.bckBackup.findMany.mockResolvedValue([
      {
        id: 'old-1',
        locked: false,
        createdAt: new Date('2020-01-01'),
        artifactPath: 'data/backups/c1/old.tar.gz',
      },
    ]);

    const result = await service.runRetention('c1', { force: true });

    expect(result.filesDeleted).toBe(1);
    expect(existsSync(file)).toBe(false);
    await rm(base, { recursive: true, force: true });
  });

  it('never deletes artifacts outside managed roots', async () => {
    const base = await mkdtemp(join(tmpdir(), 'bck-ret-out-'));
    jest.spyOn(process, 'cwd').mockReturnValue(base);
    const file = join(base, 'outside.tar.gz');
    await writeFile(file, 'x', 'utf8');
    prisma.bckBackup.findMany.mockResolvedValue([
      {
        id: 'old-2',
        locked: false,
        createdAt: new Date('2020-01-01'),
        artifactPath: file,
      },
    ]);

    const result = await service.runRetention('c1', { force: true });

    expect(result.filesDeleted).toBe(0);
    expect(existsSync(file)).toBe(true);
    await rm(base, { recursive: true, force: true });
  });

  it('soft-deletes unlocked expired backups and skips locked', async () => {
    const result = await service.runRetention('c1', {
      force: true,
      actorUserId: 'u1',
    });
    expect(result.enabled).toBe(true);
    expect(result.softDeleted).toBe(1);
    expect(result.skippedLocked).toBe(1);
    expect(result.backupIds).toEqual(['old-1']);
    expect(prisma.bckBackup.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'old-1' } }),
    );
    expect(outboxService.enqueue).toHaveBeenCalled();
  });
});
