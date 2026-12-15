import fs from "node:fs";
import path from "node:path";
import { geoMercator, geoPath } from "d3-geo";

interface GeoFeature {
  type: string;
  properties: Record<string, unknown>;
  geometry: unknown;
}

interface GeoCollection {
  type: string;
  features: GeoFeature[];
}

export interface StateShape {
  code: string;
  name: string;
  d: string;
}

export interface GeoShapes {
  width: number;
  height: number;
  states: StateShape[];
  outline: string;
}

export interface CityPoint {
  id: string;
  name: string;
  x: number;
  y: number;
}

interface StateProps {
  name: string;
  code: string;
}

const WIDTH = 760;
const HEIGHT = 820;
const PAD = 20;

let cache: GeoShapes | null = null;

function readSource(file: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts", "source", file), "utf8"));
}

function buildProjection(outline: GeoFeature) {
  return geoMercator().fitExtent(
    [
      [PAD, PAD],
      [WIDTH - PAD, HEIGHT - PAD],
    ],
    outline as never,
  );
}

export function loadIndiaShapes(): GeoShapes {
  if (cache) return cache;
  const statesRaw = readSource("india-states.geojson") as GeoCollection;
  const outline = readSource("india-outline.geojson") as GeoFeature;

  const projection = buildProjection(outline);
  const pathGen = geoPath(projection);

  const states: StateShape[] = [];
  for (const f of statesRaw.features) {
    const props = f.properties as unknown as StateProps;
    const d = pathGen(f as never);
    if (!d) continue;
    states.push({ code: props.code, name: props.name, d });
  }
  const outlinePath = pathGen(outline as never) || "";

  cache = { width: WIDTH, height: HEIGHT, states, outline: outlinePath };
  return cache;
}

export function projectCities(cities: { id: string; name: string; lat: number; lon: number }[]): CityPoint[] {
  if (!cache) loadIndiaShapes();
  const outline = readSource("india-outline.geojson") as GeoFeature;
  const projection = buildProjection(outline);
  return cities.map((c) => {
    const p = projection([c.lon, c.lat]);
    return { id: c.id, name: c.name, x: p ? p[0] : 0, y: p ? p[1] : 0 };
  });
}
