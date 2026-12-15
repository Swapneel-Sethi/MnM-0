import { loadMapData, loadSnapshot } from "@/lib/data";
import { loadIndiaShapes, projectCities } from "@/lib/geo";
import MapView from "@/components/MapView";

export const dynamic = "force-dynamic";

export default function MapPage() {
  const snapshot = loadSnapshot();
  const mapData = loadMapData();
  const shapes = loadIndiaShapes();
  const points = projectCities(mapData.cities);
  return <MapView snapshot={snapshot} mapData={mapData} shapes={shapes} points={points} />;
}
