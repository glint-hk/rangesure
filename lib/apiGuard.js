// Server-only. Every app/api route goes through readRequest(): it keeps other sites and
// scripts from spending this app's ORS / OCM / Gemini quota, and hands back a parsed body.
// The counter lives in this instance's memory, so it is a brake on bursts, not an exact
// quota: also set daily caps with each provider.
const WINDOW_MS = 60_000;
const MAX_KEYS = 5_000;
const MAX_BODY_CHARS = 20_000;
const hits = new Map();

export function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

// Browsers always send Origin on a POST. Anything from another site is refused.
function isSameSite(req) {
  const origin = req.headers.get('origin');
  if (!origin) return req.headers.get('sec-fetch-site') !== 'cross-site';
  try {
    return new URL(origin).host === (req.headers.get('x-forwarded-host') || req.headers.get('host'));
  } catch {
    return false;
  }
}

function secondsToWait(key, limit, now = Date.now()) {
  if (hits.size > MAX_KEYS) for (const [k, times] of hits) if (now - times.at(-1) > WINDOW_MS) hits.delete(k);
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) return Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);
  recent.push(now);
  hits.set(key, recent);
  return 0;
}

/** @returns {{ body?: object, refused?: Response }} `name` keeps each route's count separate. */
export async function readRequest(req, name, perMinute) {
  if (!isSameSite(req)) return { refused: json({ error: 'This request came from another site.' }, 403) };
  // Vercel sets x-real-ip itself; the left end of x-forwarded-for can be written by the caller.
  const wait = secondsToWait(`${name}:${req.headers.get('x-real-ip') || 'unknown'}`, perMinute);
  if (wait > 0) {
    return {
      refused: json({ error: `Too many requests. Please try again in ${wait} seconds.` }, 429, { 'Retry-After': String(wait) }),
    };
  }
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_CHARS) return { refused: json({ error: 'That request is too large.' }, 413) };
    const body = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) return { body };
  } catch {
    // falls through to the refusal below
  }
  return { refused: json({ error: 'Invalid request body.' }, 400) };
}

/** A trimmed place name, or null when it isn't usable text. */
export function placeText(value, max = 200) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= max ? text : null;
}

/** { lat, lon } as real numbers inside the valid range, or null. */
export function toPoint(value) {
  const ok = (n, limit) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit;
  return ok(value?.lat, 90) && ok(value?.lon, 180) ? { lat: value.lat, lon: value.lon } : null;
}

/** An error whose message is safe to show to the user; anything else is logged, not sent. */
export class PublicError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export function failure(err, fallbackMessage) {
  if (err instanceof PublicError) return json({ error: err.message }, err.status);
  console.error(fallbackMessage, err?.message);
  return json({ error: fallbackMessage }, 502);
}
