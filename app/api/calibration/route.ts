import { NextResponse } from "next/server";
import { loadCalibration } from "@/lib/data";

export const dynamic = "force-dynamic";

export function GET() {
  const calibration = loadCalibration();
  return NextResponse.json(
    { ...calibration },
    { headers: { "cache-control": "public, max-age=3600, s-maxage=3600" } },
  );
}
