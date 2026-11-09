import { isIP } from "node:net";
import { performance } from "node:perf_hooks";

type Budget = { burst: number; perMinute: number };
type Bucket = { tokens: number; updated: number };

function take(bucket: Bucket, budget: Budget, now: number) {
  bucket.tokens = Math.min(budget.burst, bucket.tokens + (now - bucket.updated) * budget.perMinute / 60_000);
  bucket.updated = now;
  if (bucket.tokens < 1) return Math.max(1, Math.ceil((1 - bucket.tokens) * 60 / budget.perMinute));
  bucket.tokens -= 1;
  return 0;
}

function rejection(status: number, error: string, retryAfter: number) {
  return Response.json({ error }, { status, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } });
}

export function createRequestBudget(global: Budget, perClient: Budget) {
  const shared = { tokens: global.burst, updated: performance.now() };
  const clients = new Map<string, Bucket>();
  return (request: Request): Response | undefined => {
    // Enable only when a trusted proxy overwrites this header and is the only way to reach the origin.
    const ip = process.env.ECHOTILL_TRUST_PROXY === "1" ? request.headers.get("x-real-ip")?.trim() : undefined;
    const now = performance.now();
    if (ip && isIP(ip)) {
      const bucket = clients.get(ip) ?? { tokens: perClient.burst, updated: now };
      clients.delete(ip);
      clients.set(ip, bucket);
      if (clients.size > 4096) clients.delete(clients.keys().next().value!);
      const retry = take(bucket, perClient, now);
      if (retry) return rejection(429, "Too many requests", retry);
    }
    const retry = take(shared, global, now);
    if (retry) return rejection(429, "Too many requests", retry);
  };
}

export class RequestBusyError extends Error {}

export function busyResponse() {
  return rejection(503, "Temporarily busy", 1);
}

export function createWorkCache<T>(maxEntries: number, maxConcurrent: number) {
  const cache = new Map<string, { value: T; expires: number }>();
  const inflight = new Map<string, Promise<T>>();
  return (key: string, ttlMs: number, work: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      if (hit.expires > performance.now()) {
        cache.set(key, hit);
        return Promise.resolve(hit.value);
      }
    }
    const pending = inflight.get(key);
    if (pending) return pending;
    if (inflight.size >= maxConcurrent) return Promise.reject(new RequestBusyError());
    const result = Promise.resolve().then(work).then((value) => {
      if (ttlMs > 0) {
        cache.set(key, { value, expires: performance.now() + ttlMs });
        if (cache.size > maxEntries) cache.delete(cache.keys().next().value!);
      }
      return value;
    }).finally(() => { inflight.delete(key); });
    inflight.set(key, result);
    return result;
  };
}
