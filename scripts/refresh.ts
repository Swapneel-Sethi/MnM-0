// Refresh script: builds data/snapshot.json and data/map.json from live Open-Meteo endpoints.
// Run with: npm run refresh:ts
// All data is real operational NWP output. No synthetic values.

import fs from "node:fs";
import path from "node:path";
import { CITIES } from "../lib/cities";
import type { ConfidenceModelFile, NormalsFile, Snapshot } from "../lib/types";
import { buildSnapshot, snapshotCitySummaries } from "../lib/assemble";

const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "data");

const MINUTE_GUARD = 520;
const HOUR_GUARD = 4600;
const DAY_GUARD = 9000;

const limiter = {
  minuteUsed: 0,
  hourUsed: 0,
  dayUsed: 0,
  minuteReset: 0,
  hourReset: 0,
  dayReset: 0,
  totalCost: 0,
  calls: 0,
  queue: Promise.resolve() as Promise<void>,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nowSec = () => Math.floor(Date.now() / 1000);

function estimateCost(url: string): number {
  const u = new URL(url);
  const q = u.searchParams;
  const locs = (q.get("latitude") || "").split(",").filter(Boolean).length || 1;
  const vars = (q.get("daily") || q.get("hourly") || "").split(",").filter(Boolean).length;
  const models = (q.get("models") || "").split(",").filter(Boolean).length || 1;
  const days = Math.max(1, Number(q.get("past_days") || 0) + Number(q.get("forecast_days") || 7));
  const host = u.hostname;
  if (host.includes("ensemble")) return Math.max(1, (locs * vars * 51 * days) / 110);
  if (host.includes("archive") || host.includes("previous-runs")) return Math.max(1, (locs * vars * models * days) / 140);
  return Math.max(1, (locs * vars * models * days) / 110);
}

async function pacedFetch(url: string): Promise<unknown> {
  const run = async () => {
    const est = estimateCost(url);
    for (let attempt = 0; attempt < 10; attempt++) {
      const now = nowSec();
      if (limiter.minuteReset && now >= limiter.minuteReset) {
        limiter.minuteUsed = 0;
        limiter.minuteReset = 0;
      }
      if (limiter.hourReset && now >= limiter.hourReset) {
        limiter.hourUsed = 0;
        limiter.hourReset = 0;
      }
      if (limiter.dayReset && now >= limiter.dayReset) {
        limiter.dayUsed = 0;
        limiter.dayReset = 0;
      }
      if (limiter.minuteUsed + est > MINUTE_GUARD) {
        const wait = Math.max(2, limiter.minuteReset - now + 1);
        console.log(`[refresh] minute pacing, sleeping ${wait}s`);
        await sleep(wait * 1000);
        limiter.minuteUsed = 0;
      }
      if (limiter.hourUsed + est > HOUR_GUARD) {
        const wait = Math.max(2, limiter.hourReset - nowSec() + 1);
        console.log(`[refresh] hour pacing, sleeping ${wait}s`);
        await sleep(wait * 1000);
        limiter.hourUsed = 0;
      }
      if (limiter.dayUsed + est > DAY_GUARD) throw new Error("Daily Open-Meteo quota guard reached");
      const res = await fetch(url, { signal: AbortSignal.timeout(300000) });
      const costHeader = Number(res.headers.get("x-ratelimit-cost"));
      const cost = Number.isFinite(costHeader) && costHeader > 0 ? costHeader : est;
      limiter.calls++;
      limiter.totalCost += cost;
      limiter.minuteUsed += cost;
      limiter.hourUsed += cost;
      limiter.dayUsed += cost;
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const win = Number(res.headers.get("x-ratelimit-window"));
      if (reset > 0 && win === 60) limiter.minuteReset = reset;
      if (reset > 0 && win === 3600) limiter.hourReset = reset;
      if (reset > 0 && win === 86400) limiter.dayReset = reset;
      if (!limiter.minuteReset) limiter.minuteReset = nowSec() + 60;
      if (!limiter.hourReset) limiter.hourReset = nowSec() + 3600;
      if (!limiter.dayReset) limiter.dayReset = nowSec() + 86400;
      const text = await res.text();
      let json: { error?: boolean; reason?: string } & Record<string, unknown> = {};
      try {
        json = JSON.parse(text);
      } catch {
        json = {};
      }
      if (res.status === 429) {
        const retry = Number(res.headers.get("retry-after"));
        const wait = retry > 0 ? retry + 2 : 20 * (attempt + 1);
        console.log(`[refresh] 429 ${String(json.reason || "").slice(0, 60)} waiting ${wait}s`);
        await sleep(wait * 1000);
        continue;
      }
      if (!res.ok || json.error) {
        throw new Error(`HTTP ${res.status} ${String(json.reason || text.slice(0, 120))}`);
      }
      return json;
    }
    throw new Error(`Failed to fetch ${url.slice(0, 120)}`);
  };
  const p = limiter.queue.then(run, run);
  limiter.queue = p.then(
    () => undefined,
    () => undefined,
  );
  return p;
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(OUT_DIR, file), "utf8")) as T;
}

async function main() {
  const started = Date.now();
  const calibration = readJson<ConfidenceModelFile>("calibration.json");
  const normals = readJson<NormalsFile>("normals.json");

  const snapshot: Snapshot = await buildSnapshot({
    cities: CITIES,
    fetcher: pacedFetch,
    calibration,
    normals,
    source: "Live operational forecast, ensemble and previous-runs fields from Open-Meteo",
    chunkSize: 13,
  });

  fs.writeFileSync(path.join(OUT_DIR, "snapshot.json"), JSON.stringify(snapshot));
  const summaries = snapshotCitySummaries(snapshot);

  const byState = new Map<
    string,
    {
      stateCode: string;
      state: string;
      risk: (number | null)[];
      cities: { id: string; name: string; lat: number; lon: number; risk: (number | null)[] }[];
    }
  >();
  for (const s of summaries) {
    const cur = byState.get(s.stateCode) ?? { stateCode: s.stateCode, state: s.state, risk: [], cities: [] };
    cur.cities.push({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, risk: s.riskByLead });
    if (!cur.risk.length) cur.risk = s.riskByLead.slice();
    else
      cur.risk = cur.risk.map((v, i) => {
        const nv = s.riskByLead[i];
        if (v === null) return nv;
        if (nv === null) return v;
        return Math.max(v, nv);
      });
    byState.set(s.stateCode, cur);
  }

  const mapData = {
    generatedAt: snapshot.generatedAt,
    validDateIst: snapshot.validDateIst,
    firstLeadDate: snapshot.firstLeadDate,
    lastLeadDate: snapshot.lastLeadDate,
    leadDays: snapshot.meta.leadDays,
    states: [...byState.values()],
    cities: summaries.map((s) => ({
      id: s.id,
      name: s.name,
      state: s.state,
      stateCode: s.stateCode,
      lat: s.lat,
      lon: s.lon,
      risk: s.riskByLead,
      worstLead: s.worstLead,
      worstP: s.worstP,
      worstDate: s.worstDate,
    })),
  };
  fs.writeFileSync(path.join(OUT_DIR, "map.json"), JSON.stringify(mapData));

  console.log(
    JSON.stringify(
      {
        cities: snapshot.cities.length,
        leadDays: snapshot.meta.leadDays,
        validDateIst: snapshot.validDateIst,
        lastLeadDate: snapshot.lastLeadDate,
        quota: { calls: limiter.calls, totalCost: Math.round(limiter.totalCost) },
        sampleDelhi: snapshot.cities
          .find((c) => c.city.id === "delhi")
          ?.days.slice(0, 3)
          .map((d) => ({
            date: d.date,
            pBust: d.pBust,
            pTmax: d.pTmax,
            pTmin: d.pTmin,
            pPrecip: d.pPrecip,
            confidence: d.confidence,
            coreModels: d.coreModels.length,
            reasons: d.reasons.slice(0, 2).map((r) => r.detail),
          })),
        seconds: Math.round((Date.now() - started) / 1000),
      },
      null,
      1,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
