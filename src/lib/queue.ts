export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Sliding-window limiter matching the API rate limit headers. */
export class RateLimiter {
  private hits: number[] = [];

  constructor(
    public limit: number,
    public windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    while (this.hits.length && this.hits[0]! <= cutoff) this.hits.shift();
  }

  available(now = this.now()): number {
    this.prune(now);
    return Math.max(0, this.limit - this.hits.length);
  }

  /** Milliseconds to wait before a new slot becomes available. */
  waitMs(now = this.now()): number {
    this.prune(now);
    if (this.hits.length < this.limit) return 0;
    return (this.hits[0] ?? now) + this.windowMs - now;
  }

  record(now = this.now()): void {
    this.hits.push(now);
    this.prune(now);
  }
}

/** Serializes async tasks so only one block runs at a time. */
export class SequentialQueue {
  private chain: Promise<unknown> = Promise.resolve();

  push<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => undefined);
    return run;
  }
}
