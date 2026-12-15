// Shared HTTP helper for the data scripts.
// Open-Meteo free tier limits: 600 weighted units per minute, 5,000 per hour,
// 10,000 per day, 1 concurrent request per IP. Weighted cost is returned in the
// X-RateLimit-Cost response header. This client serialises requests, reads the
// rate limit headers, waits when the quota is nearly exhausted, and retries 429s
// after the server supplied Retry-After delay.

const MINUTE_LIMIT = 520; // keep a safety margin under the server 600 per minute
const HOUR_LIMIT = 4600; // margin under 5,000 per hour
const DAY_LIMIT = 9000; // margin under 10,000 per day

const state = {
  queue: Promise.resolve(),
  minuteUsed: 0,
  hourUsed: 0,
  dayUsed: 0,
  minuteReset: 0,
  hourReset: 0,
  dayReset: 0,
  totalCost: 0,
  calls: 0,
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function parseHeaders(headers) {
  const get = (name) => {
    if (!headers) return null;
    if (typeof headers.get === "function") return headers.get(name);
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? headers[key] : null;
  };
  const num = (v) => (v === null || v === undefined ? null : Number(v));
  return {
    cost: num(get("x-ratelimit-cost")),
    limit: num(get("x-ratelimit-limit")),
    remaining: num(get("x-ratelimit-remaining")),
    reset: num(get("x-ratelimit-reset")),
    window: num(get("x-ratelimit-window")),
    retryAfter: num(get("retry-after")),
  };
}

async function waitForQuota() {
  // Pace by the smallest window that is close to exhausted.
  const now = nowSec();
  if (state.minuteReset && now >= state.minuteReset) {
    state.minuteUsed = 0;
    state.minuteReset = 0;
  }
  if (state.minuteUsed > MINUTE_LIMIT) {
    const wait = Math.max(1, state.minuteReset - now) + 1;
    console.log(`[http] minute quota pacing, sleeping ${wait}s (used ${state.minuteUsed.toFixed(0)})`);
    await sleep(wait * 1000);
    state.minuteUsed = 0;
    state.minuteReset = 0;
  }
  if (state.hourUsed > HOUR_LIMIT) {
    const wait = Math.max(1, state.hourReset - nowSec()) + 1;
    console.log(`[http] hour quota pacing, sleeping ${wait}s (used ${state.hourUsed.toFixed(0)})`);
    await sleep(wait * 1000);
    state.hourUsed = 0;
    state.hourReset = 0;
  }
  if (state.dayUsed > DAY_LIMIT) {
    throw new Error(`Daily Open-Meteo quota guard reached (${state.dayUsed.toFixed(0)} units). Try again tomorrow or trim the window.`);
  }
}

async function once(url, timeoutMs) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { "accept-encoding": "gzip" } });
  const meta = parseHeaders(res.headers);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { res, meta, json, text };
}

export async function omFetchJson(url, { timeoutMs = 240000, maxRetries = 6 } = {}) {
  // serialise all calls through one queue (server allows 1 concurrent request per IP)
  const run = async () => {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      await waitForQuota();
      let out;
      try {
        out = await once(url, timeoutMs);
      } catch (err) {
        if (attempt === maxRetries) throw err;
        const wait = 2000 * (attempt + 1);
        console.log(`[http] network error (${String(err.message || err).slice(0, 80)}), retry in ${wait / 1000}s`);
        await sleep(wait);
        continue;
      }
      const { res, meta, json, text } = out;
      state.calls++;
      if (meta.cost !== null && Number.isFinite(meta.cost)) {
        state.totalCost += meta.cost;
        const now = nowSec();
        state.minuteUsed += meta.cost;
        state.hourUsed += meta.cost;
        state.dayUsed += meta.cost;
        if (meta.window === 60 && meta.reset) state.minuteReset = meta.reset;
        else if (meta.window === 3600 && meta.reset) state.hourReset = meta.reset;
        else if (meta.window === 86400 && meta.reset) state.dayReset = meta.reset;
        if (!state.minuteReset) state.minuteReset = now + 60;
        if (!state.hourReset) state.hourReset = now + 3600;
        if (!state.dayReset) state.dayReset = now + 86400;
      } else {
        // Unknown cost: assume a generous 50 unit charge so pacing stays safe.
        state.minuteUsed += 50;
        state.hourUsed += 50;
        state.dayUsed += 50;
        state.minuteReset = state.minuteReset || nowSec() + 60;
        state.hourReset = state.hourReset || nowSec() + 3600;
        state.dayReset = state.dayReset || nowSec() + 86400;
      }
      const reason = json && json.error ? String(json.reason || "api error") : "";
      if (res.status === 429) {
        const wait = meta.retryAfter && meta.retryAfter > 0 ? meta.retryAfter + 2 : Math.min(65, 20 * (attempt + 1));
        console.log(`[http] 429 ${reason.slice(0, 60)} -> sleeping ${wait}s`);
        if (meta.window === 60 || /minute/i.test(reason)) state.minuteUsed = 0;
        await sleep(wait * 1000);
        if (attempt === maxRetries) throw new Error(`Open-Meteo 429 after ${maxRetries} retries: ${reason}`);
        continue;
      }
      if (!res.ok || !json) {
        if (attempt === maxRetries) throw new Error(`HTTP ${res.status} ${text.slice(0, 160)} for ${url.slice(0, 120)}`);
        const wait = 3000 * (attempt + 1);
        console.log(`[http] HTTP ${res.status} ${reason.slice(0, 80)}, retry in ${wait / 1000}s`);
        await sleep(wait);
        continue;
      }
      if (reason && /limit/i.test(reason)) {
        const wait = meta.retryAfter && meta.retryAfter > 0 ? meta.retryAfter + 2 : 62;
        console.log(`[http] quota reason ${reason.slice(0, 60)} -> sleeping ${wait}s`);
        await sleep(wait * 1000);
        continue;
      }
      return json;
    }
    throw new Error(`Failed to fetch ${url.slice(0, 140)}`);
  };
  const p = state.queue.then(run, run);
  state.queue = p.then(
    () => undefined,
    () => undefined,
  );
  return p;
}

export function omStats() {
  return {
    calls: state.calls,
    totalCost: Math.round(state.totalCost * 10) / 10,
    minuteUsed: Math.round(state.minuteUsed),
    hourUsed: Math.round(state.hourUsed),
    dayUsed: Math.round(state.dayUsed),
  };
}

export const OM_GUARDS = { MINUTE_LIMIT, HOUR_LIMIT, DAY_LIMIT };
