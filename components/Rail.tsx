"use client";

import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Dashboard", match: (p: string) => p === "/" },
  { href: "/map", label: "India risk map", match: (p: string) => p.startsWith("/map") },
  { href: "/verify", label: "Verification", match: (p: string) => p.startsWith("/verify") },
  { href: "/method", label: "Method and API", match: (p: string) => p.startsWith("/method") },
];

export default function Rail() {
  const pathname = usePathname() || "/";
  return (
    <nav className="rail" aria-label="Primary">
      <div className="rail-title label">Workspace</div>
      {ITEMS.map((item) => {
        const active = item.match(pathname);
        return (
          <a key={item.href} href={item.href} className={`rail-item${active ? " active" : ""}`} aria-current={active ? "page" : undefined}>
            {item.label}
          </a>
        );
      })}
      <div className="rail-footer">
        Built on SIH 2026 problem statement SIH26079, Ministry of Earth Sciences and NCMRWF.
      </div>
    </nav>
  );
}
