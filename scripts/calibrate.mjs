#!/usr/bin/env node
// Trains the bust probability calibration model on real archived forecasts.
//
// Data used (all real, Open-Meteo):
//   * Daily truth: archive-api daily temperature_2m_max, temperature_2m_min, precipitation_sum
//   * Forecasts: previous-runs full hourly {temperature_2m,precipitation}_previous_day1..7 for the
//     four core models, aggregated to local Asia/Kolkata calendar days by max / min / sum.
//     Full hourly resolution matters for the daily minimum, because a 3 hourly sample can
//     miss the pre dawn minimum by a degree or more.
//   * Climatology normals: archive-api daily 2021 to 2025, smoothed day of year averages.
//
// Model: L2 regularised logistic regression on standardised features.
// Validation: strict time split. The last 14 days of the window are held out.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { omFetchJson, omStats } from "./lib/http.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DATA = path.join(ROOT, "data");

const TIMEZONE = "Asia/Kolkata";
const CORE_MODELS = ["ecmwf_ifs025", "gfs_seamless", "icon_seamless", "gem_seamless"];
const DAYS_BACK = 45;
const HOLD_OUT_DAYS = 14;
const NORMALS_START = "2021-01-01";
const NORMALS_END = "2025-12-31";

const FEATURES = {
  tmax: ["spreadTmax", "jumpTmax", "anomTmax", "leadNorm"],
  tmin: ["spreadTmin", "jumpTmin", "anomTmin", "leadNorm"],
  precip: ["logSpreadPrecip", "logConsensusPrecip", "logJumpPrecip", "logAnomPrecip", "leadNorm"],
};

// A day is a bust when the four model consensus misses the archived observation by at
// least the variable threshold. The thresholds sit near the 90th percentile of the
// archived error distribution, which keeps the bust base rate in the tail (roughly 3 to
// 8 percent of days) while still leaving enough events to learn a stable probability.
const THRESHOLDS = { tmax: 2.0, tmin: 2.0, precip: 8.0 };

function readCities() {
  const src = fs.readFileSync(path.join(ROOT, "lib", "cities.ts"), "utf8");
  const re = /\{ id: "([^"]+)", name: "([^"]+)", state: "([^"]+)", stateCode: "([^"]+)", lat: ([\d.]+), lon: ([\d.]+) \}/g;
  const cities = [];
  let m;
  while ((m = re.exec(src))) {
    cities.push({ id: m[1], name: m[2], state: m[3], stateCode: m[4], lat: Number(m[5]), lon: Number(m[6]) });
  }
  if (cities.length < 30) throw new Error(`Only parsed ${cities.length} cities from lib/cities.ts`);
  return cities;
}

const isoDate = (d) => d.toISOString().slice(0, 10);
function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return isoDate(dt);
}
function todayIST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const num = (x) => typeof x === "number" && Number.isFinite(x);
function mean(xs) {
  const v = xs.filter(num);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
function stdev(xs) {
  const v = xs.filter(num);
  if (v.length < 2) return null;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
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
function sigmoid(z) {
  if (z >= 0) {
    const e = Math.exp(-z);
    return 1 / (1 + e);
  }
  const e = Math.exp(z);
  return e / (1 + e);
}
const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

// ---------- normals ----------
const MD_KEYS = (() => {
  const dim = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const out = [];
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= dim[m - 1]; d++) out.push(`${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  return out;
})();
const MD_INDEX = Object.fromEntries(MD_KEYS.map((k, i) => [k, i]));
const mdIndex = (dateStr) => MD_INDEX[`${dateStr.slice(5, 7)}-${dateStr.slice(8, 10)}`];

function smoothCircular(values, halfWindow) {
  const n = values.length;
  const out = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let cnt = 0;
    for (let k = -halfWindow; k <= halfWindow; k++) {
      const v = values[((i + k) % n + n) % n];
      if (num(v)) {
        sum += v;
        cnt++;
      }
    }
    out[i] = cnt ? sum / cnt : null;
  }
  for (let i = 0; i < n; i++) {
    if (out[i] === null) {
      for (let k = 1; k < n; k++) {
        const a = out[(i + k) % n];
        const b = out[(i - k + n) % n];
        if (num(a)) {
          out[i] = a;
          break;
        }
        if (num(b)) {
          out[i] = b;
          break;
        }
      }
    }
  }
  return out.map((v) => (num(v) ? Math.round(v * 100) / 100 : null));
}

async function buildNormals(cities, target) {
  const normalsPath = path.join(OUT_DATA, "normals.json");
  const force = process.argv.includes("--force-normals");
  if (!force && fs.existsSync(normalsPath)) {
    const existing = JSON.parse(fs.readFileSync(normalsPath, "utf8"));
    if (existing.windowStart === NORMALS_START && existing.windowEnd === NORMALS_END && cities.every((c) => existing.cities?.[c.id])) {
      console.log(`[normals] reusing cached ${normalsPath}`);
      return existing.cities;
    }
  }
  console.log(`[normals] fetching ${NORMALS_START} to ${NORMALS_END} archive for ${cities.length} cities`);
  const result = {};
  for (const group of chunk(cities, 5)) {
    const lat = group.map((c) => c.lat).join(",");
    const lon = group.map((c) => c.lon).join(",");
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
      `&start_date=${NORMALS_START}&end_date=${NORMALS_END}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum` +
      `&timezone=${encodeURIComponent(TIMEZONE)}`;
    const raw = await omFetchJson(url);
    const locs = Array.isArray(raw) ? raw : [raw];
    group.forEach((city, i) => {
      const daily = locs[i]?.daily;
      if (!daily || !Array.isArray(daily.time)) throw new Error(`No archive daily block for ${city.id}`);
      const bt = Array.from({ length: 366 }, () => []);
      const bn = Array.from({ length: 366 }, () => []);
      const bp = Array.from({ length: 366 }, () => []);
      for (let d = 0; d < daily.time.length; d++) {
        const k = mdIndex(daily.time[d]);
        const tmax = daily.temperature_2m_max?.[d];
        const tmin = daily.temperature_2m_min?.[d];
        const pr = daily.precipitation_sum?.[d];
        if (num(tmax)) bt[k].push(tmax);
        if (num(tmin)) bn[k].push(tmin);
        if (num(pr)) bp[k].push(pr);
      }
      const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
      result[city.id] = {
        tmax: smoothCircular(bt.map(avg), 7),
        tmin: smoothCircular(bn.map(avg), 7),
        precip: smoothCircular(bp.map(avg), 7),
      };
    });
    console.log(`[normals] ${Object.keys(result).length}/${cities.length} cities`);
  }
  fs.mkdirSync(OUT_DATA, { recursive: true });
  fs.writeFileSync(
    normalsPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), windowStart: NORMALS_START, windowEnd: NORMALS_END, cities: result }),
  );
  console.log(`[normals] written ${normalsPath}`);
  return result;
}

// ---------- history rows ----------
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
  return { tmax: maxV, tmin: minV, precip: sumP };
}

function previousRunsUrl(city, startDate, endDate) {
  const vars = [];
  for (let l = 1; l <= 7; l++) vars.push(`temperature_2m_previous_day${l}`);
  for (let l = 1; l <= 7; l++) vars.push(`precipitation_previous_day${l}`);
  return (
    `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
    `&hourly=${vars.join(",")}&models=${CORE_MODELS.join(",")}` +
    `&start_date=${startDate}&end_date=${endDate}&timezone=${encodeURIComponent(TIMEZONE)}&temporal_resolution=hourly`
  );
}

async function loadTruth(cities, startDate, endDate) {
  console.log(`[truth] archive ${startDate} to ${endDate} for ${cities.length} cities`);
  const truth = {};
  for (const group of chunk(cities, 10)) {
    const lat = group.map((c) => c.lat).join(",");
    const lon = group.map((c) => c.lon).join(",");
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
      `&start_date=${startDate}&end_date=${endDate}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum` +
      `&timezone=${encodeURIComponent(TIMEZONE)}`;
    const raw = await omFetchJson(url);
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
  return truth;
}

function buildRows(city, hourly, truthCity, normalsCity, dates) {
  const rows = [];
  const hourIndex = buildHourIndex(hourly);
  const perDate = [];
  for (const date of dates) {
    const day = [];
    for (let lead = 1; lead <= 7; lead++) {
      const tmaxVals = [];
      const tminVals = [];
      const precipVals = [];
      for (const m of CORE_MODELS) {
        const kt = `temperature_2m_previous_day${lead}_${m}`;
        const kp = `precipitation_previous_day${lead}_${m}`;
        if (hourly[kt]) {
          const d = dailyFromHourly(hourly, hourIndex, kt, date);
          if (d && num(d.tmax)) tmaxVals.push(d.tmax);
          if (d && num(d.tmin)) tminVals.push(d.tmin);
        }
        if (hourly[kp]) {
          const dp = dailyFromHourly(hourly, hourIndex, kp, date);
          if (dp && num(dp.precip)) precipVals.push(dp.precip);
        }
      }
      day.push({
        lead,
        consensusTmax: mean(tmaxVals),
        consensusTmin: mean(tminVals),
        consensusPrecip: mean(precipVals),
        spreadTmax: stdev(tmaxVals),
        spreadTmin: stdev(tminVals),
        spreadPrecip: stdev(precipVals),
      });
    }
    perDate.push({ date, day });
  }

  // Jump is the change between consecutive lead days inside the same run, which is
  // exactly what the dashboard computes across adjacent lead days of one forecast.
  for (let di = 0; di < perDate.length; di++) {
    const { date, day } = perDate[di];
    const prevDay = di > 0 ? perDate[di - 1].day : null;
    const truthDay = truthCity?.[date];
    if (!truthDay || !num(truthDay.tmax) || !num(truthDay.tmin) || !num(truthDay.precip)) continue;
    for (let li = 0; li < day.length; li++) {
      const d = day[li];
      const p = prevDay && li > 0 ? prevDay[li - 1] : null;
      const jumpTmax = p && num(d.consensusTmax) && num(p.consensusTmax) ? d.consensusTmax - p.consensusTmax : null;
      const jumpTmin = p && num(d.consensusTmin) && num(p.consensusTmin) ? d.consensusTmin - p.consensusTmin : null;
      const jumpPrecip = p && num(d.consensusPrecip) && num(p.consensusPrecip) ? d.consensusPrecip - p.consensusPrecip : null;
      const nT = normalsCity?.tmax?.[mdIndex(date)];
      const nN = normalsCity?.tmin?.[mdIndex(date)];
      const nP = normalsCity?.precip?.[mdIndex(date)];
      rows.push({
        city: city.id,
        date,
        lead: d.lead,
        spreadTmax: d.spreadTmax,
        jumpTmax,
        anomTmax: num(d.consensusTmax) && num(nT) ? d.consensusTmax - nT : null,
        spreadTmin: d.spreadTmin,
        jumpTmin,
        anomTmin: num(d.consensusTmin) && num(nN) ? d.consensusTmin - nN : null,
        spreadPrecip: d.spreadPrecip,
        consensusPrecip: d.consensusPrecip,
        jumpPrecip,
        anomPrecip: num(d.consensusPrecip) && num(nP) ? d.consensusPrecip - nP : null,
        leadNorm: (Math.min(Math.max(d.lead, 1), 7) - 4) / 4,
        consensusTmax: d.consensusTmax,
        consensusTmin: d.consensusTmin,
        obsTmax: truthDay.tmax,
        obsTmin: truthDay.tmin,
        obsPrecip: truthDay.precip,
        errTmax: num(d.consensusTmax) ? d.consensusTmax - truthDay.tmax : null,
        errTmin: num(d.consensusTmin) ? d.consensusTmin - truthDay.tmin : null,
        errPrecip: num(d.consensusPrecip) ? d.consensusPrecip - truthDay.precip : null,
      });
    }
  }
  return rows;
}

// ---------- logistic regression ----------
// The feature transforms below must stay identical to featuresFor in lib/score.ts.
function featureVector(target, row) {
  const logMag = (x) => (num(x) ? Math.log1p(Math.abs(x)) : 0);
  const mag = (x) => (num(x) ? Math.abs(x) : 0);
  if (target === "tmax") return [row.spreadTmax ?? 0, mag(row.jumpTmax), mag(row.anomTmax), row.leadNorm];
  if (target === "tmin") return [row.spreadTmin ?? 0, mag(row.jumpTmin), mag(row.anomTmin), row.leadNorm];
  return [
    logMag(row.spreadPrecip),
    logMag(row.consensusPrecip),
    logMag(row.jumpPrecip),
    logMag(row.anomPrecip),
    row.leadNorm,
  ];
}

function labelFor(target, row, threshold) {
  if (target === "tmax") return num(row.errTmax) && Math.abs(row.errTmax) >= threshold ? 1 : 0;
  if (target === "tmin") return num(row.errTmin) && Math.abs(row.errTmin) >= threshold ? 1 : 0;
  return num(row.errPrecip) && Math.abs(row.errPrecip) >= threshold ? 1 : 0;
}

function validFor(target, row) {
  if (target === "tmax") return num(row.errTmax) && num(row.spreadTmax);
  if (target === "tmin") return num(row.errTmin) && num(row.spreadTmin);
  return num(row.errPrecip) && num(row.spreadPrecip);
}

function trainLogistic(X, y, { l2 = 1.0, epochs = 700, lr = 0.25 } = {}) {
  // mini batch gradient descent with deterministic shuffling
  const n = X.length;
  const d = X[0].length;
  const w = new Array(d).fill(0);
  let b = 0;
  const batch = 512;
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let start = 0; start < n; start += batch) {
      const end = Math.min(n, start + batch);
      const gradW = new Array(d).fill(0);
      let gradB = 0;
      for (let k = start; k < end; k++) {
        const row = X[order[k]];
        let z = b;
        for (let j = 0; j < d; j++) z += w[j] * row[j];
        const err = sigmoid(z) - y[order[k]];
        gradB += err;
        for (let j = 0; j < d; j++) gradW[j] += err * row[j];
      }
      const m = end - start;
      for (let j = 0; j < d; j++) w[j] -= lr * (gradW[j] / m + (l2 * w[j]) / n);
      b -= lr * (gradB / m);
    }
  }
  return { w, b };
}

function aucScore(scores, labels) {
  const pairs = scores
    .map((s, i) => [Number.isFinite(s) ? s : 0.5, labels[i]])
    .sort((a, b) => a[0] - b[0]);
  let pos = 0;
  let neg = 0;
  for (const [, l] of pairs) l === 1 ? pos++ : neg++;
  if (!pos || !neg) return null;
  let rankSum = 0;
  let i = 0;
  while (i < pairs.length) {
    let j = i;
    while (j < pairs.length && pairs[j][0] === pairs[i][0]) j++;
    if (j === i) j = i + 1;
    const avgRank = (i + j + 1) / 2;
    for (let k = i; k < j; k++) if (pairs[k][1] === 1) rankSum += avgRank;
    i = j;
  }
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg);
}

function evaluate(target, model, rows, threshold, means, stds) {
  const preds = [];
  const labels = [];
  const leads = [];
  for (const row of rows) {
    if (!validFor(target, row)) continue;
    const x = featureVector(target, row).map((v, j) => {
      const z = (v - means[j]) / (stds[j] || 1);
      return Number.isFinite(z) ? Math.max(-6, Math.min(6, z)) : 0;
    });
    let z = model.b;
    for (let j = 0; j < x.length; j++) z += model.w[j] * x[j];
    const p = sigmoid(z);
    preds.push(Number.isFinite(p) ? p : 0.5);
    labels.push(labelFor(target, row, threshold));
    leads.push(row.lead);
  }
  const n = preds.length;
  const positives = labels.reduce((a, b) => a + b, 0);
  const positiveRate = positives / Math.max(1, n);
  const brier = preds.reduce((a, p, i) => a + (p - labels[i]) ** 2, 0) / Math.max(1, n);
  const brierClimatology = positiveRate * (1 - positiveRate);
  const auc = aucScore(preds, labels);

  const binCount = 6;
  const bins = Array.from({ length: binCount }, () => ({ sumP: 0, obs: 0, n: 0 }));
  preds.forEach((p, i) => {
    const b = Math.min(binCount - 1, Math.floor(p * binCount));
    bins[b].sumP += p;
    bins[b].obs += labels[i];
    bins[b].n++;
  });
  const reliability = bins
    .filter((b) => b.n > 0)
    .map((b) => ({ pMean: Math.round((b.sumP / b.n) * 1000) / 1000, observed: Math.round((b.obs / b.n) * 1000) / 1000, n: b.n }));

  const byLead = [];
  for (let lead = 1; lead <= 7; lead++) {
    const idx = leads.map((l, i) => (l === lead ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const p = idx.map((i) => preds[i]);
    const y = idx.map((i) => labels[i]);
    byLead.push({
      lead,
      auc: aucScore(p, y),
      brier: p.reduce((a, v, k) => a + (v - y[k]) ** 2, 0) / p.length,
      n: p.length,
      positiveRate: y.reduce((a, v) => a + v, 0) / p.length,
      meanPredicted: p.reduce((a, v) => a + v, 0) / p.length,
    });
  }

  const sortedIdx = preds.map((p, i) => i).sort((a, b) => preds[b] - preds[a]);
  const topN = Math.max(1, Math.round(n * 0.1));
  const topIdx = sortedIdx.slice(0, topN);
  const topObs = topIdx.reduce((a, i) => a + labels[i], 0);
  const topDecile = {
    thresholdP: Math.round(preds[sortedIdx[Math.max(0, topN - 1)]] * 1000) / 1000,
    observedRate: Math.round((topObs / topN) * 1000) / 1000,
    shareOfBustsCaptured: positives ? Math.round((topObs / positives) * 1000) / 1000 : 0,
    n: topN,
  };

  return {
    n,
    positiveRate: Math.round(positiveRate * 1000) / 1000,
    auc: auc === null ? 0 : Math.round(auc * 1000) / 1000,
    brier: Math.round(brier * 10000) / 10000,
    brierClimatology: Math.round(brierClimatology * 10000) / 10000,
    reliability,
    byLead: byLead.map((b) => ({
      ...b,
      auc: b.auc === null ? null : Math.round(b.auc * 1000) / 1000,
      brier: Math.round(b.brier * 10000) / 10000,
      positiveRate: Math.round(b.positiveRate * 1000) / 1000,
      meanPredicted: Math.round(b.meanPredicted * 1000) / 1000,
    })),
    topDecile,
  };
}

function fitAndEvaluate(target, rows, threshold) {
  const usable = rows.filter((r) => validFor(target, r));
  const dates = [...new Set(usable.map((r) => r.date))].sort();
  const cutIdx = Math.max(1, dates.length - HOLD_OUT_DAYS);
  const cutDate = dates[cutIdx] ?? dates[dates.length - 1];
  const train = usable.filter((r) => r.date < cutDate);
  const test = usable.filter((r) => r.date >= cutDate);
  console.log(`[${target}] usable=${usable.length} train=${train.length} test=${test.length} cut=${cutDate}`);
  if (train.length < 200 || test.length < 50) throw new Error(`Not enough rows for ${target}: train=${train.length} test=${test.length}`);

  const Xraw = train.map((r) => featureVector(target, r));
  const d = Xraw[0].length;
  const means = Array.from({ length: d }, (_, j) => mean(Xraw.map((x) => x[j])) ?? 0);
  const stds = Array.from({ length: d }, (_, j) => stdev(Xraw.map((x) => x[j])) ?? 1);
  const X = Xraw.map((x) =>
    x.map((v, j) => {
      const z = (v - means[j]) / (stds[j] || 1);
      return Number.isFinite(z) ? Math.max(-6, Math.min(6, z)) : 0;
    }),
  );
  const y = train.map((r) => labelFor(target, r, threshold));
  const model = trainLogistic(X, y, { l2: 1.0, epochs: 500, lr: 0.3 });
  const metrics = evaluate(target, model, test, threshold, means, stds);
  console.log(
    `[${target}] test n=${metrics.n} base=${metrics.positiveRate} auc=${metrics.auc} brier=${metrics.brier} clim=${metrics.brierClimatology} top10=${metrics.topDecile.observedRate}`,
  );
  return {
    target,
    threshold,
    unit: target === "precip" ? "mm" : "C",
    features: FEATURES[target],
    means: means.map((v) => Math.round(v * 10000) / 10000),
    stds: stds.map((v) => Math.round(v * 10000) / 10000),
    coefs: model.w.map((v) => Math.round(v * 10000) / 10000),
    intercept: Math.round(model.b * 10000) / 10000,
    l2: 1.0,
    trainN: train.length,
    testN: test.length,
    metrics,
  };
}

function errorQuantiles(rows, key) {
  const errs = rows.map((r) => r[key]).filter(num).map(Math.abs);
  return {
    p50: Math.round(quantile(errs, 0.5) * 100) / 100,
    p75: Math.round(quantile(errs, 0.75) * 100) / 100,
    p90: Math.round(quantile(errs, 0.9) * 100) / 100,
    p95: Math.round(quantile(errs, 0.95) * 100) / 100,
    p99: Math.round(quantile(errs, 0.99) * 100) / 100,
  };
}

function bustRateByThreshold(rows, key, thresholds) {
  const out = {};
  for (const t of thresholds) {
    const errs = rows.map((r) => r[key]).filter(num).map(Math.abs);
    out[String(t)] = Math.round((errs.filter((e) => e >= t).length / Math.max(1, errs.length)) * 1000) / 1000;
  }
  return out;
}

async function main() {
  const t0 = Date.now();
  const today = todayIST();
  const endDate = addDays(today, -2);
  const startDate = addDays(endDate, -(DAYS_BACK - 1));
  const cities = readCities();
  console.log(`[calibrate] window ${startDate} .. ${endDate} cities=${cities.length} models=${CORE_MODELS.length}`);

  fs.mkdirSync(OUT_DATA, { recursive: true });
  const normals = await buildNormals(cities);
  const truth = await loadTruth(cities, startDate, endDate);
  const dates = [];
  for (let d = startDate; d <= endDate; d = addDays(d, 1)) dates.push(d);

  const allRows = [];
  for (let ci = 0; ci < cities.length; ci++) {
    const city = cities[ci];
    const raw = await omFetchJson(previousRunsUrl(city, startDate, addDays(endDate, 1)));
    const hourly = raw.hourly;
    if (!hourly || !Array.isArray(hourly.time)) throw new Error(`No previous-runs hourly for ${city.id}`);
    const rows = buildRows(city, hourly, truth[city.id], normals[city.id], dates);
    allRows.push(...rows);
    if ((ci + 1) % 10 === 0) console.log(`[rows] cities ${ci + 1}/${cities.length} rows=${allRows.length} quota=${JSON.stringify(omStats())}`);
  }
  console.log(`[rows] total ${allRows.length}`);

  const tmaxFit = fitAndEvaluate("tmax", allRows, THRESHOLDS.tmax);
  const tminFit = fitAndEvaluate("tmin", allRows, THRESHOLDS.tmin);
  const precipFit = fitAndEvaluate("precip", allRows, THRESHOLDS.precip);

  const leadCoefPerDay = (fit) => {
    const idx = fit.features.indexOf("leadNorm");
    return idx >= 0 ? fit.coefs[idx] / 4 : 0;
  };
  const slopeByTarget = {
    tmax: Math.round(Math.max(0, leadCoefPerDay(tmaxFit)) * 10000) / 10000,
    tmin: Math.round(Math.max(0, leadCoefPerDay(tminFit)) * 10000) / 10000,
    precip: Math.round(Math.max(0, leadCoefPerDay(precipFit)) * 10000) / 10000,
  };

  const calib = {
    version: `calib-${today}`,
    trainedAt: new Date().toISOString(),
    windowStart: startDate,
    windowEnd: endDate,
    testStart: addDays(endDate, -(HOLD_OUT_DAYS - 1)),
    trainCities: cities.length,
    trainRows: tmaxFit.trainN,
    testRows: tmaxFit.testN,
    bands: { highMax: 0.35, mediumMax: 0.6 },
    models: { tmax: tmaxFit, tmin: tminFit, precip: precipFit },
    extrapolation: { maxLead: 7, slopeByTarget },
    diagnostics: {
      tempErrorQuantiles: errorQuantiles(allRows, "errTmax"),
      rainErrorQuantiles: errorQuantiles(allRows, "errPrecip"),
      bustRateByThresholdTemp: bustRateByThreshold(allRows, "errTmax", [1, 1.5, 2, 2.5, 3]),
      bustRateByThresholdRain: bustRateByThreshold(allRows, "errPrecip", [2, 5, 8, 10, 15]),
    },
    dataSources: [
      "archive-api.open-meteo.com daily truth and 2021 to 2025 climatology",
      "previous-runs-api.open-meteo.com hourly previous_day1..7 for ecmwf_ifs025, gfs_seamless, icon_seamless, gem_seamless",
    ],
    notes: [
      "A day is a bust when the four model consensus misses the archived observation by at least 2 C on daily maximum temperature, 2 C on daily minimum temperature or 8 mm on daily rainfall. The temperature and rain thresholds sit near the 90th percentile of archived forecast error.",
      "Probabilities are calibrated on the most recent 45 days and validated on the final 14 days held out in time.",
      "Only real operational forecast fields are used. No synthetic data is generated anywhere in the pipeline.",
    ],
  };

  fs.writeFileSync(path.join(OUT_DATA, "calibration.json"), JSON.stringify(calib, null, 1));
  console.log(`[calibrate] quota ${JSON.stringify(omStats())} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  console.log(
    JSON.stringify(
      {
        tmax: calib.models.tmax.metrics,
        tmin: calib.models.tmin.metrics,
        precip: calib.models.precip.metrics,
        diagnostics: calib.diagnostics,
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
