import { loadCalibration, loadNormals, loadSnapshot } from "@/lib/data";
import MethodView from "@/components/MethodView";

export const dynamic = "force-dynamic";

export default function MethodPage() {
  const calibration = loadCalibration();
  const snapshot = loadSnapshot();
  const normals = loadNormals();
  const normalsWindow = `${normals.windowStart.slice(0, 4)} to ${normals.windowEnd.slice(0, 4)}`;
  return <MethodView calibration={calibration} snapshot={snapshot} normalsWindow={normalsWindow} />;
}
