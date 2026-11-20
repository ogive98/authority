import { EventConsumerWorker } from './event-consumer.worker';
import type { EventConsumerHost } from './event-consumer.host';
import type { ProcessedEventService } from './processed-event.service';

describe('EventConsumerWorker', () => {
  function build(impl: () => Promise<number>) {
    const pollOnce = jest.fn(impl);
    const host = { pollOnce } as unknown as EventConsumerHost;
    const processed = {
      pruneExpired: jest.fn().mockResolvedValue({ deleted: 0, cutoff: '' }),
    } as unknown as ProcessedEventService;
    return { worker: new EventConsumerWorker(host, processed), pollOnce };
  }

  it('skips overlapping ticks while a poll is still running', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { worker, pollOnce } = build(async () => {
      await gate;
      return 1;
    });

    const first = worker.tick();
    await worker.tick();
    expect(pollOnce).toHaveBeenCalledTimes(1);

    release();
    await first;

    await worker.tick();
    expect(pollOnce).toHaveBeenCalledTimes(2);
  });

  it('resets the guard after a failure', async () => {
    const { worker, pollOnce } = build(() =>
      Promise.reject(new Error('redis down')),
    );

    await worker.tick();
    expect(pollOnce).toHaveBeenCalledTimes(1);

    pollOnce.mockResolvedValueOnce(0);
    await worker.tick();
    expect(pollOnce).toHaveBeenCalledTimes(2);
  });
});
