// Refresh script: builds public/data/snapshot.json from live Open-Meteo endpoints.
// Run with: npx tsx scripts/refresh.ts
// All data is real operational NWP output. No synthetic values.

import fs from "node:fs";
import path from "node:path";
import { CITIES } from "../lib/cities";
import type { ConfidenceModelFile, NormalsFile, Snapshot } from "../lib/types";
import { buildSnapshot, snapshotCitySummaries } from "../lib/assemble";

const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "public", "data");

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(OUT_DIR, file), "utf8")) as T;
}

async function main() {
  const started = Date.now();
  const calibration = readJson<ConfidenceModelFile>("calibration.json");
  const normals = readJson<NormalsFile>("normals.json");

  const snapshot: Snapshot = await buildSnapshot({
    cities: CITIES,
    fetcher: async (url) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 120)}`);
      const json = await res.json();
      if (json && (json as { error?: boolean }).error) throw new Error(`API error ${url.slice(0, 120)}`);
      return json;
    },
    calibration,
    normals,
    source: "Open-Meteo live forecast, ensemble and previous-runs layer",
    chunkSize: 13,
  });

  fs.writeFileSync(path.join(OUT_DIR, "snapshot.json"), JSON.stringify(snapshot));
  const summaries = snapshotCitySummaries(snapshot);

  // Small map payload: per state the worst risk across its cities for each lead day.
  const byState = new Map<string, { stateCode: string; state: string; risk: (number | null)[]; cities: { id: string; name: string; lat: number; lon: number; risk: (number | null)[] }[] }>();
  for (const s of summaries) {
    const cur = byState.get(s.stateCode) ?? { stateCode: s.stateCode, state: s.state, risk: [], cities: [] };
    cur.cities.push({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, risk: s.riskByLead });
    if (!cur.risk.length) cur.risk = s.riskByLead.slice();
    else cur.risk = cur.risk.map((v, i) => {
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
        sampleDelhi: snapshot.cities.find((c) => c.city.id === "delhi")?.days.slice(0, 3).map((d) => ({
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
