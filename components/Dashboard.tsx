"use client";

import { useMemo, useState } from "react";
import type { ConfidenceModelFile, DayForecast, Snapshot } from "@/lib/types";
import ConfidencePill from "./ConfidencePill";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtDate(dateStr: string, withYear = false): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const base = `${DAY_NAMES[dt.getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
  return withYear ? `${base} ${y}` : base;
}

function pct(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return "n/a";
  return `${Math.round(p * 100)}%`;
}

const MODEL_SHORT: Record<string, string> = {
  ecmwf_ifs025: "ECMWF IFS",
  gfs_seamless: "GFS",
  icon_seamless: "ICON",
  gem_seamless: "GEM",
  ecmwf_aifs025_single: "AIFS",
  jma_seamless: "JMA",
  meteofrance_seamless: "ARPEGE",
  ukmo_seamless: "UKMO",
  knmi_seamless: "Harmonie",
};

function riskColor(p: number | null): string {
  if (p === null) return "var(--border)";
  if (p <= 0.35) return "var(--high)";
  if (p <= 0.6) return "var(--medium)";
  return "var(--low)";
}

function confidenceText(p: number | null): string {
  if (p === null) return "Unscored";
  if (p <= 0.35) return "High confidence";
  if (p <= 0.6) return "Watch";
  return "Low confidence";
}

interface DashboardProps {
  snapshot: Snapshot;
  calibration: ConfidenceModelFile;
  initialCityId?: string;
}

export default function Dashboard({ snapshot, calibration, initialCityId }: DashboardProps) {
  const sorted = useMemo(() => {
    return snapshot.cities.slice().sort((a, b) => {
      const pa = Math.max(...a.days.map((d) => d.pBust ?? 0));
      const pb = Math.max(...b.days.map((d) => d.pBust ?? 0));
      return pb - pa;
    });
  }, [snapshot]);

  const initial = initialCityId && snapshot.cities.find((c) => c.city.id === initialCityId);
  const [selectedId, setSelectedId] = useState<string>(initial ? initial.city.id : (sorted[0]?.city.id ?? ""));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [riskFilter, setRiskFilter] = useState<"all" | "high" | "medium" | "low">("all");
  const [query, setQuery] = useState("");

  const cityForecast = snapshot.cities.find((c) => c.city.id === selectedId) ?? sorted[0];
  const days: DayForecast[] = cityForecast?.days ?? [];
  const activeDate = selectedDate && days.some((d) => d.date === selectedDate) ? selectedDate : (days[0]?.date ?? null);
  const activeDay = days.find((d) => d.date === activeDate) ?? days[0] ?? null;

  const cityMaxRisk = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of snapshot.cities) {
      m.set(c.city.id, Math.max(...c.days.map((d) => d.pBust ?? 0)));
    }
    return m;
  }, [snapshot]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((c) => {
      const maxP = cityMaxRisk.get(c.city.id) ?? 0;
      const band = maxP <= 0.35 ? "high" : maxP <= 0.6 ? "medium" : "low";
      const okBand = riskFilter === "all" || band === riskFilter;
      const okQ = !q || c.city.name.toLowerCase().includes(q) || c.city.state.toLowerCase().includes(q);
      return okBand && okQ;
    });
  }, [sorted, riskFilter, query, cityMaxRisk]);

  const counts = useMemo(() => {
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const c of snapshot.cities) {
      const maxP = cityMaxRisk.get(c.city.id) ?? 0;
      if (maxP <= 0.35) high++;
      else if (maxP <= 0.6) medium++;
      else low++;
    }
    return { high, medium, low };
  }, [snapshot, cityMaxRisk]);

  const worstDay = useMemo(() => {
    let best: { city: string; state: string; day: DayForecast } | null = null;
    for (const c of snapshot.cities) {
      for (const d of c.days) {
        if (d.pBust === null) continue;
        if (!best || d.pBust > (best.day.pBust ?? 0)) best = { city: c.city.name, state: c.city.state, day: d };
      }
    }
    return best;
  }, [snapshot]);

  if (!cityForecast || !activeDay) {
    return (
      <div className="stack">
        <div className="banner">
          <div className="banner-copy">
            <span className="label">No snapshot yet</span>
            <h1 className="hero-display">Forecast data has not been generated</h1>
            <p>The daily pipeline fills the snapshot from live Open Meteo endpoints. Use the pipeline workflow to rebuild it.</p>
          </div>
        </div>
      </div>
    );
  }

  const cityMax = cityMaxRisk.get(cityForecast.city.id) ?? 0;
  const cityBand = cityMax <= 0.35 ? "high" : cityMax <= 0.6 ? "medium" : "low";
  const lowConfDays = days.filter((d) => d.confidence === "low").length;

  return (
    <div>
      <section className="banner" aria-label="City summary">
        <div className="banner-copy">
          <span className="label">Forecast confidence, next {snapshot.meta.leadDays} days</span>
          <h1 className="hero-display">
            {cityForecast.city.name}
            <span className="muted" style={{ fontWeight: 500, fontSize: "1rem", marginLeft: 10 }}>
              {cityForecast.city.state}
            </span>
          </h1>
          <p>
            Highest bust probability in the window is {pct(cityMax)} on{" "}
            {days.reduce((a, b) => ((b.pBust ?? 0) > (a.pBust ?? 0) ? b : a), days[0]).date
              ? fmtDate(days.reduce((a, b) => ((b.pBust ?? 0) > (a.pBust ?? 0) ? b : a), days[0]).date)
              : "n/a"}
            . {lowConfDays === 0 ? "Every lead day stays out of the low confidence band." : `${lowConfDays} of ${days.length} lead days sit in the low confidence band.`}
          </p>
          <div className="row" style={{ marginTop: 14 }}>
            <span className={`conf conf-${cityBand}`}>Worst case: {confidenceText(cityMax)}</span>
            <span className="muted" style={{ fontSize: "0.82rem" }}>
              Thresholds: {calibration.models.tmax.threshold} C max temp, {calibration.models.tmin.threshold} C min temp,{" "}
              {calibration.models.precip.threshold} mm rain
            </span>
          </div>
        </div>
        <div className="banner-visual" aria-hidden="true">
          <svg width="180" height="96" viewBox="0 0 180 96" fill="none">
            <circle cx="90" cy="48" r="30" stroke="#8AB4F8" strokeOpacity="0.5" strokeWidth="1.2" />
            <circle cx="90" cy="48" r="18" stroke="#8AB4F8" strokeOpacity="0.85" strokeWidth="1.2" />
            <path d="M90 18V78M60 48H120" stroke="#8AB4F8" strokeOpacity="0.35" strokeWidth="1" />
            <circle cx="112" cy="34" r="3.5" fill="#F28B82" />
            <circle cx="72" cy="60" r="2.5" fill="#81C995" />
            <path d="M20 86C50 70 72 92 104 72C126 58 146 70 164 60" stroke="#1A73E8" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      </section>

      <div className="kpi-row">
        <div className="kpi">
          <div className="label">Cities tracked</div>
          <div className="kpi-value num">{snapshot.cities.length}</div>
          <div className="kpi-sub">Every state and union territory</div>
        </div>
        <div className="kpi">
          <div className="label">High confidence</div>
          <div className="kpi-value num" style={{ color: "var(--high)" }}>
            {counts.high}
          </div>
          <div className="kpi-sub">No lead day above 35 percent</div>
        </div>
        <div className="kpi">
          <div className="label">Watch</div>
          <div className="kpi-value num" style={{ color: "var(--medium)" }}>
            {counts.medium}
          </div>
          <div className="kpi-sub">Peak between 35 and 60 percent</div>
        </div>
        <div className="kpi">
          <div className="label">Low confidence</div>
          <div className="kpi-value num" style={{ color: "var(--low)" }}>
            {counts.low}
          </div>
          <div className="kpi-sub">Peak above 60 percent</div>
        </div>
      </div>

      <div className="section-head">
        <div>
          <h2 className="section-display">Lead day confidence</h2>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            Valid from {fmtDate(snapshot.validDateIst, true)}. Lead 1 is the first day of the window. Select a day to read the explanation.
          </span>
        </div>
        <div className="row">
          {days.some((d) => d.extrapolated) && (
            <span className="chip" title="Lead days beyond the calibrated window are scored with the fitted lead day slope">
              Day {calibration.extrapolation.maxLead + 1} to Day {days.length} extrapolated
            </span>
          )}
        </div>
      </div>

      <div className="day-strip" role="tablist" aria-label="Lead days">
        {days.map((d) => {
          const p = d.pBust;
          const selected = d.date === activeDay.date;
          return (
            <button
              key={d.date}
              role="tab"
              aria-selected={selected}
              className={`day-card${selected ? " selected" : ""}${d.extrapolated ? " lead-future" : ""}`}
              onClick={() => setSelectedDate(d.date)}
            >
              <div className="spread">
                <span className="day-lead">Day {d.lead}</span>
                <ConfidencePill value={d.confidence} compact />
              </div>
              <div>
                <div className="day-date">{fmtDate(d.date)}</div>
                <div className="day-prob num" style={{ color: riskColor(p) }}>
                  {pct(p)} <span>bust risk</span>
                </div>
              </div>
              <div className="meter" aria-hidden="true">
                <div style={{ width: `${Math.round((p ?? 0) * 100)}%`, background: riskColor(p) }} />
              </div>
              <div className="muted" style={{ fontSize: "0.72rem" }}>
                Temp {pct(Math.max(d.pTmax ?? 0, d.pTmin ?? 0))} | Rain {pct(d.pPrecip)}
              </div>
            </button>
          );
        })}
      </div>

      <div className="dashboard-grid" style={{ marginTop: 20 }}>
        <div>
          <div className="card">
            <div className="spread">
              <div>
                <span className="label">Day {activeDay.lead} explanation</span>
                <h3 className="section-display" style={{ marginTop: 4 }}>
                  {fmtDate(activeDay.date, true)} in {cityForecast.city.name}
                </h3>
              </div>
              <div className="right">
                <div className="label">Bust probability</div>
                <div className="hero-display num" style={{ color: riskColor(activeDay.pBust) }}>
                  {pct(activeDay.pBust)}
                </div>
              </div>
            </div>
            <div className="grid-3" style={{ marginTop: 16 }}>
              <div className="kpi">
                <div className="label">Max temperature bust</div>
                <div className="kpi-value num">{pct(activeDay.pTmax)}</div>
                <div className="kpi-sub">
                  Consensus {activeDay.consensus.tmax !== null ? `${activeDay.consensus.tmax.toFixed(1)} C` : "n/a"}
                  {activeDay.spread.tmax !== null ? `, spread ${activeDay.spread.tmax.toFixed(1)} C` : ""}
                </div>
              </div>
              <div className="kpi">
                <div className="label">Min temperature bust</div>
                <div className="kpi-value num">{pct(activeDay.pTmin)}</div>
                <div className="kpi-sub">
                  Consensus {activeDay.consensus.tmin !== null ? `${activeDay.consensus.tmin.toFixed(1)} C` : "n/a"}
                  {activeDay.spread.tmin !== null ? `, spread ${activeDay.spread.tmin.toFixed(1)} C` : ""}
                </div>
              </div>
              <div className="kpi">
                <div className="label">Rainfall bust</div>
                <div className="kpi-value num">{pct(activeDay.pPrecip)}</div>
                <div className="kpi-sub">
                  Consensus {activeDay.consensus.precip !== null ? `${activeDay.consensus.precip.toFixed(1)} mm` : "n/a"}
                  {activeDay.spread.precip !== null ? `, spread ${activeDay.spread.precip.toFixed(1)} mm` : ""}
                </div>
              </div>
            </div>

            <hr className="hr" />
            <div className="label" style={{ marginBottom: 6 }}>
              Why this day is scored this way
            </div>
            <div>
              {activeDay.reasons.map((r, i) => (
                <div className="reason" key={`${r.label}-${i}`}>
                  <span className={`reason-dot ${r.dir}`} aria-hidden="true" />
                  <div>
                    <div className="reason-label">
                      {r.label} | {r.dir === "risk" ? `raises risk by ${Math.abs(r.weight).toFixed(2)}` : `lowers risk by ${Math.abs(r.weight).toFixed(2)}`}
                    </div>
                    <div>{r.detail}</div>
                  </div>
                </div>
              ))}
            </div>
            {activeDay.extrapolated && (
              <div className="notice" style={{ marginTop: 12 }}>
                This lead day sits beyond the {calibration.extrapolation.maxLead} day calibration window. The score is extrapolated
                using the fitted lead day slope, so treat it as directional rather than exact.
              </div>
            )}
          </div>

          <div className="card">
            <div className="spread">
              <div>
                <span className="label">Model agreement</span>
                <h3 className="card-heading" style={{ marginTop: 4 }}>
                  Nine global models on {fmtDate(activeDay.date)}
                </h3>
              </div>
              <span className="muted" style={{ fontSize: "0.78rem" }}>
                Core consensus uses ECMWF IFS, GFS, ICON and GEM
              </span>
            </div>
            <div style={{ overflowX: "auto", marginTop: 10 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="right">Max temp</th>
                    <th className="right">Min temp</th>
                    <th className="right">Rain</th>
                    <th className="right">Wind</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.meta.models.map((m) => {
                    const v = activeDay.models[m.id];
                    const isCore = snapshot.meta.coreModels.includes(m.id);
                    return (
                      <tr key={m.id}>
                        <td>
                          <span className="body-medium">{MODEL_SHORT[m.id] ?? m.label}</span>
                          {isCore && (
                            <span className="chip active" style={{ marginLeft: 8, padding: "2px 8px", fontSize: "0.68rem" }}>
                              Core
                            </span>
                          )}
                          <span className="muted" style={{ fontSize: "0.75rem", marginLeft: 8 }}>
                            {m.centre}
                          </span>
                        </td>
                        <td className="right num">{v?.tmax !== null && v?.tmax !== undefined ? `${v.tmax.toFixed(1)} C` : "n/a"}</td>
                        <td className="right num">{v?.tmin !== null && v?.tmin !== undefined ? `${v.tmin.toFixed(1)} C` : "n/a"}</td>
                        <td className="right num">{v?.precip !== null && v?.precip !== undefined ? `${v.precip.toFixed(1)} mm` : "n/a"}</td>
                        <td className="right num">{v?.wind !== null && v?.wind !== undefined ? `${v.wind.toFixed(0)} km/h` : "n/a"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {activeDay.ens && (
              <div className="notice" style={{ marginTop: 12 }}>
                ECMWF ensemble, {activeDay.ens.n} members: max temperature {activeDay.ens.tmaxMean?.toFixed(1)} C with spread{" "}
                {activeDay.ens.tmaxStd?.toFixed(1)} C, 10th to 90th percentile {activeDay.ens.tmaxP10?.toFixed(1)} to{" "}
                {activeDay.ens.tmaxP90?.toFixed(1)} C. Probability of rain at or above 1 mm is{" "}
                {activeDay.ens.pRainAny !== null ? `${Math.round(activeDay.ens.pRainAny * 100)} percent` : "unavailable"}.
              </div>
            )}
          </div>
        </div>

        <aside className="stack">
          <div className="card card-tight">
            <div className="spread">
              <h3 className="card-heading">City risk board</h3>
              <span className="label">{filtered.length} shown</span>
            </div>
            <div className="segmented" style={{ marginTop: 10 }} role="tablist" aria-label="Filter cities by confidence">
              {(
                [
                  ["all", "All"],
                  ["low", "Low"],
                  ["medium", "Watch"],
                  ["high", "High"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={riskFilter === k} className={riskFilter === k ? "active" : ""} onClick={() => setRiskFilter(k)}>
                  {l}
                </button>
              ))}
            </div>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter city or state"
              aria-label="Filter city or state"
              style={{
                marginTop: 10,
                width: "100%",
                height: 36,
                borderRadius: 999,
                border: "1px solid var(--border)",
                background: "var(--surface)",
                padding: "0 14px",
                color: "var(--ink)",
              }}
            />
            <div style={{ maxHeight: 520, overflow: "auto", marginTop: 8 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>City</th>
                    <th className="right">Peak risk</th>
                    <th className="right">Day</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => {
                    const maxP = cityMaxRisk.get(c.city.id) ?? 0;
                    const worst = c.days.reduce((a, b) => ((b.pBust ?? 0) > (a.pBust ?? 0) ? b : a), c.days[0]);
                    const sel = c.city.id === cityForecast.city.id;
                    return (
                      <tr
                        key={c.city.id}
                        className="clickable"
                        onClick={() => {
                          setSelectedId(c.city.id);
                          setSelectedDate(null);
                        }}
                        style={sel ? { background: "rgba(138, 180, 248, 0.08)" } : undefined}
                      >
                        <td>
                          <div className="body-medium">{c.city.name}</div>
                          <div className="muted" style={{ fontSize: "0.74rem" }}>
                            {c.city.state}
                          </div>
                        </td>
                        <td className="right num" style={{ color: riskColor(maxP), fontWeight: 600 }}>
                          {pct(maxP)}
                        </td>
                        <td className="right num muted">{worst?.lead ?? "n/a"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {worstDay && (
            <div className="card card-tight">
              <span className="label">Highest risk in India right now</span>
              <h3 className="card-heading" style={{ marginTop: 4 }}>
                {worstDay.city}, {worstDay.state}
              </h3>
              <div className="body" style={{ marginTop: 4 }}>
                <span style={{ color: riskColor(worstDay.day.pBust), fontWeight: 600 }}>{pct(worstDay.day.pBust)}</span> bust risk on Day{" "}
                {worstDay.day.lead}, {fmtDate(worstDay.day.date)}.
              </div>
              <div style={{ marginTop: 10 }}>
                {worstDay.day.reasons.slice(0, 2).map((r, i) => (
                  <div className="reason" key={i}>
                    <span className={`reason-dot ${r.dir}`} aria-hidden="true" />
                    <div>{r.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
