export type Attempt<T> = { ok: true; value: T } | { ok: false; error: string };

export async function attempt<T>(
  promise: Promise<T>,
  timeoutMs?: number,
): Promise<Attempt<T>> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const value =
      timeoutMs == null
        ? await promise
        : await Promise.race([
            promise,
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () => reject(new Error(`timeout after ${timeoutMs}ms`)),
                timeoutMs,
              );
            }),
          ]);
    return { ok: true, value };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'check failed',
    };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
