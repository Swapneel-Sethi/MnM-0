import { loadCalibration, loadSnapshot } from "@/lib/data";
import MethodView from "@/components/MethodView";

export const dynamic = "force-dynamic";

export default function MethodPage() {
  const calibration = loadCalibration();
  const snapshot = loadSnapshot();
  return <MethodView calibration={calibration} snapshot={snapshot} />;
}
