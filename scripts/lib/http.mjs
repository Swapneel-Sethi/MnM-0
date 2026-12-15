// Shared HTTP helper for the data scripts.
//
// Open-Meteo free tier limits (https://open-meteo.com/en/terms):
//   600 weighted units per minute, 5,000 per hour, 10,000 per day,
//   1 concurrent request per IP address.
// The weight of each response is reported in X-RateLimit-Cost. Measured against
// the live API on 2026-12-15:
//   * archive and previous-runs: 1 unit per 140 location-variable-model-day cells
//   * forecast and ensemble: 1 unit per 110 location-column-day cells
//     (an ensemble response has 51 columns per variable)
// This client serialises every request, paces against the three windows, and
// honours Retry-After when a 429 still arrives.

const MINUTE_GUARD = 520;
const HOUR_GUARD = 4600;
const DAY_GUARD = 9000;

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nowSec = () => Math.floor(Date.now() / 1000);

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
    remaining: num(get("x-ratelimit-remaining")),
    reset: num(get("x-ratelimit-reset")),
    window: num(get("x-ratelimit-window")),
    retryAfter: num(get("retry-after")),
  };
}

export function estimateCost(url) {
  try {
    const u = new URL(url);
    const q = u.searchParams;
    const locs = (q.get("latitude") || "").split(",").filter(Boolean).length || 1;
    const vars = (q.get("hourly") || q.get("daily") || "").split(",").filter(Boolean).length;
    const modelsParam = q.get("models");
    const models = modelsParam ? modelsParam.split(",").filter(Boolean).length : 1;
    const start = q.get("start_date");
    const end = q.get("end_date");
    let days;
    if (start && end) {
      days = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1);
    } else {
      days = Math.max(1, Number(q.get("past_days") || 0) + Number(q.get("forecast_days") || 7));
    }
    const host = u.hostname;
    if (host.includes("ensemble")) return Math.max(1, (locs * vars * 51 * days) / 110);
    if (host.includes("archive") || host.includes("previous-runs")) {
      return Math.max(1, (locs * vars * models * days) / 140);
    }
    return Math.max(1, (locs * vars * models * days) / 110);
  } catch {
    return 50;
  }
}

async function waitForQuota(nextCost) {
  const now = nowSec();
  if (state.minuteReset && now >= state.minuteReset) {
    state.minuteUsed = 0;
    state.minuteReset = 0;
  }
  if (state.hourReset && now >= state.hourReset) {
    state.hourUsed = 0;
    state.hourReset = 0;
  }
  if (state.dayReset && now >= state.dayReset) {
    state.dayUsed = 0;
    state.dayReset = 0;
  }
  if (state.minuteUsed + nextCost > MINUTE_GUARD) {
    const wait = Math.max(2, state.minuteReset - now + 1);
    console.log(`[http] minute pacing: used ${state.minuteUsed.toFixed(0)}, next about ${nextCost.toFixed(0)}; sleeping ${wait}s`);
    await sleep(wait * 1000);
    state.minuteUsed = 0;
    state.minuteReset = 0;
  }
  if (state.hourUsed + nextCost > HOUR_GUARD) {
    const wait = Math.max(2, state.hourReset - nowSec() + 1);
    console.log(`[http] hour pacing: used ${state.hourUsed.toFixed(0)}, next about ${nextCost.toFixed(0)}; sleeping ${wait}s`);
    await sleep(wait * 1000);
    state.hourUsed = 0;
    state.hourReset = 0;
  }
  if (state.dayUsed + nextCost > DAY_GUARD) {
    throw new Error(`Open-Meteo daily quota guard reached (${state.dayUsed.toFixed(0)} units used). Re-run tomorrow.`);
  }
}

function account(meta, estimate) {
  const cost = meta.cost !== null && Number.isFinite(meta.cost) ? meta.cost : estimate;
  state.calls++;
  state.totalCost += cost;
  state.minuteUsed += cost;
  state.hourUsed += cost;
  state.dayUsed += cost;
  const now = nowSec();
  if (meta.window === 60 && meta.reset) state.minuteReset = meta.reset;
  else if (meta.window === 3600 && meta.reset) state.hourReset = meta.reset;
  else if (meta.window === 86400 && meta.reset) state.dayReset = meta.reset;
  if (!state.minuteReset) state.minuteReset = now + 60;
  if (!state.hourReset) state.hourReset = now + 3600;
  if (!state.dayReset) state.dayReset = now + 86400;
  return cost;
}

export async function omFetchJson(url, { timeoutMs = 300000, maxRetries = 10 } = {}) {
  const run = async () => {
    const estimate = estimateCost(url);
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      await waitForQuota(estimate);
      let res;
      let meta;
      let text;
      try {
        res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
        meta = parseHeaders(res.headers);
        text = await res.text();
      } catch (err) {
        if (attempt === maxRetries) throw err;
        const wait = Math.min(30, 3 * (attempt + 1));
        console.log(`[http] network error ${String(err.message || err).slice(0, 90)}; retry in ${wait}s`);
        await sleep(wait * 1000);
        continue;
      }
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      account(meta, estimate);
      const reason = json && json.error ? String(json.reason || "api error") : "";
      if (res.status === 429) {
        if (/minute/i.test(reason)) state.minuteUsed = 0;
        if (/hour/i.test(reason)) state.hourUsed = 0;
        if (/daily|day/i.test(reason)) state.dayUsed = 0;
        const wait = meta.retryAfter && meta.retryAfter > 0 ? meta.retryAfter + 2 : Math.min(65, 20 * (attempt + 1));
        console.log(`[http] 429 (${reason.slice(0, 70)}) waiting ${wait}s`);
        if (attempt === maxRetries) throw new Error(`Open-Meteo 429 after ${maxRetries} retries: ${reason}`);
        await sleep(wait * 1000);
        continue;
      }
      if (!res.ok || !json) {
        if (attempt === maxRetries) throw new Error(`HTTP ${res.status} ${text.slice(0, 180)} for ${url.slice(0, 140)}`);
        const wait = Math.min(30, 3 * (attempt + 1));
        console.log(`[http] HTTP ${res.status} ${reason.slice(0, 90)}; retry in ${wait}s`);
        await sleep(wait * 1000);
        continue;
      }
      if (reason && /limit/i.test(reason)) {
        const wait = meta.retryAfter && meta.retryAfter > 0 ? meta.retryAfter + 2 : 62;
        console.log(`[http] quota notice ${reason.slice(0, 70)}; waiting ${wait}s`);
        await sleep(wait * 1000);
        continue;
      }
      return json;
    }
    throw new Error(`Failed to fetch ${url.slice(0, 160)}`);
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
