import fs from "node:fs";
import path from "node:path";
import type {
  ConfidenceModelFile,
  NormalsFile,
  Snapshot,
  VerificationFile,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

function readJsonFile<T>(name: string): T {
  const file = path.join(DATA_DIR, name);
  const raw = fs.readFileSync(file, "utf8");
  return JSON.parse(raw) as T;
}

export function loadSnapshot(): Snapshot {
  return readJsonFile<Snapshot>("snapshot.json");
}

export function loadCalibration(): ConfidenceModelFile {
  return readJsonFile<ConfidenceModelFile>("calibration.json");
}

export function loadNormals(): NormalsFile {
  return readJsonFile<NormalsFile>("normals.json");
}

export function loadVerification(): VerificationFile {
  return readJsonFile<VerificationFile>("verification.json");
}

export interface MapStateRisk {
  stateCode: string;
  state: string;
  risk: (number | null)[];
  cities: { id: string; name: string; lat: number; lon: number; risk: (number | null)[] }[];
}

export interface MapCityRisk {
  id: string;
  name: string;
  state: string;
  stateCode: string;
  lat: number;
  lon: number;
  risk: (number | null)[];
  worstLead: number | null;
  worstP: number | null;
  worstDate: string | null;
}

export interface MapData {
  generatedAt: string;
  validDateIst: string;
  firstLeadDate: string;
  lastLeadDate: string;
  leadDays: number;
  states: MapStateRisk[];
  cities: MapCityRisk[];
}

export function loadMapData(): MapData {
  return readJsonFile<MapData>("map.json");
}
