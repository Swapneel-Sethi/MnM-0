"use client";

import { useMemo, useState } from "react";
import type { ConfidenceModelFile, VerificationFile } from "@/lib/types";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DAY_NAMES[dt.getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
}

function pct(x: number | null | undefined, digits = 0): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  return `${(x * 100).toFixed(digits)}%`;
}

interface VerifyViewProps {
  verification: VerificationFile;
  calibration: ConfidenceModelFile;
}

export default function VerifyView({ verification, calibration }: VerifyViewProps) {
  const [citySort, setCitySort] = useState<"bustRate" | "mae" | "name">("bustRate");
  const [target, setTarget] = useState<"tmax" | "precip">("tmax");

  const v = verification;
  const leadRows = target === "tmax" ? v.tmax.byLead : v.precip.byLead;
  const maxMae = Math.max(...leadRows.map((r) => r.mae), 0.01);
  const maxBust = Math.max(...leadRows.map((r) => r.bustRate), 0.01);

  const cities = useMemo(() => {
    const arr = v.tmax.byCity.slice();
    if (citySort === "name") arr.sort((a, b) => a.name.localeCompare(b.name));
    else arr.sort((a, b) => (b[citySort] as number) - (a[citySort] as number));
    return arr;
  }, [v, citySort]);

  const modelCompare = target === "tmax" ? v.tmax.consensusVsModels : v.precip.consensusVsModels;
  const byModel = target === "tmax" ? v.tmax.byModel : v.precip.byModel;
  const unit = target === "tmax" ? "C" : "mm";

  const calibModels: ("tmax" | "tmin" | "precip")[] = ["tmax", "tmin", "precip"];
  const targetLabel: Record<string, string> = { tmax: "Maximum temperature", tmin: "Minimum temperature", precip: "Rainfall" };

  return (
    <div>
      <section className="banner" aria-label="Verification summary">
        <div className="banner-copy">
          <span className="label">Verification and backtest</span>
          <h1 className="hero-display">Real forecast errors, not claims</h1>
          <p>
            Every number on this page comes from archived operational forecasts compared with the archived observations for the
            same day. Window: {fmtDate(v.windowStart)} to {fmtDate(v.windowEnd)}, {v.totals.cases.toLocaleString("en-IN")} city day cases across{" "}
            {v.tmax.byCity.length} cities and four global models.
          </p>
        </div>
      </section>

      <div className="kpi-row">
        <div className="kpi">
          <div className="label">Cases scored</div>
          <div className="kpi-value num">{v.totals.cases.toLocaleString("en-IN")}</div>
          <div className="kpi-sub">City, day, lead combinations</div>
        </div>
        <div className="kpi">
          <div className="label">Max temp bust rate</div>
          <div className="kpi-value num" style={{ color: "var(--low)" }}>
            {pct(v.totals.tmaxBusts / Math.max(1, v.totals.cases), 1)}
          </div>
          <div className="kpi-sub">Error of {v.thresholdTemp} C or more</div>
        </div>
        <div className="kpi">
          <div className="label">Rain bust rate</div>
          <div className="kpi-value num" style={{ color: "var(--medium)" }}>
            {pct(v.totals.rainBusts / Math.max(1, v.totals.cases), 1)}
          </div>
          <div className="kpi-sub">Error of {v.thresholdRain} mm or more</div>
        </div>
        <div className="kpi">
          <div className="label">Calibration AUC (test)</div>
          <div className="kpi-value num" style={{ color: "var(--action-soft)" }}>
            {calibration.models.tmax.metrics.auc.toFixed(2)}
          </div>
          <div className="kpi-sub">Held out final {14} days</div>
        </div>
      </div>

      <div className="section-head">
        <div>
          <h2 className="section-display">Error by lead day</h2>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            Four model consensus against archived observations. Lead 1 is tomorrow at the time of the forecast run.
          </span>
        </div>
        <div className="segmented" role="tablist" aria-label="Select target">
          <button role="tab" aria-selected={target === "tmax"} className={target === "tmax" ? "active" : ""} onClick={() => setTarget("tmax")}>
            Max temperature
          </button>
          <button role="tab" aria-selected={target === "precip"} className={target === "precip" ? "active" : ""} onClick={() => setTarget("precip")}>
            Rainfall
          </button>
        </div>
      </div>

      <div className="card">
        <div className="grid-2">
          <div>
            <div className="label">Mean absolute error ({unit})</div>
            <div className="bars" role="img" aria-label={`Mean absolute error by lead day for ${target}`}>
              {leadRows.map((r) => (
                <div className="bar-col" key={r.lead}>
                  <span className="bar-value num">{r.mae.toFixed(1)}</span>
                  <div className="bar" style={{ height: `${(r.mae / maxMae) * 100}%` }} />
                  <span className="bar-label">D{r.lead}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="label">Bust rate at the stated threshold</div>
            <div className="bars" role="img" aria-label={`Bust rate by lead day for ${target}`}>
              {leadRows.map((r) => (
                <div className="bar-col" key={r.lead}>
                  <span className="bar-value num">{pct(r.bustRate)}</span>
                  <div className="bar soft" style={{ height: `${(r.bustRate / maxBust) * 100}%` }} />
                  <span className="bar-label">D{r.lead}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <hr className="hr" />
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead>
              <tr>
                <th>Lead day</th>
                <th className="right">MAE ({unit})</th>
                <th className="right">RMSE ({unit})</th>
                <th className="right">Bust rate</th>
                <th className="right">Cases</th>
              </tr>
            </thead>
            <tbody>
              {leadRows.map((r) => (
                <tr key={r.lead}>
                  <td className="body-medium">Day {r.lead}</td>
                  <td className="right num">{r.mae.toFixed(2)}</td>
                  <td className="right num">{r.rmse.toFixed(2)}</td>
                  <td className="right num">{pct(r.bustRate, 1)}</td>
                  <td className="right num muted">{r.n.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <span className="label">Consensus versus single models</span>
          <h3 className="card-heading" style={{ marginTop: 4 }}>
            Average absolute error ({unit}) by lead day
          </h3>
          <div style={{ overflowX: "auto", marginTop: 10 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Lead</th>
                  {modelCompare[0] &&
                    (["consensus", "ecmwf_ifs025", "gfs_seamless", "icon_seamless", "gem_seamless"] as const).map((k) => (
                      <th key={k} className="right">
                        {k === "consensus" ? "Consensus" : k === "ecmwf_ifs025" ? "ECMWF" : k === "gfs_seamless" ? "GFS" : k === "icon_seamless" ? "ICON" : "GEM"}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {modelCompare.map((r) => (
                  <tr key={r.lead}>
                    <td className="body-medium">Day {r.lead}</td>
                    <td className="right num">{r.consensus.toFixed(2)}</td>
                    <td className="right num muted">{r.ecmwf_ifs025?.toFixed(2) ?? "n/a"}</td>
                    <td className="right num muted">{r.gfs_seamless?.toFixed(2) ?? "n/a"}</td>
                    <td className="right num muted">{r.icon_seamless?.toFixed(2) ?? "n/a"}</td>
                    <td className="right num muted">{r.gem_seamless?.toFixed(2) ?? "n/a"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="notice" style={{ marginTop: 12 }}>
            The consensus row is the average of the four model forecasts on the same day. Where consensus beats every single model,
            it shows that blending real operational models adds skill before any calibration is applied.
          </div>
        </div>

        <div className="card">
          <span className="label">Model bias over the window</span>
          <h3 className="card-heading" style={{ marginTop: 4 }}>
            Average signed error ({unit})
          </h3>
          <div style={{ marginTop: 10 }}>
            {byModel.map((m) => {
              const maxAbs = Math.max(...byModel.map((x) => Math.abs(x.bias)), 0.01);
              const w = Math.min(50, (Math.abs(m.bias) / maxAbs) * 50);
              return (
                <div key={m.id} style={{ padding: "8px 0" }}>
                  <div className="spread">
                    <span className="body-medium">{m.label}</span>
                    <span className="num muted">
                      {m.bias >= 0 ? "+" : ""}
                      {m.bias.toFixed(2)} {unit}
                    </span>
                  </div>
                  <div style={{ position: "relative", height: 8, marginTop: 4, background: "#2c2f33", borderRadius: 999 }}>
                    <div
                      style={{
                        position: "absolute",
                        left: m.bias >= 0 ? "50%" : `${50 - w}%`,
                        width: `${w}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: m.bias >= 0 ? "var(--low)" : "var(--action-soft)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="muted" style={{ fontSize: "0.78rem", marginTop: 6 }}>
            Positive bias means the models run warm for temperature, or wet for rainfall, on average.
          </div>
        </div>
      </div>

      <div className="section-head">
        <div>
          <h2 className="section-display">Calibration quality on held out days</h2>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            The scoring model is trained on the days before {fmtDate(calibration.testStart)} and scored on the days after it. Brier
            score below the climatology baseline means the probabilities carry real information.
          </span>
        </div>
      </div>

      <div className="grid-3">
        {calibModels.map((t) => {
          const m = calibration.models[t];
          return (
            <div className="card" key={t}>
              <span className="label">{targetLabel[t]}</span>
              <h3 className="card-heading" style={{ marginTop: 4 }}>
                Threshold {m.threshold} {m.unit}
              </h3>
              <div className="kpi-row" style={{ marginTop: 10, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                <div className="kpi">
                  <div className="label">AUC</div>
                  <div className="kpi-value num">{m.metrics.auc.toFixed(2)}</div>
                </div>
                <div className="kpi">
                  <div className="label">Brier</div>
                  <div className="kpi-value num">{m.metrics.brier.toFixed(3)}</div>
                  <div className="kpi-sub">Climatology {m.metrics.brierClimatology.toFixed(3)}</div>
                </div>
              </div>
              <hr className="hr" />
              <div className="label" style={{ marginBottom: 4 }}>
                Reliability: predicted vs observed
              </div>
              <table className="table">
                <thead>
                  <tr>
                    <th>Predicted</th>
                    <th className="right">Observed</th>
                    <th className="right">Cases</th>
                  </tr>
                </thead>
                <tbody>
                  {m.metrics.reliability.map((b, i) => (
                    <tr key={i}>
                      <td className="num">{pct(b.pMean)}</td>
                      <td className="right num">{pct(b.observed)}</td>
                      <td className="right num muted">{b.n.toLocaleString("en-IN")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="muted" style={{ fontSize: "0.78rem", marginTop: 8 }}>
                Top decile of flagged days: {pct(m.metrics.topDecile.observedRate)} actually busted, capturing{" "}
                {pct(m.metrics.topDecile.shareOfBustsCaptured)} of all busts.
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="spread">
            <div>
              <span className="label">City ranking</span>
              <h3 className="card-heading" style={{ marginTop: 4 }}>
                Max temperature bust rate by city
              </h3>
            </div>
            <div className="segmented" role="tablist" aria-label="Sort cities">
              {(
                [
                  ["bustRate", "By bust rate"],
                  ["mae", "By MAE"],
                  ["name", "A to Z"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={citySort === k} className={citySort === k ? "active" : ""} onClick={() => setCitySort(k)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div style={{ maxHeight: 420, overflow: "auto", marginTop: 10 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>City</th>
                  <th className="right">Bust rate</th>
                  <th className="right">MAE (C)</th>
                  <th className="right">Cases</th>
                </tr>
              </thead>
              <tbody>
                {cities.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="body-medium">{c.name}</span>
                      <div className="muted" style={{ fontSize: "0.74rem" }}>
                        {c.state}
                      </div>
                    </td>
                    <td className="right num">{pct(c.bustRate, 1)}</td>
                    <td className="right num">{c.mae.toFixed(2)}</td>
                    <td className="right num muted">{c.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <span className="label">Largest real busts in the window</span>
          <h3 className="card-heading" style={{ marginTop: 4 }}>
            Where the forecast missed by the widest margin
          </h3>
          <div style={{ maxHeight: 470, overflow: "auto", marginTop: 10 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>City</th>
                  <th>Date</th>
                  <th className="right">Lead</th>
                  <th className="right">Forecast</th>
                  <th className="right">Observed</th>
                  <th className="right">Error</th>
                </tr>
              </thead>
              <tbody>
                {v.events.slice(0, 40).map((e, i) => (
                  <tr key={`${e.cityId}-${e.date}-${e.lead}-${e.target}-${i}`}>
                    <td>
                      <span className="body-medium">{e.city}</span>
                      <div className="muted" style={{ fontSize: "0.74rem" }}>
                        {e.state}
                      </div>
                    </td>
                    <td className="num">{fmtDate(e.date)}</td>
                    <td className="right num">D{e.lead}</td>
                    <td className="right num">
                      {e.target === "tmax" ? `${e.forecast.toFixed(1)} C` : `${e.forecast.toFixed(1)} mm`}
                    </td>
                    <td className="right num">
                      {e.target === "tmax" ? `${e.observed.toFixed(1)} C` : `${e.observed.toFixed(1)} mm`}
                    </td>
                    <td className="right num" style={{ color: "var(--low)", fontWeight: 600 }}>
                      {e.error > 0 ? "+" : ""}
                      {e.error.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
