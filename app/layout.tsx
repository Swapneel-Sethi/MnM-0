import type { Metadata } from "next";
import "./globals.css";
import { loadSnapshot } from "@/lib/data";
import TopBar from "@/components/TopBar";
import Rail from "@/components/Rail";

export const metadata: Metadata = {
  title: "bustcast | Forecast bust detection for India",
  description:
    "A forecast confidence layer for India that flags likely weather forecast busts across the next ten days using real operational model data.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  let cities: { id: string; name: string; state: string; stateCode: string; lat: number; lon: number }[] = [];
  let validDateIst = "";
  let generatedAt = new Date().toISOString();
  try {
    const snapshot = loadSnapshot();
    cities = snapshot.cities.map((c) => c.city);
    validDateIst = snapshot.validDateIst;
    generatedAt = snapshot.generatedAt;
  } catch {
    // If data has not been generated yet the pages render their own empty states.
  }
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <TopBar cities={cities} validDateIst={validDateIst} generatedAt={generatedAt} />
          <div className="stage">
            <Rail />
            <main className="content">{children}</main>
          </div>
          <footer className="footer">
            <span className="legal">
              bustcast follows the SIH 2026 problem statement SIH26079 from the Ministry of Earth Sciences and NCMRWF.
              Forecast fields come from the Open Meteo aggregation layer, covering operational global models. India
              boundary data from vardhan-maps, (c) OpenStreetMap contributors, ODbL 1.0.
            </span>
            <span className="legal">Not an official government forecast. Use alongside IMD and NCMRWF bulletins.</span>
          </footer>
        </div>
      </body>
    </html>
  );
}
