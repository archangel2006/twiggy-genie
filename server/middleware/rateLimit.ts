import type { NextFunction, Request, Response } from 'express';

export interface RateLimitOptions {
  /** Sliding window length in milliseconds. */
  windowMs: number;
  /** Maximum number of requests allowed per key inside `windowMs`. */
  max: number;
  /** Derives the rate-limit bucket key for a request. */
  keyFn: (req: Request) => string;
  /** Human-readable error message returned on HTTP 429. */
  message: string;
}

/**
 * Zero-dependency in-memory sliding-window rate limiter.
 * Prunes expired timestamps lazily on each check and periodically sweeps idle keys.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, number[]>();
  let lastSweep = Date.now();
  const sweepIntervalMs = Math.max(options.windowMs, 60_000);

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - options.windowMs;

    if (now - lastSweep >= sweepIntervalMs) {
      lastSweep = now;
      for (const [k, hits] of buckets.entries()) {
        const recent = hits.filter((ts) => ts > cutoff);
        if (recent.length === 0) {
          buckets.delete(k);
        } else {
          buckets.set(k, recent);
        }
      }
    }

    const key = options.keyFn(req);
    const prev = buckets.get(key) ?? [];
    const recent = prev.filter((ts) => ts > cutoff);

    if (recent.length >= options.max) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + options.windowMs - now) / 1000),
      );
      buckets.set(key, recent);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error_code: 'RATE_LIMITED',
        message: options.message,
      });
      return;
    }

    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}
