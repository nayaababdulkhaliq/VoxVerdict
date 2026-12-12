import { useMemo } from "react";

export default function Waveform({ count = 48, height = 72, seed = 0, className = "" }) {
  const hs = useMemo(() => Array.from({ length: count }, (_, i) => {
    const env = Math.sin(Math.PI * (i / (count - 1))) ** 0.8;
    return Math.round(12 + 88 * env * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * 0.6 + seed))));
  }), [count, seed]);

  return (
    <div className={`wave ${className}`} style={{ height }} aria-hidden="true">
      {hs.map((h, i) => (
        <span key={i} style={{ height: `${h}%`, animationDelay: `${(i % 14) * -0.17}s` }} />
      ))}
    </div>
  );
}