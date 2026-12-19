type Bucket = { count: number; resetAt: number };

declare global {
  // eslint-disable-next-line no-var
  var __firstlookRateLimits: Map<string, Bucket> | undefined;
}

const buckets = global.__firstlookRateLimits ?? new Map<string, Bucket>();
global.__firstlookRateLimits = buckets;

const MAX_BUCKETS = 10_000;

/**
 * The client address as the platform's proxy saw it. A client can put anything at the start of
 * X-Forwarded-For, but each trusted proxy appends the address it received the request from, so
 * the entry TRUSTED_PROXY_HOPS from the end (1 on Render: its own proxy) cannot be forged.
 */
export function clientKey(request: Request): string {
  const hops = Math.max(1, Math.floor(Number(process.env.TRUSTED_PROXY_HOPS ?? 1)) || 1);
  const chain = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const forwarded = chain.length ? chain[Math.max(0, chain.length - hops)] : "";
  const realIp = request.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "unknown";
}

/** Expired buckets are dropped once the table gets large, so memory does not grow without bound. */
function pruneExpired(now: number) {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function checkRateLimit(
  request: Request,
  scope: string,
  limit: number,
  windowMs: number,
): { ok: true; remaining: number; resetAt: number } | { ok: false; retryAfterSeconds: number; resetAt: number } {
  const now = Date.now();
  pruneExpired(now);
  const key = `${scope}:${clientKey(request)}`;
  const current = buckets.get(key);

  if (!current || current.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { ok: true, remaining: Math.max(0, limit - 1), resetAt };
  }

  if (current.count >= limit) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      resetAt: current.resetAt,
    };
  }

  current.count += 1;
  return { ok: true, remaining: Math.max(0, limit - current.count), resetAt: current.resetAt };
}

export function rateLimitResponse(retryAfterSeconds: number) {
  return new Response(
    JSON.stringify({ error: "Too many requests. Please try again shortly." }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": String(retryAfterSeconds),
        "Cache-Control": "no-store",
      },
    },
  );
}
