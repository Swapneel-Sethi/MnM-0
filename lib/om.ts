import type { City } from "./types";
import { ALL_MODEL_IDS, CORE_MODEL_IDS } from "./models";

export type JsonFetcher = (url: string) => Promise<unknown>;

export const TIMEZONE = "Asia/Kolkata";

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function latLon(cities: City[]): string {
  return `latitude=${cities.map((c) => c.lat).join(",")}&longitude=${cities.map((c) => c.lon).join(",")}`;
}

export function forecastUrl(cities: City[], forecastDays = 11): string {
  const daily = ["temperature_2m_max", "temperature_2m_min", "precipitation_sum", "wind_speed_10m_max"];
  return (
    `https://api.open-meteo.com/v1/forecast?${latLon(cities)}` +
    `&daily=${daily.join(",")}&models=${ALL_MODEL_IDS.join(",")}` +
    `&forecast_days=${forecastDays}&timezone=${encodeURIComponent(TIMEZONE)}`
  );
}

export function ensembleUrl(cities: City[], forecastDays = 11): string {
  // Two ensemble variables keep the request weight inside the free tier budget.
  const daily = ["temperature_2m_max", "precipitation_sum"];
  return (
    `https://ensemble-api.open-meteo.com/v1/ensemble?${latLon(cities)}` +
    `&daily=${daily.join(",")}&models=ecmwf_ifs025` +
    `&forecast_days=${forecastDays}&timezone=${encodeURIComponent(TIMEZONE)}`
  );
}

export function previousRunsUrl(cities: City[], pastDays: number, leads = [1, 2, 3, 4, 5, 6, 7]): string {
  const vars: string[] = [];
  for (let l = 0; l < leads.length; l++) vars.push(`temperature_2m_previous_day${leads[l]}`);
  for (let l = 0; l < leads.length; l++) vars.push(`precipitation_previous_day${leads[l]}`);
  return (
    `https://previous-runs-api.open-meteo.com/v1/forecast?${latLon(cities)}` +
    `&hourly=${vars.join(",")}&models=${CORE_MODEL_IDS.join(",")}` +
    `&past_days=${pastDays}&forecast_days=0&timezone=${encodeURIComponent(TIMEZONE)}` +
    `&temporal_resolution=hourly_3`
  );
}

export function archiveUrl(cities: City[], startDate: string, endDate: string, dailyVars: string[]): string {
  return (
    `https://archive-api.open-meteo.com/v1/archive?${latLon(cities)}` +
    `&start_date=${startDate}&end_date=${endDate}&daily=${dailyVars.join(",")}` +
    `&timezone=${encodeURIComponent(TIMEZONE)}`
  );
}

export function normalizeLocations(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  if (raw && typeof raw === "object") return [raw as Record<string, unknown>];
  return [];
}

export async function fetchJsonWithRetry(fetcher: JsonFetcher, url: string, attempts = 3): Promise<unknown> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetcher(url);
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function runPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  // Open-Meteo allows one concurrent request per IP, so the caller passes limit 1
  // in production. Results keep input order either way.
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = next++;
      if (idx >= items.length) break;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}
