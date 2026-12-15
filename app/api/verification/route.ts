import { NextResponse } from "next/server";
import { loadVerification } from "@/lib/data";

export const dynamic = "force-dynamic";

export function GET() {
  const verification = loadVerification();
  return NextResponse.json(
    { generatedAt: verification.generatedAt, verification },
    { headers: { "cache-control": "public, max-age=3600, s-maxage=3600" } },
  );
}
