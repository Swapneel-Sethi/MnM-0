"use client";

import type { CityPoint, GeoShapes } from "@/lib/geo";

interface IndiaMapProps {
  shapes: GeoShapes;
  riskByState: Map<string, number | null>;
  points: CityPoint[];
  pointRisk: Map<string, number | null>;
  colorFor: (p: number | null) => string;
  onHover: (code: string | null) => void;
}

export default function IndiaMap({ shapes, riskByState, points, pointRisk, colorFor, onHover }: IndiaMapProps) {
  return (
    <svg viewBox={`0 0 ${shapes.width} ${shapes.height}`} role="img" aria-label="India state map shaded by forecast bust probability">
      <rect x={0} y={0} width={shapes.width} height={shapes.height} fill="#000000" />
      <g>
        {shapes.states.map((s) => {
          const p = riskByState.get(s.code) ?? null;
          return (
            <path
              key={s.code}
              d={s.d}
              fill={colorFor(p)}
              stroke="#0b0d10"
              strokeWidth={0.7}
              tabIndex={0}
              style={{ cursor: "pointer", transition: "fill 160ms ease", outline: "none" }}
              onMouseEnter={() => onHover(s.code)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(s.code)}
              onBlur={() => onHover(null)}
            >
              <title>{`${s.name}: ${p === null ? "no data" : `${Math.round(p * 100)}% bust risk`}`}</title>
            </path>
          );
        })}
      </g>
      <path d={shapes.outline} fill="none" stroke="#8AB4F8" strokeOpacity={0.5} strokeWidth={1.1} pointerEvents="none" />
      <g pointerEvents="none">
        {points.map((pt) => {
          const p = pointRisk.get(pt.id) ?? null;
          const fill = p === null ? "#A1A6AD" : p <= 0.35 ? "#81C995" : p <= 0.6 ? "#FDD663" : "#F28B82";
          return <circle key={pt.id} cx={pt.x} cy={pt.y} r={2.2} fill={fill} stroke="#000000" strokeWidth={0.6} />;
        })}
      </g>
    </svg>
  );
}
