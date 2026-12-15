#!/usr/bin/env node
// Data contract checks for the generated public/data files.
// Runs offline, no network needed.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const DATA = path.join(ROOT, "public", "data");

let failures = 0;
function check(name, cond, detail = "") {
  if (cond) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`FAIL  ${name}${detail ? " :: " + detail : ""}`);
  }
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(DATA, file), "utf8"));
}

function validNum(x) {
  return typeof x === "number" && Number.isFinite(x);
}

console.log("data files");
const calib = readJson("calibration.json");
const normals = readJson("normals.json");
const snapshot = readJson("snapshot.json");
const verification = readJson("verification.json");
const mapData = readJson("map.json");

console.log("calibration");
check("version set", typeof calib.version === "string" && calib.version.length > 0);
check("window set", /^\d{4}-\d{2}-\d{2}$/.test(calib.windowStart) && /^\d{4}-\d{2}-\d{2}$/.test(calib.windowEnd));
check("train cities >= 30", calib.trainCities >= 30, String(calib.trainCities));
for (const target of ["tmax", "tmin", "precip"]) {
  const m = calib.models?.[target];
  check(`${target} model exists`, Boolean(m));
  if (!m) continue;
  check(`${target} coefs length matches features`, m.coefs.length === m.features.length);
  check(`${target} means length matches features`, m.means.length === m.features.length);
  check(`${target} stds positive`, m.stds.every((s) => validNum(s) && s > 0));
  check(`${target} auc in (0.5, 1]`, validNum(m.metrics.auc) && m.metrics.auc > 0.5 && m.metrics.auc <= 1, String(m.metrics.auc));
  check(`${target} brier beats or matches climatology`, m.metrics.brier <= m.metrics.brierClimatology + 1e-9, `${m.metrics.brier} vs ${m.metrics.brierClimatology}`);
  check(`${target} test n > 100`, m.metrics.n > 100, String(m.metrics.n));
  check(`${target} byLead has 7 rows`, m.metrics.byLead.length === 7, String(m.metrics.byLead.length));
  const lead7 = m.metrics.byLead.find((b) => b.lead === 7);
  const lead1 = m.metrics.byLead.find((b) => b.lead === 1);
  if (lead7 && lead1) check(`${target} brier grows with lead`, lead7.brier >= lead1.brier * 0.8);
}
check("bands ordered", calib.bands.highMax < calib.bands.mediumMax);

console.log("normals");
const normalIds = Object.keys(normals.cities ?? {});
check("normals for all cities", normalIds.length >= 30, String(normalIds.length));
for (const id of normalIds.slice(0, 5)) {
  const n = normals.cities[id];
  check(`normals ${id} has 366 days`, n.tmax.length === 366 && n.tmin.length === 366 && n.precip.length === 366);
  check(`normals ${id} finite`, n.tmax.every(validNum) && n.tmin.every(validNum) && n.precip.every(validNum));
}

console.log("snapshot");
check("snapshot generatedAt iso", !Number.isNaN(Date.parse(snapshot.generatedAt)));
check("snapshot 10 or 11 lead days", snapshot.meta.leadDays >= 10 && snapshot.meta.leadDays <= 11, String(snapshot.meta.leadDays));
check("snapshot cities >= 30", snapshot.cities.length >= 30, String(snapshot.cities.length));
check("snapshot models 9", snapshot.meta.models.length === 9, String(snapshot.meta.models.length));
let badScores = 0;
let missingBust = 0;
let totalDays = 0;
for (const cf of snapshot.cities) {
  if (cf.days.length !== snapshot.meta.leadDays) badScores++;
  for (const d of cf.days) {
    totalDays++;
    if (d.pBust === null || !validNum(d.pBust)) missingBust++;
    if (validNum(d.pBust) && (d.pBust < 0 || d.pBust > 1)) badScores++;
    if (validNum(d.pTmax) && (d.pTmax < 0 || d.pTmax > 1)) badScores++;
    if (validNum(d.pTmin) && (d.pTmin < 0 || d.pTmin > 1)) badScores++;
    if (validNum(d.pPrecip) && (d.pPrecip < 0 || d.pPrecip > 1)) badScores++;
  }
}
check("all cities have full lead window", badScores === 0, String(badScores));
check("all days scored", missingBust === 0, String(missingBust));
check("total city days > 300", totalDays > 300, String(totalDays));
// confidence monotonic with pBust within a city
let monoViolations = 0;
for (const cf of snapshot.cities) {
  for (const d of cf.days) {
    if (!validNum(d.pBust) || !d.confidence) continue;
    const expected = d.pBust <= calib.bands.highMax ? "high" : d.pBust <= calib.bands.mediumMax ? "medium" : "low";
    if (expected !== d.confidence) monoViolations++;
  }
}
check("confidence matches bands", monoViolations === 0, String(monoViolations));
let anyReason = 0;
for (const cf of snapshot.cities) for (const d of cf.days) if (d.reasons && d.reasons.length) anyReason++;
check("reasons present on every day", anyReason === totalDays, `${anyReason}/${totalDays}`);

console.log("verification");
check("verification window", /^\d{4}-\d{2}-\d{2}$/.test(verification.windowStart));
check("tmax byLead 7 rows", verification.tmax.byLead.length === 7);
check("precip byLead 7 rows", verification.precip.byLead.length === 7);
check("tmax byCity populated", verification.tmax.byCity.length >= 30, String(verification.tmax.byCity.length));
check("tmax byModel 4 rows", verification.tmax.byModel.length === 4);
const l1 = verification.tmax.byLead[0];
const l7 = verification.tmax.byLead[6];
check("error grows with lead", l7.mae >= l1.mae, `${l1.mae} -> ${l7.mae}`);
check("events present", verification.events.length > 10, String(verification.events.length));
for (const e of verification.events.slice(0, 20)) {
  if (!validNum(e.error) || !validNum(e.forecast) || !validNum(e.observed)) {
    failures++;
    console.error("FAIL event shape", JSON.stringify(e));
    break;
  }
}

console.log("map");
check("map states all 36", mapData.states.length === 36, String(mapData.states.length));
check("map cities match snapshot", mapData.cities.length === snapshot.cities.length);
const stateCodes = new Set(mapData.states.map((s) => s.stateCode));
const geo = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "source", "india-states.geojson"), "utf8"));
const geoCodes = new Set(geo.features.map((f) => f.properties.code));
const missing = [...geoCodes].filter((c) => !stateCodes.has(c));
const extra = [...stateCodes].filter((c) => !geoCodes.has(c));
check("map state codes match geojson", missing.length === 0 && extra.length === 0, `missing=${missing} extra=${extra}`);

console.log("");
if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
} else {
  console.log("all checks passed");
}
