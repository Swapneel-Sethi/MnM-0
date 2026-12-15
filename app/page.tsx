import { loadCalibration, loadSnapshot } from "@/lib/data";
import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const snapshot = loadSnapshot();
  const calibration = loadCalibration();
  const sp = await searchParams;
  const cityId = typeof sp.city === "string" ? sp.city : undefined;
  return <Dashboard snapshot={snapshot} calibration={calibration} initialCityId={cityId} />;
}
