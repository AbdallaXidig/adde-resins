// Per-process sliding window. Enough for one server; use Redis if you scale to several instances.
const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  }
  return true;
}

/**
 * The visitor's address as set by the hosting proxy. The first X-Forwarded-For entry is whatever the
 * visitor typed, so it is used only as a last resort; the proxy's own headers can't be faked.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  return (headers.get("cf-connecting-ip") || headers.get("true-client-ip") || headers.get("x-real-ip") || forwarded.at(-1) || "local").slice(0, 64);
}
