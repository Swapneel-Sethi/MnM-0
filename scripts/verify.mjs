#!/usr/bin/env node
// Builds the verification file: real forecast errors and bust rates by lead day,
// by city, and per model, using previous-runs hourly data against archive truth.
// Output: public/data/verification.json

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DATA = path.join(ROOT, "data");

const TIMEZONE = "Asia/Kolkata";
const CORE_MODELS = ["ecmwf_ifs025", "gfs_seamless", "icon_seamless", "gem_seamless"];
const DAYS_BACK = 60;
const WINDOW_LABEL = "last 60 days";
const THRESHOLD_TEMP = 4.0;
const THRESHOLD_RAIN = 8.0;

function readCities() {
  const src = fs.readFileSync(path.join(ROOT, "lib", "cities.ts"), "utf8");
  const re = /\{ id: "([^"]+)", name: "([^"]+)", state: "([^"]+)", stateCode: "([^"]+)", lat: ([\d.]+), lon: ([\d.]+) \}/g;
  const cities = [];
  let m;
  while ((m = re.exec(src))) {
    cities.push({ id: m[1], name: m[2], state: m[3], stateCode: m[4], lat: Number(m[5]), lon: Number(m[6]) });
  }
  if (cities.length < 30) throw new Error(`Only parsed ${cities.length} cities`);
  return cities;
}

const num = (x) => typeof x === "number" && Number.isFinite(x);
function isoDate(d) {
  return d.toISOString().slice(0, 10);
}
function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return isoDate(dt);
}
function todayIST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function quantile(xs, q) {
  const v = xs.filter(num).slice().sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return v[lo];
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}
const r2 = (x) => (num(x) ? Math.round(x * 100) / 100 : null);
const r3 = (x) => (num(x) ? Math.round(x * 1000) / 1000 : null);
const r4 = (x) => (num(x) ? Math.round(x * 10000) / 10000 : null);

async function getJson(url, attempts = 4) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(300000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.slice(0, 140)}`);
      const json = await res.json();
      if (json && json.error) throw new Error(`API error: ${json.reason}`);
      return json;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}
function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function buildHourIndex(hourly) {
  const idx = new Map();
  const t = hourly.time;
  for (let i = 0; i < t.length; i++) {
    const d = t[i].slice(0, 10);
    let arr = idx.get(d);
    if (!arr) {
      arr = [];
      idx.set(d, arr);
    }
    arr.push(i);
  }
  return idx;
}

function dailyFromHourly(hourly, index, key, date) {
  const ii = index.get(date);
  if (!ii) return null;
  const col = hourly[key];
  if (!col) return null;
  let maxV = null;
  let minV = null;
  let sumP = 0;
  let count = 0;
  for (const i of ii) {
    const v = col[i];
    if (num(v)) {
      count++;
      if (maxV === null || v > maxV) maxV = v;
      if (minV === null || v < minV) minV = v;
      sumP += v;
    }
  }
  if (count < 4) return null;
  return { tmax: maxV, tmin: minV, precip: sumP, count, slots: ii.length };
}

function modelHistoryUrl(city, startDate, endDate) {
  const vars = [];
  for (const m of CORE_MODELS) {
    for (let l = 1; l <= 7; l++) vars.push(`temperature_2m_previous_day${l}`);
    for (let l = 1; l <= 7; l++) vars.push(`precipitation_previous_day${l}`);
  }
  return (
    `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
    `&hourly=${vars.join(",")}&models=${CORE_MODELS.join(",")}&start_date=${startDate}&end_date=${endDate}` +
    `&timezone=${encodeURIComponent(TIMEZONE)}&temporal_resolution=hourly_3`
  );
}

function metricRows(records) {
  // records: [{lead, err}] where err already absolute for mae, signed for bias
  const out = [];
  for (let lead = 1; lead <= 7; lead++) {
    const rs = records.filter((r) => r.lead === lead && num(r.err));
    if (!rs.length) continue;
    const n = rs.length;
    const mae = rs.reduce((a, r) => a + Math.abs(r.err), 0) / n;
    const rmse = Math.sqrt(rs.reduce((a, r) => a + r.err * r.err, 0) / n);
    const bustRate = rs.filter((r) => Math.abs(r.err) >= r.threshold).length / n;
    out.push({ lead, mae: r2(mae), rmse: r2(rmse), bustRate: r4(bustRate), n });
  }
  return out;
}

async function main() {
  const t0 = Date.now();
  const today = todayIST();
  const endDate = addDays(today, -2);
  const startDate = addDays(endDate, -(DAYS_BACK - 1));
  const cities = readCities();
  const dates = [];
  for (let d = startDate; d <= endDate; d = addDays(d, 1)) dates.push(d);
  console.log(`[verify] window ${startDate} .. ${endDate} (${dates.length} days) cities=${cities.length}`);

  // truth for all cities
  const truth = {};
  for (const group of chunk(cities, 10)) {
    const lat = group.map((c) => c.lat).join(",");
    const lon = group.map((c) => c.lon).join(",");
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
      `&start_date=${startDate}&end_date=${endDate}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum` +
      `&timezone=${encodeURIComponent(TIMEZONE)}`;
    const raw = await getJson(url);
    const locs = Array.isArray(raw) ? raw : [raw];
    group.forEach((city, i) => {
      const daily = locs[i]?.daily;
      if (!daily) throw new Error(`No archive daily for ${city.id}`);
      truth[city.id] = {};
      for (let d = 0; d < daily.time.length; d++) {
        truth[city.id][daily.time[d]] = {
          tmax: daily.temperature_2m_max?.[d],
          tmin: daily.temperature_2m_min?.[d],
          precip: daily.precipitation_sum?.[d],
        };
      }
    });
  }

  const tmaxErrors = [];
  const tminErrors = [];
  const precipErrors = [];
  const byCity = [];
  const byModelTmax = {};
  const byModelPrecip = {};
  const modelConsensusCompare = { tmax: [], precip: [] };
  for (const m of CORE_MODELS) {
    byModelTmax[m] = [];
    byModelPrecip[m] = [];
  }
  const consensusRecordsTmax = [];
  const consensusRecordsPrecip = [];
  const events = [];
  const dailyMap = new Map();
  for (const d of dates) dailyMap.set(d, { date: d, tmaxBusts: 0, rainBusts: 0, cases: 0 });

  const CONC = 4;
  let idx = 0;
  async function worker() {
    while (idx < cities.length) {
      const city = cities[idx++];
      const hourly = (await getJson(modelHistoryUrl(city, startDate, addDays(endDate, 1)))).hourly;
      if (!hourly || !Array.isArray(hourly.time)) throw new Error(`No previous-runs hourly for ${city.id}`);
      const hourIndex = buildHourIndex(hourly);
      const cityTmaxErrors = [];
      let cityBust = 0;
      let cityN = 0;
      for (const date of dates) {
        const t = truth[city.id]?.[date];
        if (!t || !num(t.tmax) || !num(t.tmin) || !num(t.precip)) continue;
        for (let lead = 1; lead <= 7; lead++) {
          const tmaxFc = [];
          const tminFc = [];
          const precipFc = [];
          for (const m of CORE_MODELS) {
            const kt = `temperature_2m_previous_day${lead}_${m}`;
            const kp = `precipitation_previous_day${lead}_${m}`;
            const dT = hourly[kt] ? dailyFromHourly(hourly, hourIndex, kt, date) : null;
            const dP = hourly[kp] ? dailyFromHourly(hourly, hourIndex, kp, date) : null;
            if (dT && num(dT.tmax)) {
              tmaxFc.push(dT.tmax);
              const err = dT.tmax - t.tmax;
              byModelTmax[m].push({ lead, err, threshold: THRESHOLD_TEMP });
              if (m === "ecmwf_ifs025") tmaxErrors.push({ lead, err, threshold: THRESHOLD_TEMP });
            }
            if (dT && num(dT.tmin)) tminFc.push(dT.tmin);
            if (dP && num(dP.precip)) {
              precipFc.push(dP.precip);
              const err = dP.precip - t.precip;
              byModelPrecip[m].push({ lead, err, threshold: THRESHOLD_RAIN });
              if (m === "ecmwf_ifs025") precipErrors.push({ lead, err, threshold: THRESHOLD_RAIN });
            }
          }
          if (tmaxFc.length) {
            const cons = tmaxFc.reduce((a, b) => a + b, 0) / tmaxFc.length;
            const err = cons - t.tmax;
            tmaxErrors.push({ lead, err, threshold: THRESHOLD_TEMP });
            consensusRecordsTmax.push({ lead, err, threshold: THRESHOLD_TEMP });
            cityTmaxErrors.push(Math.abs(err));
            cityN++;
            if (Math.abs(err) >= THRESHOLD_TEMP) {
              cityBust++;
              dailyMap.get(date).tmaxBusts++;
              if (events.length < 4000) {
                events.push({
                  cityId: city.id,
                  city: city.name,
                  state: city.state,
                  date,
                  lead,
                  target: "tmax",
                  forecast: r2(cons),
                  observed: r2(t.tmax),
                  error: r2(err),
                });
              }
            }
          }
          if (tminFc.length) {
            const cons = tminFc.reduce((a, b) => a + b, 0) / tminFc.length;
            tminErrors.push({ lead, err: cons - t.tmin, threshold: 1.5 });
          }
          if (precipFc.length) {
            const cons = precipFc.reduce((a, b) => a + b, 0) / precipFc.length;
            const err = cons - t.precip;
            precipErrors.push({ lead, err, threshold: THRESHOLD_RAIN });
            consensusRecordsPrecip.push({ lead, err, threshold: THRESHOLD_RAIN });
            const dm = dailyMap.get(date);
            dm.cases++;
            if (Math.abs(err) >= THRESHOLD_RAIN) {
              dm.rainBusts++;
              if (events.length < 4000) {
                events.push({
                  cityId: city.id,
                  city: city.name,
                  state: city.state,
                  date,
                  lead,
                  target: "precip",
                  forecast: r2(cons),
                  observed: r2(t.precip),
                  error: r2(err),
                });
              }
            }
          }
        }
      }
      if (cityTmaxErrors.length) {
        byCity.push({
          id: city.id,
          name: city.name,
          state: city.state,
          bustRate: r4(cityBust / cityN),
          mae: r2(cityTmaxErrors.reduce((a, b) => a + b, 0) / cityTmaxErrors.length),
          n: cityN,
        });
      }
      if (idx % 10 === 0) console.log(`[verify] cities ${idx}/${cities.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));

  const q = (recs) => ({
    p50: r2(quantile(recs.map((r) => Math.abs(r.err)), 0.5)),
    p75: r2(quantile(recs.map((r) => Math.abs(r.err)), 0.75)),
    p90: r2(quantile(recs.map((r) => Math.abs(r.err)), 0.9)),
    p95: r2(quantile(recs.map((r) => Math.abs(r.err)), 0.95)),
    p99: r2(quantile(recs.map((r) => Math.abs(r.err)), 0.99)),
  });

  const byModelRows = (acc) =>
    CORE_MODELS.map((m) => {
      const rs = acc[m];
      const n = rs.length;
      return {
        id: m,
        label: { ecmwf_ifs025: "ECMWF IFS", gfs_seamless: "GFS", icon_seamless: "ICON", gem_seamless: "GEM" }[m] ?? m,
        mae: r2(rs.reduce((a, r) => a + Math.abs(r.err), 0) / Math.max(1, n)),
        bias: r2(rs.reduce((a, r) => a + r.err, 0) / Math.max(1, n)),
        n,
      };
    });

  const compareRows = (records, byModel) => {
    const out = [];
    for (let lead = 1; lead <= 7; lead++) {
      const cons = records.filter((r) => r.lead === lead);
      if (!cons.length) continue;
      const row = {
        lead,
        consensus: r3(cons.reduce((a, r) => a + Math.abs(r.err), 0) / cons.length),
        n: cons.length,
      };
      for (const m of CORE_MODELS) {
        const rs = byModel[m].filter((r) => r.lead === lead);
        row[m] = rs.length ? r3(rs.reduce((a, r) => a + Math.abs(r.err), 0) / rs.length) : null;
      }
      out.push(row);
    }
    return out;
  };

  byCity.sort((a, b) => b.bustRate - a.bustRate);
  const daily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  events.sort((a, b) => Math.abs(b.error) - Math.abs(a.error));

  const lead7Consensus = metricRows(consensusRecordsTmax).find((r) => r.lead === 5);
  const lead7Ecmwf = (() => {
    const rs = tmaxErrors.filter((r) => r.lead === 5);
    return rs.length ? rs.filter((r) => Math.abs(r.err) >= r.threshold).length / rs.length : null;
  })();

  const output = {
    generatedAt: new Date().toISOString(),
    windowStart: startDate,
    windowEnd: endDate,
    windowLabel: WINDOW_LABEL,
    thresholdTemp: THRESHOLD_TEMP,
    thresholdRain: THRESHOLD_RAIN,
    totals: {
      cases: tmaxErrors.length,
      tmaxBusts: tmaxErrors.filter((r) => Math.abs(r.err) >= r.threshold).length,
      tminBusts: tminErrors.filter((r) => Math.abs(r.err) >= r.threshold).length,
      rainBusts: precipErrors.filter((r) => Math.abs(r.err) >= r.threshold).length,
    },
    tmax: {
      quantiles: q(tmaxErrors),
      byLead: metricRows(tmaxErrors),
      byCity,
      byModel: byModelRows(byModelTmax),
      consensusVsModels: compareRows(consensusRecordsTmax, byModelTmax),
    },
    tmin: {
      quantiles: q(tminErrors),
      byLead: metricRows(tminErrors),
    },
    precip: {
      quantiles: q(precipErrors),
      byLead: metricRows(precipErrors),
      byModel: byModelRows(byModelPrecip),
      consensusVsModels: compareRows(consensusRecordsPrecip, byModelPrecip),
    },
    daily,
    events: events.slice(0, 600),
    consensusBustRateLead5: r4(lead7Consensus?.bustRate ?? null),
    ecmwfBustRateLead5: r4(lead7Ecmwf),
  };

  fs.mkdirSync(OUT_DATA, { recursive: true });
  fs.writeFileSync(path.join(OUT_DATA, "verification.json"), JSON.stringify(output));
  console.log(`[verify] cases=${tmaxErrors.length} busts=${output.totals.tmaxBusts} events=${output.events.length}`);
  console.log(
    JSON.stringify(
      {
        tmaxByLead: output.tmax.byLead,
        precipByLead: output.precip.byLead,
        consensusVsModels: output.tmax.consensusVsModels,
        topCities: byCity.slice(0, 5),
        tmaxByModel: output.tmax.byModel,
      },
      null,
      1,
    ),
  );
  console.log(`[verify] done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
