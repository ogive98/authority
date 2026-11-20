import { ensureSetDefsOnce } from './set-def-ensure';

describe('ensureSetDefsOnce', () => {
  it('seeds once per prisma client and id', async () => {
    const upsert = jest.fn().mockResolvedValue({});
    const prisma = { setDef: { upsert } };
    const defs = [{ key: 'a.b', valueType: 'string', defaultJson: 'x' }];
    const a = ensureSetDefsOnce(prisma as never, 'scope.a', defs);
    const b = ensureSetDefsOnce(prisma as never, 'scope.a', defs);
    expect(a).toBe(b);
    await a;
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: 'a.b' } }),
    );
  });

  it('retries after a failed seed', async () => {
    const upsert = jest
      .fn()
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValue({});
    const prisma = { setDef: { upsert } };
    const defs = [{ key: 'c.d', valueType: 'string', defaultJson: 'y' }];
    await expect(
      ensureSetDefsOnce(prisma as never, 'scope.b', defs),
    ).rejects.toThrow('db down');
    await expect(
      ensureSetDefsOnce(prisma as never, 'scope.b', defs),
    ).resolves.toBe(undefined);
    expect(upsert).toHaveBeenCalledTimes(2);
  });
});
