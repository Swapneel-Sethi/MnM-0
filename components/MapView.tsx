"use client";

import { useMemo, useState } from "react";
import type { MapData } from "@/lib/data";
import type { CityPoint, GeoShapes } from "@/lib/geo";
import type { Snapshot } from "@/lib/types";
import IndiaMap from "./IndiaMap";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DAY_NAMES[dt.getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
}

export function colorFor(p: number | null): string {
  if (p === null) return "#2a2d31";
  if (p <= 0.15) return "#1b4a33";
  if (p <= 0.3) return "#2f7a4f";
  if (p <= 0.45) return "#8a8a2c";
  if (p <= 0.6) return "#b0602a";
  return "#b3403a";
}

const LEGEND = [
  { c: "#1b4a33", l: "0 to 15%" },
  { c: "#2f7a4f", l: "15 to 30%" },
  { c: "#8a8a2c", l: "30 to 45%" },
  { c: "#b0602a", l: "45 to 60%" },
  { c: "#b3403a", l: "60% and above" },
];

interface MapViewProps {
  snapshot: Snapshot;
  mapData: MapData;
  shapes: GeoShapes;
  points: CityPoint[];
}

export default function MapView({ snapshot, mapData, shapes, points }: MapViewProps) {
  const leadDays = mapData.leadDays || snapshot.meta.leadDays;
  const [lead, setLead] = useState(1);
  const [hoverCode, setHoverCode] = useState<string | null>(null);

  const stateRisk = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const s of mapData.states) m.set(s.stateCode, s.risk[lead - 1] ?? null);
    return m;
  }, [mapData, lead]);

  const pointRisk = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const c of mapData.cities) m.set(c.id, c.risk[lead - 1] ?? null);
    return m;
  }, [mapData, lead]);

  const dateForLead = useMemo(() => {
    const [y, m, d] = mapData.validDateIst.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + lead - 1);
    return dt.toISOString().slice(0, 10);
  }, [mapData.validDateIst, lead]);

  const topStates = useMemo(() => {
    return mapData.states
      .map((s) => ({ ...s, p: s.risk[lead - 1] ?? null }))
      .filter((s) => s.p !== null)
      .sort((a, b) => (b.p ?? 0) - (a.p ?? 0))
      .slice(0, 8);
  }, [mapData, lead]);

  const topCities = useMemo(() => {
    return mapData.cities
      .map((c) => ({ ...c, p: c.risk[lead - 1] ?? null }))
      .filter((c) => c.p !== null)
      .sort((a, b) => (b.p ?? 0) - (a.p ?? 0))
      .slice(0, 8);
  }, [mapData, lead]);

  const hoveredState = hoverCode ? mapData.states.find((s) => s.stateCode === hoverCode) : null;
  const hoveredP = hoverCode ? (stateRisk.get(hoverCode) ?? null) : null;

  return (
    <div>
      <section className="banner" aria-label="Map summary">
        <div className="banner-copy">
          <span className="label">India risk map</span>
          <h1 className="hero-display">Where the forecast is most likely to bust</h1>
          <p>
            Bust probability per state for each lead day, taking the highest risk across the monitoring cities in that state.
            Valid from {fmtDate(mapData.validDateIst)}.
          </p>
        </div>
      </section>

      <div className="section-head" style={{ marginTop: 0 }}>
        <div>
          <h2 className="section-display">Lead day {lead}</h2>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            Valid {fmtDate(dateForLead)}
          </span>
        </div>
        <div className="segmented" role="tablist" aria-label="Select lead day">
          {Array.from({ length: leadDays }, (_, i) => i + 1).map((l) => (
            <button key={l} role="tab" aria-selected={lead === l} className={lead === l ? "active" : ""} onClick={() => setLead(l)}>
              D{l}
            </button>
          ))}
        </div>
      </div>

      <div className="map-grid">
        <div className="map-wrap">
          <IndiaMap shapes={shapes} riskByState={stateRisk} points={points} pointRisk={pointRisk} colorFor={colorFor} onHover={setHoverCode} />
          <div className="map-legend">
            <span className="label">Bust probability</span>
            {LEGEND.map((x) => (
              <span key={x.l} className="legend-scale">
                <span className="legend-swatch" style={{ background: x.c }} />
                {x.l}
              </span>
            ))}
            <span className="legal" style={{ marginTop: 4 }}>
              Boundaries: vardhan-maps, (c) OpenStreetMap contributors
            </span>
          </div>
          {hoveredState && (
            <div className="map-pop" role="status">
              <div className="label">State</div>
              <div className="card-heading">{hoveredState.state}</div>
              <div style={{ marginTop: 6, fontSize: "0.88rem" }}>
                Day {lead} bust risk <strong>{hoveredP === null ? "n/a" : `${Math.round(hoveredP * 100)}%`}</strong>
              </div>
              <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
                {hoveredState.cities.map((c) => c.name).join(", ")}
              </div>
            </div>
          )}
        </div>

        <aside className="stack">
          <div className="card card-tight">
            <span className="label">Top states on day {lead}</span>
            <div style={{ marginTop: 8 }}>
              {topStates.map((s) => (
                <div key={s.stateCode} className="spread" style={{ padding: "7px 0", borderBottom: "1px solid rgba(51,54,59,0.6)" }}>
                  <span>{s.state}</span>
                  <span className="num body-medium">{Math.round((s.p ?? 0) * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card card-tight">
            <span className="label">Top cities on day {lead}</span>
            <div style={{ marginTop: 8 }}>
              {topCities.map((c) => (
                <div key={c.id} className="spread" style={{ padding: "7px 0", borderBottom: "1px solid rgba(51,54,59,0.6)" }}>
                  <span>
                    {c.name} <span className="muted" style={{ fontSize: "0.76rem" }}>{c.state}</span>
                  </span>
                  <span className="num body-medium">{Math.round((c.p ?? 0) * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card card-tight">
            <span className="label">How to read this</span>
            <p className="body" style={{ fontSize: "0.86rem", marginTop: 6, color: "var(--muted-ink)" }}>
              Each state is shaded by the highest bust probability across its monitoring cities. A high number does not say the
              forecast is wrong, it says the models disagree, sit far from normal, or face a sharp change. Treat amber and red
              states as places to check the latest IMD and NCMRWF bulletins before acting.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
