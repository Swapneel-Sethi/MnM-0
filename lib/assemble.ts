import type {
  City,
  CityForecast,
  ConfidenceModelFile,
  DayForecast,
  EnsembleStats,
  ModelVals,
  NormalsFile,
  Snapshot,
  SnapshotMeta,
  TargetKey,
} from "./types";
import { ALL_MODEL_IDS, CORE_MODEL_IDS, MODELS } from "./models";
import { scoreDay, type ScoreFeatures } from "./score";
import { mean, quantile, round, stdev } from "./stats";
import { normalPrecip, normalTmax, normalTmin } from "./normals";
import { ensembleUrl, fetchJsonWithRetry, forecastUrl, normalizeLocations, runPool, type JsonFetcher } from "./om";

interface DailyBlock {
  time: string[];
  [key: string]: (number | null)[] | string[];
}

function asDaily(block: unknown): DailyBlock {
  return block as DailyBlock;
}

function valuesAt(block: DailyBlock, key: string, index: number): number | null {
  const arr = block[key];
  if (!Array.isArray(arr)) return null;
  const v = arr[index];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function ensembleStats(block: DailyBlock, index: number): EnsembleStats | null {
  if (!block) return null;
  const tmaxMembers: number[] = [];
  const tminMembers: number[] = [];
  const precipMembers: number[] = [];
  for (let m = 1; m <= 50; m++) {
    const tag = `member${String(m).padStart(2, "0")}`;
    const t = valuesAt(block, `temperature_2m_max_${tag}`, index);
    if (t !== null) tmaxMembers.push(t);
    const tn = valuesAt(block, `temperature_2m_min_${tag}`, index);
    if (tn !== null) tminMembers.push(tn);
    const p = valuesAt(block, `precipitation_sum_${tag}`, index);
    if (p !== null) precipMembers.push(p);
  }
  if (!tmaxMembers.length) return null;
  const n = tmaxMembers.length;
  return {
    n,
    tmaxMean: round(mean(tmaxMembers), 2),
    tmaxStd: round(stdev(tmaxMembers), 2),
    tmaxP10: round(quantile(tmaxMembers, 0.1), 2),
    tmaxP90: round(quantile(tmaxMembers, 0.9), 2),
    tminMean: round(mean(tminMembers), 2),
    tminStd: round(stdev(tminMembers), 2),
    precipMean: round(mean(precipMembers), 2),
    precipStd: round(stdev(precipMembers), 2),
    pRainAny: precipMembers.length ? round(precipMembers.filter((x) => x >= 1).length / precipMembers.length, 3) : null,
    pRain10: precipMembers.length ? round(precipMembers.filter((x) => x >= 10).length / precipMembers.length, 3) : null,
    pRain25: precipMembers.length ? round(precipMembers.filter((x) => x >= 25).length / precipMembers.length, 3) : null,
  };
}

export interface BuildSnapshotInput {
  cities: City[];
  fetcher: JsonFetcher;
  calibration: ConfidenceModelFile;
  normals: NormalsFile;
  now?: Date;
  source?: string;
  chunkSize?: number;
}

export async function buildSnapshot(input: BuildSnapshotInput): Promise<Snapshot> {
  const { cities, fetcher, calibration, normals } = input;
  const now = input.now ?? new Date();
  const chunkSize = input.chunkSize ?? 13;
  const groups: City[][] = [];
  for (let i = 0; i < cities.length; i += chunkSize) groups.push(cities.slice(i, i + chunkSize));

  const results = await runPool(groups, 1, async (group) => {
    const [fcRaw, ensRaw] = await Promise.all([
      fetchJsonWithRetry(fetcher, forecastUrl(group, 11)),
      fetchJsonWithRetry(fetcher, ensembleUrl(group, 11)),
    ]);
    const fcLocs = normalizeLocations(fcRaw);
    const ensLocs = normalizeLocations(ensRaw);
    return group.map((city, i) => ({
      city,
      fc: asDaily(fcLocs[i]?.daily),
      ens: ensLocs[i]?.daily ? asDaily(ensLocs[i].daily) : null,
    }));
  });

  const flat = results.flat();
  const allDates = flat[0]?.fc?.time ?? [];
  // Drop the current day so lead 1 is tomorrow, matching the previous runs lead semantics
  // used to calibrate the models (lead N means a forecast issued N days ahead).
  const dates = allDates.slice(1);
  const dateCount = dates.length;
  const validDateIst = dates[0] ?? "";

  const cityForecasts: CityForecast[] = flat.map(({ city, fc, ens }) => {
    const normalsCity = normals.cities[city.id];
    const rawDays: {
      date: string;
      lead: number;
      models: Record<string, ModelVals>;
      consensus: DayForecast["consensus"];
      spread: DayForecast["spread"];
      normal: DayForecast["normal"];
      ens: EnsembleStats | null;
    }[] = [];
    for (let d = 0; d <= dateCount; d++) {
      const date = fc.time[d];
      const lead = d;
      const models: Record<string, ModelVals> = {};
      for (const mid of ALL_MODEL_IDS) {
        models[mid] = {
          tmax: valuesAt(fc, `temperature_2m_max_${mid}`, d),
          tmin: valuesAt(fc, `temperature_2m_min_${mid}`, d),
          precip: valuesAt(fc, `precipitation_sum_${mid}`, d),
          wind: valuesAt(fc, `wind_speed_10m_max_${mid}`, d),
        };
      }
      const coreTmax = CORE_MODEL_IDS.map((m) => models[m].tmax).filter((x): x is number => x !== null);
      const coreTmin = CORE_MODEL_IDS.map((m) => models[m].tmin).filter((x): x is number => x !== null);
      const corePrecip = CORE_MODEL_IDS.map((m) => models[m].precip).filter((x): x is number => x !== null);
      const coreWind = CORE_MODEL_IDS.map((m) => models[m].wind).filter((x): x is number => x !== null);
      const consensus = {
        tmax: round(mean(coreTmax), 2),
        tmin: round(mean(coreTmin), 2),
        precip: round(mean(corePrecip), 2),
        wind: round(mean(coreWind), 2),
      };
      const spread = {
        tmax: round(stdev(coreTmax), 2),
        tmin: round(stdev(coreTmin), 2),
        precip: round(stdev(corePrecip), 2),
      };
      const normal = {
        tmax: normalTmax(normalsCity, date),
        tmin: normalTmin(normalsCity, date),
        precip: normalPrecip(normalsCity, date),
      };
      rawDays.push({ date, lead, models, consensus, spread, normal, ens: ens ? ensembleStats(ens, d) : null });
    }

    // rawDays[0] is the current day, kept only as the reference for the day 1 jump.
    const days: DayForecast[] = rawDays.slice(1).map((day, idx) => {
      const prev = rawDays[idx];
      const jump = {
        tmax:
          prev && day.consensus.tmax !== null && prev.consensus.tmax !== null
            ? round(day.consensus.tmax - prev.consensus.tmax, 2)
            : null,
        tmin:
          prev && day.consensus.tmin !== null && prev.consensus.tmin !== null
            ? round(day.consensus.tmin - prev.consensus.tmin, 2)
            : null,
        precip:
          prev && day.consensus.precip !== null && prev.consensus.precip !== null
            ? round(day.consensus.precip - prev.consensus.precip, 2)
            : null,
      };
      const anomTmax = day.normal.tmax !== null && day.consensus.tmax !== null ? day.consensus.tmax - day.normal.tmax : null;
      const anomTmin = day.normal.tmin !== null && day.consensus.tmin !== null ? day.consensus.tmin - day.normal.tmin : null;
      const anomPrecip =
        day.normal.precip !== null && day.consensus.precip !== null ? day.consensus.precip - day.normal.precip : null;
      const features: ScoreFeatures = {
        lead: day.lead,
        spreadTmax: day.spread.tmax,
        jumpTmax: jump.tmax,
        anomTmax,
        spreadTmin: day.spread.tmin,
        jumpTmin: jump.tmin,
        anomTmin,
        spreadPrecip: day.spread.precip,
        consensusPrecip: day.consensus.precip,
        jumpPrecip: jump.precip,
        anomPrecip,
      };
      const scored = scoreDay(features, calibration);
      const coreModels = CORE_MODEL_IDS.filter((m) => day.models[m].tmax !== null || day.models[m].precip !== null);
      return {
        date: day.date,
        lead: idx + 1,
        models: day.models,
        consensus: day.consensus,
        spread: day.spread,
        jump,
        normal: day.normal,
        ens: day.ens,
        pTmax: round(scored.pTmax, 4) as number,
        pTmin: round(scored.pTmin, 4) as number,
        pPrecip: round(scored.pPrecip, 4) as number,
        pBust: round(scored.pBust, 4) as number,
        confidence: scored.confidence,
        reasons: scored.reasons,
        extrapolated: scored.extrapolated,
        coreModels,
      };
    });

    return { city, days };
  });

  const meta: SnapshotMeta = {
    models: MODELS,
    coreModels: CORE_MODEL_IDS,
    leadDays: dateCount,
    calibrationWindow: `${calibration.windowStart} to ${calibration.windowEnd}`,
    calibrationTrainedAt: calibration.trainedAt,
    thresholdTemp: calibration.models.tmax.threshold,
    thresholdRain: calibration.models.precip.threshold,
    version: calibration.version,
  };

  return {
    generatedAt: now.toISOString(),
    validDateIst,
    firstLeadDate: dates[0] ?? "",
    lastLeadDate: dates[dates.length - 1] ?? "",
    source: input.source ?? "live",
    dataNote:
      "Live operational forecast fields from the Open-Meteo aggregation layer, covering the same global models used in medium range forecasting. Swap the URLs in lib/om.ts for NCMRWF NEPS endpoints in production.",
    cities: cityForecasts,
    meta,
  };
}

export function snapshotCitySummaries(snapshot: Snapshot): {
  id: string;
  name: string;
  state: string;
  stateCode: string;
  lat: number;
  lon: number;
  riskByLead: (number | null)[];
  worstLead: number | null;
  worstP: number | null;
  worstDate: string | null;
}[] {
  return snapshot.cities.map(({ city, days }) => {
    let worstP = -1;
    let worstLead: number | null = null;
    let worstDate: string | null = null;
    for (const d of days) {
      if (d.pBust !== null && d.pBust > worstP) {
        worstP = d.pBust;
        worstLead = d.lead;
        worstDate = d.date;
      }
    }
    return {
      id: city.id,
      name: city.name,
      state: city.state,
      stateCode: city.stateCode,
      lat: city.lat,
      lon: city.lon,
      riskByLead: days.map((d) => d.pBust),
      worstLead,
      worstP: worstP >= 0 ? worstP : null,
      worstDate,
    };
  });
}

export function isTargetKey(x: string): x is TargetKey {
  return x === "tmax" || x === "tmin" || x === "precip";
}
