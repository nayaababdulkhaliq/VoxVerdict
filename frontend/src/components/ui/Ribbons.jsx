const lines = Array.from({ length: 28 }, (_, i) => {
  const o = i * 4;
  return `M-200 ${700 - o} C 250 ${420 + o}, 600 ${900 - o}, 980 ${440 + o} S 1480 ${200 + o}, 1800 ${60 + o * 0.5}`;
});

export default function Ribbons() {
  return (
    <div className="ribbons" aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="rb-fill" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="var(--brand)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--brand)" stopOpacity=".45" />
          </linearGradient>
        </defs>
        <path d="M980 -20 C 1180 190, 1380 120, 1640 330 L1640 -20 Z" fill="url(#rb-fill)" />
        <g className="rb-b">
          {lines.map((d, i) => (
            <path key={i} d={d} fill="none" stroke="var(--brand)" strokeOpacity=".22" strokeWidth=".7" />
          ))}
        </g>
      </svg>
    </div>
  );
}