import { describe, expect, it } from 'vitest';
import { RateLimiter, SequentialQueue } from '../src/lib/queue';

describe('RateLimiter', () => {
  it('enforces the window', () => {
    let now = 0;
    const limiter = new RateLimiter(2, 1000, () => now);
    expect(limiter.available()).toBe(2);
    limiter.record();
    limiter.record();
    expect(limiter.available()).toBe(0);
    expect(limiter.waitMs()).toBe(1000);

    now = 400;
    expect(limiter.waitMs()).toBe(600);

    now = 1000;
    expect(limiter.available()).toBe(2);
    expect(limiter.waitMs()).toBe(0);
  });
});

describe('SequentialQueue', () => {
  it('runs tasks in order even with different durations', async () => {
    const queue = new SequentialQueue();
    const order: number[] = [];
    await Promise.all(
      [30, 10, 20].map((delay, index) =>
        queue.push(async () => {
          await new Promise((resolve) => setTimeout(resolve, delay));
          order.push(index);
        }),
      ),
    );
    expect(order).toEqual([0, 1, 2]);
  });

  it('keeps running after a rejection', async () => {
    const queue = new SequentialQueue();
    const tasks = [
      queue.push(async () => {
        throw new Error('boom');
      }),
      queue.push(async () => 'ok'),
    ];
    await expect(tasks[0]).rejects.toThrow('boom');
    await expect(tasks[1]).resolves.toBe('ok');
  });
});
