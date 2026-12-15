"use client";

import { useState } from "react";
import type { ConfidenceModelFile, Snapshot } from "@/lib/types";

interface MethodViewProps {
  calibration: ConfidenceModelFile;
  snapshot: Snapshot;
  normalsWindow: string;
}

const FEATURE_TEXT: Record<string, string> = {
  spreadTmax: "Standard deviation of the four core model forecasts of daily maximum temperature",
  jumpTmax: "Absolute change in the consensus maximum temperature from the previous lead day",
  anomTmax: "Distance of the forecast from the day of year climatological normal",
  spreadTmin: "Standard deviation of the four core model forecasts of daily minimum temperature",
  jumpTmin: "Absolute change in the consensus minimum temperature from the previous lead day",
  anomTmin: "Distance of the forecast from the day of year climatological normal",
  logSpreadPrecip: "Log of one plus the standard deviation of the four core model rainfall forecasts",
  logConsensusPrecip: "Log of one plus the consensus rainfall total",
  logJumpPrecip: "Log of one plus the absolute change in consensus rainfall from the previous lead day",
  logAnomPrecip: "Log of one plus the distance of rainfall from the day of year normal",
  leadNorm: "Lead day scaled to the range minus one to plus one across days one to seven",
};

export default function MethodView({ calibration, snapshot, normalsWindow }: MethodViewProps) {
  const [openTarget, setOpenTarget] = useState<"tmax" | "tmin" | "precip">("tmax");
  const model = calibration.models[openTarget];
  const targets: ("tmax" | "tmin" | "precip")[] = ["tmax", "tmin", "precip"];
  const targetLabel: Record<string, string> = { tmax: "Maximum temperature", tmin: "Minimum temperature", precip: "Rainfall" };

  return (
    <div>
      <section className="banner" aria-label="Method summary">
        <div className="banner-copy">
          <span className="label">Method and public API</span>
          <h1 className="hero-display">How bustcast decides that a forecast may bust</h1>
          <p>
            Something is a forecast bust when the error on the day gets large compared with normal model behaviour. bustcast learns
            what real busts looked like over the recent past, using only archived operational forecasts and archived observations,
            then scores today's live forecast with that model.
          </p>
        </div>
      </section>

      <div className="grid-2">
        <div className="card">
          <span className="label">Step one</span>
          <h3 className="section-display" style={{ marginTop: 4 }}>
            Inputs
          </h3>
          <p className="body" style={{ color: "var(--muted-ink)" }}>
            For every monitoring city and for each of the next {snapshot.meta.leadDays} lead days, bustcast collects four core
            global models, ECMWF IFS, GFS, ICON and GEM, together with five more models for the agreement table and the 50 member
            ECMWF ensemble for spread. Inputs per day:
          </p>
          <ul className="body" style={{ color: "var(--muted-ink)", paddingLeft: 18, lineHeight: 1.7 }}>
            <li>Consensus of the four core models for maximum temperature, minimum temperature and rainfall</li>
            <li>Model spread, the standard deviation across the four core models</li>
            <li>Lead day jump, the change from the previous lead day in the same run</li>
            <li>Anomaly from the day of year climatological normal built from {normalsWindow} of archive data</li>
          </ul>
        </div>
        <div className="card">
          <span className="label">Step two</span>
          <h3 className="section-display" style={{ marginTop: 4 }}>
            Bust definition and label
          </h3>
          <p className="body" style={{ color: "var(--muted-ink)" }}>
            A day is labelled a bust when the absolute error of the core consensus reaches a fixed threshold. The two temperature
            thresholds sit near the 90th percentile of the archived error distribution, and rainfall uses a fixed 8 mm departure,
            which keeps the bust base rate in the tail of the distribution:
          </p>
          <table className="table" style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>Target</th>
                <th className="right">Threshold</th>
                <th className="right">Base rate in training</th>
              </tr>
            </thead>
            <tbody>
              {targets.map((t) => (
                <tr key={t}>
                  <td className="body-medium">{targetLabel[t]}</td>
                  <td className="right num">
                    {calibration.models[t].threshold} {calibration.models[t].unit}
                  </td>
                  <td className="right num">{Math.round(calibration.models[t].metrics.positiveRate * 100)}% on test</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="notice" style={{ marginTop: 12 }}>
            Training window {calibration.windowStart} to {calibration.windowEnd} across {calibration.trainCities} cities, with the final
            14 days held out in time for scoring: {calibration.testRows.toLocaleString("en-IN")} test rows,{" "}
            {calibration.trainRows.toLocaleString("en-IN")} training rows.
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <span className="label">Step three</span>
        <h3 className="section-display" style={{ marginTop: 4 }}>
          Calibrated probability model
        </h3>
        <p className="body" style={{ color: "var(--muted-ink)" }}>
          bustcast fits one logistic regression per target on standardised features with L2 regularisation. The output is a
          calibrated probability that the day busts. The day score is the highest of the three target probabilities, and that
          number drives the confidence band: high confidence below {Math.round(calibration.bands.highMax * 100)} percent, watch up
          to {Math.round(calibration.bands.mediumMax * 100)} percent, and low confidence above it.
        </p>
        <div className="segmented" style={{ marginTop: 12 }} role="tablist" aria-label="Select target model">
          {targets.map((t) => (
            <button key={t} role="tab" aria-selected={openTarget === t} className={openTarget === t ? "active" : ""} onClick={() => setOpenTarget(t)}>
              {targetLabel[t]}
            </button>
          ))}
        </div>
        <div style={{ overflowX: "auto", marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Feature</th>
                <th>Meaning</th>
                <th className="right">Coefficient</th>
                <th className="right">Mean</th>
                <th className="right">Std</th>
              </tr>
            </thead>
            <tbody>
              {model.features.map((f, i) => (
                <tr key={f}>
                  <td className="body-medium">{f}</td>
                  <td className="muted" style={{ maxWidth: 420 }}>
                    {FEATURE_TEXT[f] ?? f}
                  </td>
                  <td className="right num" style={{ color: model.coefs[i] >= 0 ? "var(--low)" : "var(--action-soft)", fontWeight: 600 }}>
                    {model.coefs[i] >= 0 ? "+" : ""}
                    {model.coefs[i].toFixed(3)}
                  </td>
                  <td className="right num muted">{model.means[i].toFixed(2)}</td>
                  <td className="right num muted">{model.stds[i].toFixed(2)}</td>
                </tr>
              ))}
              <tr>
                <td className="body-medium">Intercept</td>
                <td className="muted">Base log odds before features</td>
                <td className="right num">{model.intercept.toFixed(3)}</td>
                <td className="right num muted">n/a</td>
                <td className="right num muted">n/a</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="muted" style={{ fontSize: "0.82rem", marginTop: 10 }}>
          Positive coefficients raise bust risk, negative coefficients lower it. Test AUC {model.metrics.auc.toFixed(2)}, Brier{" "}
          {model.metrics.brier.toFixed(3)} against a climatology baseline of {model.metrics.brierClimatology.toFixed(3)}.
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <span className="label">Step four</span>
        <h3 className="section-display" style={{ marginTop: 4 }}>
          Public API
        </h3>
        <p className="body" style={{ color: "var(--muted-ink)" }}>
          Every page reads from the same JSON files, and the same data is exposed over HTTP. No key is needed. Responses are
          summarised for the dashboard or returned in full.
        </p>
        <div className="stack" style={{ marginTop: 12 }}>
          <div>
            <div className="label">All cities, next lead days</div>
            <div className="endpoint">GET /api/forecast</div>
          </div>
          <div>
            <div className="label">One city, full model detail</div>
            <div className="endpoint">GET /api/forecast?city=delhi</div>
          </div>
          <div>
            <div className="label">One city and one lead day</div>
            <div className="endpoint">GET /api/forecast?city=delhi&amp;lead=3</div>
          </div>
          <div>
            <div className="label">Verification record</div>
            <div className="endpoint">GET /api/verification</div>
          </div>
          <div>
            <div className="label">Calibration model</div>
            <div className="endpoint">GET /api/calibration</div>
          </div>
        </div>
        <hr className="hr" />
        <div className="label">Example response, one lead day</div>
        <pre
          className="endpoint"
          style={{ whiteSpace: "pre", lineHeight: 1.5, marginTop: 6 }}
        >{`{
  "city": "delhi",
  "name": "Delhi",
  "date": "2026-12-17",
  "lead": 3,
  "pBust": 0.41,
  "pTmax": 0.38,
  "pTmin": 0.22,
  "pPrecip": 0.41,
  "confidence": "medium",
  "consensus": { "tmax": 19.9, "tmin": 8.3, "precip": 0.0 },
  "spread": { "tmax": 1.4, "tmin": 2.1, "precip": 0.3 },
  "reasons": [ "Models disagree on the maximum temperature by about 1.4 degrees" ]
}`}</pre>
        <div className="muted" style={{ fontSize: "0.8rem", marginTop: 10 }}>
          The response above is a shape example. Call the endpoint for live values. Field names match data/snapshot.json.
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <span className="label">Limits and honesty</span>
        <h3 className="section-display" style={{ marginTop: 4 }}>
          What this is and what it is not
        </h3>
        <ul className="body" style={{ color: "var(--muted-ink)", paddingLeft: 18, lineHeight: 1.7 }}>
          <li>
            bustcast is built on the official SIH 2026 problem statement SIH26079 from the Ministry of Earth Sciences and NCMRWF.
            The SIH idea submission window for 2026 is closed, so this is an independent working prototype on that statement.
          </li>
          <li>
            NCMRWF NEPS and IMD operational grids are not public. bustcast therefore uses the same class of operational global
            models through the Open Meteo aggregation layer. In production the fetch URLs are a single configuration point and can
            be pointed at NCMRWF endpoints.
          </li>
          <li>
            Open Meteo free tier limits are up to 10,000 weighted calls per day. The pipeline paces itself and refreshes the
            snapshot once per day from GitHub Actions, so the website serves static JSON and never calls a weather API on page
            load.
          </li>
          <li>
            The data pipeline uses zero synthetic values. Calibration, verification and snapshot files are produced only from live
            and archived Open Meteo responses.
          </li>
          <li>Not an official government forecast. Use it alongside IMD and NCMRWF bulletins.</li>
        </ul>
      </div>
    </div>
  );
}
