export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
  }
}

/** JSON that survives bigint: decimal strings. */
export const stringify = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

export const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

export function plain<T>(v: T): any {
  if (typeof v === "bigint") return v.toString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, plain(x)]));
  return v;
}

/** Wrap a route handler so errors become `{ error, detail }` with the right status instead of an HTML 500. */
export function route<A extends unknown[]>(fn: (req: Request, ...a: A) => Promise<unknown>) {
  return async (req: Request, ...a: A): Promise<Response> => {
    try {
      const out = await fn(req, ...a);
      return out instanceof Response ? out : reply(out);
    } catch (e) {
      if (e instanceof HttpError) return reply({ error: e.message, detail: e.detail }, e.status);
      console.error(e);
      return reply({ error: "Something went wrong on our side. Try again in a moment." }, 500);
    }
  };
}

export async function body<T = any>(req: Request): Promise<T> {
  try {
    const text = await req.text();
    if (text.length > 200_000) throw new HttpError(413, "That request is too large.");
    return JSON.parse(text) as T;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "The request body must be valid JSON.");
  }
}

const buckets = new Map<string, { n: number; reset: number }>();
/** Small in-memory limiter for the endpoints that spend relayer gas. One instance only; enough to stop casual abuse. */
export function limit(req: Request, key: string, max = 20, windowMs = 60_000) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const k = `${key}:${ip}`;
  const now = Date.now();
  const b = buckets.get(k);
  if (!b || b.reset < now) buckets.set(k, { n: 1, reset: now + windowMs });
  else if (++b.n > max) throw new HttpError(429, "Too many requests. Wait a minute and try again.");
  if (buckets.size > 5000) for (const [kk, v] of buckets) if (v.reset < now) buckets.delete(kk);
}
