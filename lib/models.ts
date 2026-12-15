import type { ModelMeta } from "./types";

// Global NWP models available through the Open-Meteo aggregation layer.
// core = true means the model is part of the four model consensus that drives
// the spread feature in both the live score and the calibration training data.
export const MODELS: ModelMeta[] = [
  { id: "ecmwf_ifs025", label: "ECMWF IFS", centre: "ECMWF", core: true },
  { id: "gfs_seamless", label: "GFS", centre: "NOAA NCEP", core: true },
  { id: "icon_seamless", label: "ICON", centre: "DWD", core: true },
  { id: "gem_seamless", label: "GEM", centre: "ECCC", core: true },
  { id: "ecmwf_aifs025_single", label: "ECMWF AIFS", centre: "ECMWF AI model", core: false },
  { id: "jma_seamless", label: "JMA GSM", centre: "JMA", core: false },
  { id: "meteofrance_seamless", label: "ARPEGE", centre: "Meteo France", core: false },
  { id: "ukmo_seamless", label: "UM Global", centre: "UK Met Office", core: false },
  { id: "knmi_seamless", label: "Harmonie", centre: "KNMI", core: false },
];

export const CORE_MODEL_IDS = MODELS.filter((m) => m.core).map((m) => m.id);
export const ALL_MODEL_IDS = MODELS.map((m) => m.id);

export function modelLabel(id: string): string {
  return MODELS.find((m) => m.id === id)?.label ?? id;
}
