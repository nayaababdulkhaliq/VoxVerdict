import { useEffect, useRef } from "react";

const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const rr = (ctx, x, y, w, h) => {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, w / 2); else ctx.rect(x, y, w, h);
  ctx.fill();
};

export default function LiveWave({ analyserRef, height = 120 }) {
  const ref = useRef(null);
  const ptr = useRef(-999);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv.getContext("2d");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, frame = 0, vis = true, data = null;
    let color = cssVar("--brand-text");
    const sm = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize); ro.observe(cv); resize();
    const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting; }); io.observe(cv);

    const draw = (ms) => {
      raf = requestAnimationFrame(draw);
      if (!vis || document.hidden) return;
      if (frame++ % 45 === 0) color = cssVar("--brand-text");
      const t = still ? 0 : ms / 1000;
      const an = analyserRef.current;
      if (an) {
        if (!data || data.length !== an.frequencyBinCount) data = new Uint8Array(an.frequencyBinCount);
        an.getByteFrequencyData(data);
      }
      const bw = 4, gap = 4;
      const n = Math.max(12, Math.floor((w + gap) / (bw + gap)));
      const x0 = (w - (n * (bw + gap) - gap)) / 2;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const env = Math.sin(Math.PI * u) ** 0.8;
        const x = x0 + i * (bw + gap);
        let a;
        if (an) {
          const k = Math.abs(u - 0.5) * 2;
          a = Math.min(1, (data[2 + Math.floor(k * 56)] / 255) * 1.7);
        } else {
          a = env * (0.2 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.7 + i * 0.55)) * (0.6 + 0.4 * Math.abs(Math.sin(i * 1.3))));
        }
        const d = (x - ptr.current) / 70;
        a += 0.5 * Math.exp(-d * d) * (0.5 + 0.5 * env);
        const prev = sm[i] ?? a;
        sm[i] = prev + (a - prev) * 0.28;
        const bh = Math.min(h, Math.max(4, sm[i] * h * 0.95));
        rr(ctx, x, (h - bh) / 2, bw, bh);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [analyserRef]);

  return (
    <canvas ref={ref} className="live" style={{ height }} aria-hidden="true"
      onPointerMove={(e) => { ptr.current = e.clientX - e.currentTarget.getBoundingClientRect().left; }}
      onPointerLeave={() => { ptr.current = -999; }} />
  );
}