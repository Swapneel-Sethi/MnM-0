// Day-of-year climatology helpers. The normals file stores a 366 entry array per city
// (including 29 February) keyed by calendar month and day so that leap and non leap
// years share the same index.

export const MD_KEYS: string[] = (() => {
  const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const out: string[] = [];
  for (let m = 1; m <= 12; m++) {
    for (let d = 1; d <= daysInMonth[m - 1]; d++) {
      out.push(`${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
  }
  return out;
})();

const MD_INDEX: Record<string, number> = Object.fromEntries(MD_KEYS.map((k, i) => [k, i]));

export function mdIndex(dateStr: string): number {
  const parts = dateStr.split("-");
  const key = `${parts[1]}-${parts[2]}`;
  const idx = MD_INDEX[key];
  if (idx === undefined) throw new Error(`Invalid month day: ${dateStr}`);
  return idx;
}

export interface CityNormals {
  tmax: (number | null)[];
  tmin: (number | null)[];
  precip: (number | null)[];
}

export function normalTmax(n: CityNormals | undefined, dateStr: string): number | null {
  if (!n) return null;
  const v = n.tmax[mdIndex(dateStr)];
  return typeof v === "number" ? v : null;
}

export function normalTmin(n: CityNormals | undefined, dateStr: string): number | null {
  if (!n) return null;
  const v = n.tmin[mdIndex(dateStr)];
  return typeof v === "number" ? v : null;
}

export function normalPrecip(n: CityNormals | undefined, dateStr: string): number | null {
  if (!n) return null;
  const v = n.precip[mdIndex(dateStr)];
  return typeof v === "number" ? v : null;
}

// Build smooth day-of-year normals from a list of {date, value} samples covering multiple years.
export function buildNormals(samples: { date: string; tmax: number | null; tmin: number | null; precip: number | null }[]): CityNormals {
  const tmaxBuckets: number[][] = Array.from({ length: 366 }, () => []);
  const tminBuckets: number[][] = Array.from({ length: 366 }, () => []);
  const precipBuckets: number[][] = Array.from({ length: 366 }, () => []);
  for (const s of samples) {
    const idx = mdIndex(s.date);
    if (typeof s.tmax === "number") tmaxBuckets[idx].push(s.tmax);
    if (typeof s.tmin === "number") tminBuckets[idx].push(s.tmin);
    if (typeof s.precip === "number") precipBuckets[idx].push(s.precip);
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const rawT = tmaxBuckets.map(avg);
  const rawMin = tminBuckets.map(avg);
  const rawP = precipBuckets.map(avg);
  return {
    tmax: smoothCircular(rawT, 7, 1),
    tmin: smoothCircular(rawMin, 7, 1),
    precip: smoothCircular(rawP, 7, 2),
  };
}

function smoothCircular(values: (number | null)[], halfWindow: number, digits: number): (number | null)[] {
  const n = values.length;
  const out: (number | null)[] = [];
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let cnt = 0;
    for (let k = -halfWindow; k <= halfWindow; k++) {
      const idx = ((i + k) % n + n) % n;
      const v = values[idx];
      if (typeof v === "number") {
        sum += v;
        cnt++;
      }
    }
    if (!cnt) {
      out.push(null);
    } else {
      const f = 10 ** digits;
      out.push(Math.round((sum / cnt) * f) / f);
    }
  }
  // fill gaps by nearest available value so lookups never fail
  for (let i = 0; i < n; i++) {
    if (out[i] === null) {
      for (let k = 1; k < n; k++) {
        const a = out[(i + k) % n];
        const b = out[(i - k + n) % n];
        if (typeof a === "number") {
          out[i] = a;
          break;
        }
        if (typeof b === "number") {
          out[i] = b;
          break;
        }
      }
    }
  }
  return out;
}
