# bustcast

Forecast bust detection and a confidence layer for India, built on the official SIH 2026 problem statement **SIH26079** (Ministry of Earth Sciences, NCMRWF): *AI Based Forecast Bust Detection for Medium Range Weather Forecasts*.

A forecast bust is a day where the operational forecast misses the observation by much more than usual. bustcast scores every monitoring city for the next 10 lead days, marks where a bust is most likely, explains why in plain language, and verifies its own probabilities against archived forecasts.

Live app: https://bustcast.vercel.app

## What the app does

- **Dashboard** `/` tracks 52 cities across every state and union territory. For each lead day it shows a calibrated bust probability, the three target risks (maximum temperature, minimum temperature, rainfall), the consensus and spread of four core global models (ECMWF IFS, GFS, ICON, GEM), the ECMWF 50 member ensemble spread, and a ranked list of reasons behind the score.
- **India risk map** `/map` shades all 36 states and union territories for any lead day, from day 1 to day 10. Geometry comes from vardhan-maps (c) OpenStreetMap contributors, ODbL 1.0, projected on the server with d3-geo.
- **Verification** `/verify` shows real errors from a 21 day backtest of archived operational forecasts: mean absolute error and bust rate by lead day, consensus against each model, city ranking, the largest real busts in the window, and held out calibration quality (AUC, Brier score against climatology, reliability bins).
- **Method and API** `/method` documents the inputs, the bust definition, the features and coefficients of every logistic model, and the public API.
- **Public API**, no key needed:
  - `GET /api/forecast` all cities, all lead days
  - `GET /api/forecast?city=delhi` one city
  - `GET /api/forecast?city=delhi&lead=3` one city and one lead day
  - `GET /api/forecast?city=delhi&models=1` include per model values
  - `GET /api/verification` full verification record
  - `GET /api/calibration` calibration model, coefficients and metrics

## How it works

1. **Live snapshot** (`scripts/refresh.ts`, `lib/assemble.ts`): pulls the daily forecast for all cities from nine global models, plus the ECMWF ensemble, plus the day of year climatological normals, then computes consensus, spread, lead day jump and anomaly for every city and lead day.
2. **Calibration** (`scripts/calibrate.mjs`): rebuilds the 2021 to 2025 day of year normals from the archive, then trains one L2 regularised logistic regression per target on the last 45 days of real previous runs archives. The final 14 days are held out in time for scoring. A day is labelled a bust when the four model consensus misses the archived observation by at least 2 C (maximum temperature), 2 C (minimum temperature) or 8 mm (rainfall).
3. **Verification** (`scripts/verify.mjs`): a separate 21 day backtest across all 52 cities and the four core models, writing error quantiles, lead day curves, per city and per model tables, and the largest real bust events.
4. **Scoring** (`lib/score.ts`): applies the fitted logistic models to the live features, extrapolates lead days 8 to 10 with the fitted lead slope, assigns the confidence band (high under 35 percent, watch up to 60 percent, low above) and builds the reasons list from the weighted feature contributions.

The pipeline runs from GitHub Actions (`.github/workflows/pipeline.yml`): on push, on demand, and daily at 04:30 UTC. It writes five JSON files to `data/` (`normals.json`, `calibration.json`, `snapshot.json`, `map.json`, `verification.json`) and commits them. The Next.js app on Vercel reads only those static files, so the site never calls a weather API at request time.

## Data and honesty

- **Zero synthetic data.** Every value in `data/` comes from real Open-Meteo responses: the archive API for observations and climatology, the previous runs API for archived operational forecasts, and the forecast and ensemble APIs for the live snapshot.
- **Model choice.** NCMRWF NEPS and IMD operational grids are not public. bustcast uses the same class of operational global models through the Open-Meteo aggregation layer. All upstream URLs live in `lib/om.ts` and `scripts/`, so swapping in NCMRWF endpoints is one configuration change.
- **Rate limits.** The Open-Meteo free tier allows 600 weighted units per minute, 5,000 per hour and 10,000 per day with one concurrent request per IP. `scripts/lib/http.mjs` serialises every request, tracks the three windows from response headers, and honours Retry-After on 429. A full calibration plus snapshot plus verification refresh costs about 6,300 units.
- **Not an official government forecast.** Use it alongside IMD and NCMRWF bulletins.

## Running locally

```bash
npm install
npm run calibrate   # normals plus calibration, about 10 minutes, paced for the free tier
npm run refresh:ts  # live snapshot and map data
npm run verify      # verification record
npm test            # offline data contract checks
npm run dev         # http://localhost:3000
```

## Repository layout

```
app/            Next.js routes (dashboard, map, verify, method, api)
components/     Client components for the interactive views
lib/            Shared logic: models, scoring, assembly, geography, data loaders
scripts/        Pipeline: calibrate.mjs, refresh.ts, verify.mjs, test/selftest.mjs, lib/http.mjs
scripts/source/ India state and outline GeoJSON
data/           Generated data files (committed by the pipeline)
docs/DESIGN.md  earth-google design specification the UI follows
```

## Design

The interface follows the earth-google template from opendesignmd.com (MIT), saved at `docs/DESIGN.md`: pure black canvas, one blue action colour, Apple system fonts, floating panels and pills, segmented controls, and no gradients.

## Credits

- Problem statement: SIH 2026 SIH26079, Ministry of Earth Sciences and NCMRWF.
- Forecast and observed data: Open-Meteo (CC BY 4.0), covering ECMWF, NOAA GFS, DWD ICON, ECCC GEM and other operational models.
- India boundaries: vardhan-maps, (c) OpenStreetMap contributors, ODbL 1.0.
- UI template: earth-google on opendesignmd.com (MIT).
