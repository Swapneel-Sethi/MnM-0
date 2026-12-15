export type TargetKey = "tmax" | "tmin" | "precip";
export type Confidence = "high" | "medium" | "low";
export type Direction = "risk" | "calm";

export interface City {
  id: string;
  name: string;
  state: string;
  stateCode: string;
  lat: number;
  lon: number;
}

export interface ModelMeta {
  id: string;
  label: string;
  centre: string;
  core: boolean;
}

export interface ModelVals {
  tmax: number | null;
  tmin: number | null;
  precip: number | null;
  wind: number | null;
}

export interface EnsembleStats {
  n: number;
  tmaxMean: number | null;
  tmaxStd: number | null;
  tmaxP10: number | null;
  tmaxP90: number | null;
  tminMean: number | null;
  tminStd: number | null;
  precipMean: number | null;
  precipStd: number | null;
  pRainAny: number | null;
  pRain10: number | null;
  pRain25: number | null;
}

export interface Reason {
  label: string;
  detail: string;
  weight: number;
  dir: Direction;
}

export interface DayForecast {
  date: string;
  lead: number;
  models: Record<string, ModelVals>;
  consensus: { tmax: number | null; tmin: number | null; precip: number | null; wind: number | null };
  spread: { tmax: number | null; tmin: number | null; precip: number | null };
  jump: { tmax: number | null; tmin: number | null; precip: number | null };
  normal: { tmax: number | null; tmin: number | null; precip: number | null };
  ens: EnsembleStats | null;
  pTmax: number | null;
  pTmin: number | null;
  pPrecip: number | null;
  pBust: number | null;
  confidence: Confidence | null;
  reasons: Reason[];
  extrapolated: boolean;
  coreModels: string[];
}

export interface CityForecast {
  city: City;
  days: DayForecast[];
}

export interface SnapshotMeta {
  models: ModelMeta[];
  coreModels: string[];
  leadDays: number;
  calibrationWindow: string;
  calibrationTrainedAt: string;
  thresholdTemp: number;
  thresholdRain: number;
  version: string;
}

export interface Snapshot {
  generatedAt: string;
  validDateIst: string;
  firstLeadDate: string;
  lastLeadDate: string;
  source: string;
  dataNote: string;
  cities: CityForecast[];
  meta: SnapshotMeta;
}

export interface ReliabilityBin {
  pMean: number;
  observed: number;
  n: number;
}

export interface LeadMetric {
  lead: number;
  auc: number | null;
  brier: number;
  n: number;
  positiveRate: number;
  meanPredicted: number;
}

export interface ModelMetrics {
  n: number;
  positiveRate: number;
  auc: number;
  brier: number;
  brierClimatology: number;
  reliability: ReliabilityBin[];
  byLead: LeadMetric[];
  topDecile: { thresholdP: number; observedRate: number; shareOfBustsCaptured: number; n: number };
}

export interface LogisticModel {
  target: TargetKey;
  threshold: number;
  unit: string;
  features: string[];
  means: number[];
  stds: number[];
  coefs: number[];
  intercept: number;
  l2: number;
  metrics: ModelMetrics;
}

export interface ConfidenceModelFile {
  version: string;
  trainedAt: string;
  windowStart: string;
  windowEnd: string;
  testStart: string;
  trainCities: number;
  trainRows: number;
  testRows: number;
  bands: { highMax: number; mediumMax: number };
  models: {
    tmax: LogisticModel;
    tmin: LogisticModel;
    precip: LogisticModel;
  };
  extrapolation: { maxLead: number; slopeByTarget: Record<TargetKey, number> };
  diagnostics: {
    tempErrorQuantiles: Quantiles;
    rainErrorQuantiles: Quantiles;
    bustRateByThresholdTemp: Record<string, number>;
    bustRateByThresholdRain: Record<string, number>;
  };
  dataSources: string[];
  notes: string[];
}

export interface Quantiles {
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
}

export interface NormalsFile {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  cities: Record<string, { tmax: (number | null)[]; tmin: (number | null)[]; precip: (number | null)[] }>;
}

export interface VerificationEvent {
  cityId: string;
  city: string;
  state: string;
  date: string;
  lead: number;
  target: TargetKey;
  forecast: number;
  observed: number;
  error: number;
}

export interface LeadRow {
  lead: number;
  mae: number;
  rmse: number;
  bustRate: number;
  n: number;
}

export interface CityRow {
  id: string;
  name: string;
  state: string;
  bustRate: number;
  mae: number;
  n: number;
}

export interface ModelRow {
  id: string;
  label: string;
  mae: number;
  bias: number;
  n: number;
}

export interface ModelCompareRow {
  lead: number;
  consensus: number;
  ecmwf_ifs025: number;
  gfs_seamless: number;
  icon_seamless: number;
  gem_seamless: number;
  n: number;
}

export interface VerificationFile {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  thresholdTemp: number;
  thresholdRain: number;
  totals: { cases: number; tmaxBusts: number; tminBusts: number; rainBusts: number };
  tmax: {
    quantiles: Quantiles;
    byLead: LeadRow[];
    byCity: CityRow[];
    byModel: ModelRow[];
    consensusVsModels: ModelCompareRow[];
  };
  tmin: {
    quantiles: Quantiles;
    byLead: LeadRow[];
  };
  precip: {
    quantiles: Quantiles;
    byLead: LeadRow[];
    byModel: ModelRow[];
    consensusVsModels: ModelCompareRow[];
  };
  daily: { date: string; tmaxBusts: number; rainBusts: number; cases: number }[];
  events: VerificationEvent[];
}
