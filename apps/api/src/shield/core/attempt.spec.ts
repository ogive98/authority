import { attempt } from './attempt';

describe('attempt', () => {
  it('renvoie la valeur quand la promesse aboutit', async () => {
    await expect(attempt(Promise.resolve(42))).resolves.toEqual({
      ok: true,
      value: 42,
    });
  });

  it('capture le message d’erreur quand la promesse échoue', async () => {
    await expect(
      attempt(Promise.reject(new Error('redis down'))),
    ).resolves.toEqual({ ok: false, error: 'redis down' });
  });

  it('borne une promesse qui ne se résout jamais', async () => {
    jest.useFakeTimers();
    try {
      const never = new Promise<number>(() => undefined);
      const pending = attempt(never, 4000);
      await jest.advanceTimersByTimeAsync(4000);
      await expect(pending).resolves.toEqual({
        ok: false,
        error: 'timeout after 4000ms',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('annule le minuteur quand la promesse aboutit avant échéance', async () => {
    jest.useFakeTimers();
    try {
      await expect(attempt(Promise.resolve('ok'), 4000)).resolves.toEqual({
        ok: true,
        value: 'ok',
      });
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
