import type { Confidence, ConfidenceModelFile, Direction, LogisticModel, Reason, TargetKey } from "./types";
import { clamp, sigmoid } from "./stats";

export interface ScoreFeatures {
  lead: number;
  spreadTmax: number | null;
  jumpTmax: number | null;
  anomTmax: number | null;
  spreadTmin: number | null;
  jumpTmin: number | null;
  anomTmin: number | null;
  spreadPrecip: number | null;
  consensusPrecip: number | null;
  jumpPrecip: number | null;
  anomPrecip: number | null;
}

export const FEATURE_NAMES: Record<TargetKey, string[]> = {
  tmax: ["spreadTmax", "jumpTmax", "anomTmax", "leadNorm"],
  tmin: ["spreadTmin", "jumpTmin", "anomTmin", "leadNorm"],
  precip: ["logSpreadPrecip", "logConsensusPrecip", "logJumpPrecip", "logAnomPrecip", "leadNorm"],
};

export const TARGET_LABEL: Record<TargetKey, string> = {
  tmax: "Maximum temperature",
  tmin: "Minimum temperature",
  precip: "Rainfall",
};

function logSafe(x: number | null): number | null {
  if (x === null || !Number.isFinite(x)) return null;
  return Math.log1p(Math.max(0, x));
}

function logMag(x: number | null): number | null {
  if (x === null || !Number.isFinite(x)) return null;
  return Math.log1p(Math.abs(x));
}

function absOrNull(x: number | null): number | null {
  if (x === null || !Number.isFinite(x)) return null;
  return Math.abs(x);
}

export function leadNorm(lead: number): number {
  const capped = Math.min(Math.max(lead, 1), 7);
  return (capped - 4) / 4;
}

export function featuresFor(target: TargetKey, f: ScoreFeatures): (number | null)[] {
  if (target === "tmax") return [f.spreadTmax, absOrNull(f.jumpTmax), absOrNull(f.anomTmax), leadNorm(f.lead)];
  if (target === "tmin") return [f.spreadTmin, absOrNull(f.jumpTmin), absOrNull(f.anomTmin), leadNorm(f.lead)];
  return [
    logSafe(f.spreadPrecip),
    logSafe(f.consensusPrecip),
    logMag(f.jumpPrecip),
    logMag(f.anomPrecip),
    leadNorm(f.lead),
  ];
}

export interface Contribution {
  name: string;
  raw: number | null;
  z: number;
  contribution: number;
}

export interface LogitResult {
  probability: number;
  logit: number;
  contributions: Contribution[];
}

export function logisticPredict(model: LogisticModel, raw: (number | null)[]): LogitResult {
  let logit = model.intercept;
  const contributions: Contribution[] = [];
  for (let i = 0; i < model.features.length; i++) {
    const name = model.features[i];
    const x = raw[i];
    let z = 0;
    if (x !== null && Number.isFinite(x)) {
      const sd = model.stds[i] || 1;
      z = clamp((x - model.means[i]) / sd, -6, 6);
    }
    const contribution = model.coefs[i] * z;
    logit += contribution;
    contributions.push({ name, raw: x, z, contribution });
  }
  return { probability: sigmoid(logit), logit, contributions };
}

export function confidenceBand(p: number, bands: { highMax: number; mediumMax: number }): Confidence {
  if (p <= bands.highMax) return "high";
  if (p <= bands.mediumMax) return "medium";
  return "low";
}

function detailText(target: TargetKey, name: string, raw: number | null, lead: number, dir: Direction): string {
  const risky = dir === "risk";
  const has = raw !== null && Number.isFinite(raw);
  const mm = (v: number) => Math.expm1(Math.max(0, Math.abs(v))).toFixed(1);
  switch (name) {
    case "spreadTmax":
      return has
        ? risky
          ? `Models disagree on the maximum temperature by about ${Math.abs(raw).toFixed(1)} degrees`
          : `Models agree on the maximum temperature within ${Math.abs(raw).toFixed(1)} degrees`
        : "Model agreement on the maximum temperature is unavailable";
    case "spreadTmin":
      return has
        ? risky
          ? `Models disagree on the minimum temperature by about ${Math.abs(raw).toFixed(1)} degrees`
          : `Models agree on the minimum temperature within ${Math.abs(raw).toFixed(1)} degrees`
        : "Model agreement on the minimum temperature is unavailable";
    case "jumpTmax":
      return has
        ? `The maximum temperature forecast shifts ${Math.abs(raw).toFixed(1)} degrees from the previous day`
        : "Day to day change in the maximum temperature is unavailable";
    case "jumpTmin":
      return has
        ? `The minimum temperature forecast shifts ${Math.abs(raw).toFixed(1)} degrees from the previous day`
        : "Day to day change in the minimum temperature is unavailable";
    case "anomTmax":
      return has
        ? `The forecast is about ${Math.abs(raw).toFixed(1)} degrees away from the seasonal normal`
        : "Distance from the seasonal normal is unavailable";
    case "anomTmin":
      return has
        ? `The forecast is about ${Math.abs(raw).toFixed(1)} degrees away from the seasonal normal`
        : "Distance from the seasonal normal is unavailable";
    case "logSpreadPrecip":
      return has
        ? risky
          ? `Models disagree on rainfall by about ${mm(raw)} mm`
          : `Models agree on rainfall within ${mm(raw)} mm`
        : "Model agreement on rainfall is unavailable";
    case "logConsensusPrecip":
      return has
        ? risky
          ? `Models point to about ${mm(raw)} mm of rain, a wet signal that is hard to pin down`
          : `The rain signal is small, about ${mm(raw)} mm`
        : "Rainfall signal is unavailable";
    case "logJumpPrecip":
      return has
        ? `The rainfall forecast shifts by about ${mm(raw)} mm from the previous day`
        : "Day to day change in rainfall is unavailable";
    case "logAnomPrecip":
      return has
        ? `Rainfall is about ${mm(raw)} mm away from the seasonal normal`
        : "Distance from the rainfall normal is unavailable";
    case "leadNorm": {
      const dayWord = lead === 1 ? "day" : "days";
      return risky
        ? `A lead time of ${lead} ${dayWord} lowers forecast skill`
        : `A short lead time of ${lead} ${dayWord} keeps skill higher`;
    }
    default:
      return risky ? `${TARGET_LABEL[target]} risk signal` : `${TARGET_LABEL[target]} stabilising signal`;
  }
}

export interface DayScore {
  pTmax: number;
  pTmin: number;
  pPrecip: number;
  pBust: number;
  confidence: Confidence;
  reasons: Reason[];
  extrapolated: boolean;
}

export function scoreDay(f: ScoreFeatures, calib: ConfidenceModelFile): DayScore {
  const targets: TargetKey[] = ["tmax", "tmin", "precip"];
  const probs: Record<TargetKey, number> = { tmax: 0, tmin: 0, precip: 0 };
  const reasons: Reason[] = [];
  const maxLead = calib.extrapolation.maxLead;
  const extrapolated = f.lead > maxLead;

  for (const target of targets) {
    const model = calib.models[target];
    const result = logisticPredict(model, featuresFor(target, f));
    let p = result.probability;
    if (extrapolated && f.lead > maxLead) {
      const slope = calib.extrapolation.slopeByTarget[target] ?? 0;
      p = sigmoid(result.logit + slope * (f.lead - maxLead));
    }
    probs[target] = p;
    for (const c of result.contributions) {
      if (c.name === "leadNorm" && Math.abs(c.contribution) < 0.12) continue;
      const dir: Direction = c.contribution >= 0 ? "risk" : "calm";
      reasons.push({
        label: TARGET_LABEL[target],
        detail: detailText(target, c.name, c.raw, f.lead, dir),
        weight: Math.round(c.contribution * 100) / 100,
        dir,
      });
    }
  }

  // The lead time term is shared by every target, so drop repeated sentences and keep
  // the strongest contribution for each distinct reason.
  const deduped: Reason[] = [];
  for (const r of reasons) {
    const existing = deduped.find((x) => x.detail === r.detail);
    if (!existing) deduped.push(r);
    else if (Math.abs(r.weight) > Math.abs(existing.weight)) deduped[deduped.indexOf(existing)] = r;
  }
  const risk = deduped.filter((r) => r.dir === "risk").sort((a, b) => b.weight - a.weight).slice(0, 5);
  const calm = deduped.filter((r) => r.dir === "calm").sort((a, b) => a.weight - b.weight).slice(0, 2);
  const pBust = Math.max(probs.tmax, probs.tmin, probs.precip);
  return {
    pTmax: probs.tmax,
    pTmin: probs.tmin,
    pPrecip: probs.precip,
    pBust,
    confidence: confidenceBand(pBust, calib.bands),
    reasons: [...risk, ...calm],
    extrapolated,
  };
}
