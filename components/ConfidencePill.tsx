import type { Confidence } from "@/lib/types";

const LABEL: Record<Confidence, string> = {
  high: "High confidence",
  medium: "Watch",
  low: "Low confidence",
};

export default function ConfidencePill({ value, compact = false }: { value: Confidence | null; compact?: boolean }) {
  if (!value) return <span className="conf conf-medium">Unscored</span>;
  return (
    <span className={`conf conf-${value}`} title={LABEL[value]}>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor", display: "inline-block" }} />
      {compact ? value : LABEL[value]}
    </span>
  );
}
