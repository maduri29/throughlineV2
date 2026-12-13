import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

export default function Loader({
  label = "FADE IN:",
  inline = false,
  kind = "clap",
}: {
  label?: string;
  inline?: boolean;
  kind?: "clap" | "countdown" | "slug";
}) {
  if (kind === "countdown") return <Countdown label={label} />;
  if (kind === "slug") return <Slug />;
  return (
    <div className={`tln-loader${inline ? " tln-loader--inline" : ""}`} role="status">
      <span className="tln-clap" aria-hidden="true">
        <span className="tln-clap__slate" />
        <span className="tln-clap__body" />
      </span>
      <span className="tln-loader__label">{label}</span>
    </div>
  );
}

function Countdown({ label }: { label: string }) {
  const reduced = Boolean(useReducedMotion());
  const [n, setN] = useState(3);
  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => setN((v) => (v <= 1 ? 3 : v - 1)), 1000);
    return () => clearInterval(t);
  }, [reduced]);
  return (
    <div className="tln-loader" role="status" aria-label={label}>
      <span className="tln-countdown" aria-hidden="true">
        <span className="tln-countdown__hand" />
        <span className="tln-countdown__num">{n}</span>
      </span>
      <span className="tln-loader__label">{label}</span>
    </div>
  );
}

function Slug() {
  const line = "INT. KITCHEN - NIGHT";
  const reduced = Boolean(useReducedMotion());
  const [ti, setTi] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => setTi((v) => (v > line.length + 14 ? 0 : v + 1)), 110);
    return () => clearInterval(t);
  }, [reduced]);
  return (
    <div className="tln-loader" role="status" aria-label="Loading editor">
      <span className="tln-slug" aria-hidden="true">
        {reduced ? line : line.slice(0, Math.min(ti, line.length))}
        <span className="tln-slug__caret" />
      </span>
    </div>
  );
}
