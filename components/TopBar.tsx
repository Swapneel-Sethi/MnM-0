"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { City } from "@/lib/types";

interface TopBarProps {
  cities: City[];
  validDateIst: string;
  generatedAt: string;
}

function formatIst(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function TopBar({ cities, validDateIst, generatedAt }: TopBarProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return cities
      .filter((c) => c.name.toLowerCase().includes(q) || c.state.toLowerCase().includes(q))
      .slice(0, 8);
  }, [cities, query]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function go(id: string) {
    setOpen(false);
    setQuery("");
    router.push(`/?city=${id}`);
  }

  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="bustcast home">
        <span className="brand-mark" aria-hidden="true">
          B
        </span>
        bustcast
      </a>
      <div className="search-pill" ref={boxRef}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
          <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results.length) go(results[0].id);
          }}
          placeholder="Search a city or state"
          aria-label="Search a city or state"
        />
        {open && results.length > 0 && (
          <div className="search-results" role="listbox" aria-label="City results">
            {results.map((c) => (
              <button key={c.id} className="search-result" role="option" aria-selected="false" onClick={() => go(c.id)}>
                <span className="body-medium">{c.name}</span>
                <span className="muted" style={{ fontSize: "0.78rem" }}>
                  {c.state}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="topbar-spacer" />
      <div className="topbar-meta">
        <span>
          Forecast valid from <strong style={{ color: "var(--ink)", fontWeight: 500 }}>{validDateIst}</strong>
        </span>
        <span aria-hidden="true">|</span>
        <span>Updated {formatIst(generatedAt)} IST</span>
      </div>
    </header>
  );
}
