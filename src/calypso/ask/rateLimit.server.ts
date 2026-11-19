// A small fixed-window rate limiter for the public AI endpoints, so a
// script can't burn through the AI credits. It counts in this server
// instance's memory, which is best effort on serverless hosting (each
// instance keeps its own count); a hosting-level rule (e.g. a Cloudflare
// rate-limiting rule on the server-function path) is the stronger layer.

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function allowRequest(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const b = buckets.get(key);
  if (!b || now >= b.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now >= v.resetAt) buckets.delete(k);
    }
    return true;
  }
  if (b.count >= limit) return false;
  b.count++;
  return true;
}

// The visitor's address as the hosting edge reports it.
export function clientKey(request: Request | undefined): string {
  const h = request?.headers;
  const ip = h?.get("cf-connecting-ip") || h?.get("x-forwarded-for")?.split(",")[0]?.trim() || h?.get("x-real-ip");
  return ip || "unknown";
}

export function resetRateLimits() {
  buckets.clear();
}
