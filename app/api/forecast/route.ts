import { NextResponse } from "next/server";
import { loadSnapshot } from "@/lib/data";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const url = new URL(request.url);
  const cityId = (url.searchParams.get("city") || "").toLowerCase();
  const leadParam = url.searchParams.get("lead");
  const lead = leadParam ? Number(leadParam) : null;
  const includeModels = url.searchParams.get("models") === "1";

  const snapshot = loadSnapshot();
  const meta = {
    generatedAt: snapshot.generatedAt,
    validDateIst: snapshot.validDateIst,
    firstLeadDate: snapshot.firstLeadDate,
    lastLeadDate: snapshot.lastLeadDate,
    leadDays: snapshot.meta.leadDays,
    calibrationWindow: snapshot.meta.calibrationWindow,
    thresholdTemp: snapshot.meta.thresholdTemp,
    thresholdRain: snapshot.meta.thresholdRain,
    models: snapshot.meta.models.map((m) => ({ id: m.id, label: m.label, centre: m.centre, core: m.core })),
  };

  const source = cityId ? snapshot.cities.filter((c) => c.city.id === cityId) : snapshot.cities;

  const cities = source.map(({ city, days }) => {
    const filtered = lead !== null && Number.isFinite(lead) ? days.filter((d) => d.lead === lead) : days;
    return {
      city: city.id,
      name: city.name,
      state: city.state,
      stateCode: city.stateCode,
      lat: city.lat,
      lon: city.lon,
      days: filtered.map((d) => ({
        date: d.date,
        lead: d.lead,
        pBust: d.pBust,
        pTmax: d.pTmax,
        pTmin: d.pTmin,
        pPrecip: d.pPrecip,
        confidence: d.confidence,
        consensus: d.consensus,
        spread: d.spread,
        normal: d.normal,
        ensemble: d.ens
          ? {
              members: d.ens.n,
              tmaxMean: d.ens.tmaxMean,
              tmaxStd: d.ens.tmaxStd,
              tmaxP10: d.ens.tmaxP10,
              tmaxP90: d.ens.tmaxP90,
              precipMean: d.ens.precipMean,
              pRainAny: d.ens.pRainAny,
            }
          : null,
        reasons: d.reasons.map((r) => ({ label: r.label, detail: r.detail, direction: r.dir, weight: r.weight })),
        extrapolated: d.extrapolated,
        ...(includeModels ? { models: d.models } : {}),
      })),
    };
  });

  if (cityId && cities.length === 0) {
    return NextResponse.json({ error: "unknown city", city: cityId }, { status: 404 });
  }

  return NextResponse.json(
    {
      meta,
      count: cities.length,
      cities,
    },
    { headers: { "cache-control": "public, max-age=600, s-maxage=600" } },
  );
}
