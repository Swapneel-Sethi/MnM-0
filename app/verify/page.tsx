import { loadCalibration, loadVerification } from "@/lib/data";
import VerifyView from "@/components/VerifyView";

export const dynamic = "force-dynamic";

export default function VerifyPage() {
  const verification = loadVerification();
  const calibration = loadCalibration();
  return <VerifyView verification={verification} calibration={calibration} />;
}
