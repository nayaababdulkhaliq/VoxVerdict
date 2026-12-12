import { useEffect, useRef, useState } from "react";
import { animate, useInView, useMotionValue, useMotionValueEvent } from "framer-motion";

const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const gate = (x) => sstep(-0.2, 0.3, Math.sin(x * 0.17) + 0.35 * Math.sin(x * 0.41));
const rr = (ctx, x, y, w, h) => {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, w / 2); else ctx.rect(x, y, w, h);
  ctx.fill();
};

function bar(x, t) {
  const nat = gate(x) * (0.3 + 0.7 * Math.abs(Math.sin(x * 1.9) * Math.cos(x * 0.7 + 1)));
  const syn = (0.88 + 0.12 * Math.sin(x * 0.3)) * (0.55 + 0.25 * Math.abs(Math.sin(x * 0.6)));
  return (1 - t) * nat + t * syn;
}

function cell(xb, xi, r, t) {
  const f0n = 3 + 1.1 * Math.sin(xb * 0.16) + 0.5 * Math.sin(xb * 0.41 + 1);
  const dn = Math.abs(r / f0n - Math.round(r / f0n)) * f0n;
  const nat = gate(xb) * (Math.exp((-dn * dn) / 0.35) * Math.exp(-r / 16) + 0.14 * hash(xi, r));
  const f0s = 3.2;
  const ds = Math.abs(r / f0s - Math.round(r / f0s)) * f0s;
  const syn = (0.88 + 0.12 * Math.sin(xb * 0.3)) * Math.exp((-ds * ds) / 0.12) * (1 - sstep(16, 20, r)) + 0.02 * hash(xi, r);
  return (1 - t) * nat + t * syn;
}

const captions = {
  nat: "Natural speech: pitch drifts, breath and noise fill the gaps, and the highs fade out gradually.",
  mid: "Drag the slider to compare the two.",
  syn: "Synthetic speech can look unusually clean: steady pitch, tidy harmonics and a sharp cut-off in the highs.",
};

export default function Morph() {
  const wrap = useRef(null);
  const cv = useRef(null);
  const range = useRef(null);
  const anim = useRef(null);
  const seen = useRef(false);
  const t = useMotionValue(0);
  const [mode, setMode] = useState("nat");
  const inView = useInView(wrap, { margin: "-10% 0px" });

  useMotionValueEvent(t, "change", (v) => {
    setMode(v < 0.35 ? "nat" : v > 0.65 ? "syn" : "mid");
    if (range.current) range.current.value = v * 100;
  });

  useEffect(() => {
    if (inView && !seen.current) {
      seen.current = true;
      anim.current = animate(t, [0, 1, 0], { duration: 4.5, times: [0, 0.5, 1], ease: "easeInOut" });
    }
  }, [inView, t]);

  useEffect(() => {
    if (!inView) return;
    const c = cv.current;
    const ctx = c.getContext("2d");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, frame = 0;
    let on = cssVar("--brand-text");

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = c.clientWidth; h = c.clientHeight;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize); ro.observe(c); resize();

    const loop = (ms) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      if (frame++ % 45 === 0) on = cssVar("--brand-text");
      const v = t.get();
      const shift = still ? 0 : (ms / 1000) * 6;
      const wfH = h * 0.4, bw = 3, gap = 6;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = on;
      ctx.globalAlpha = 1;
      const n = Math.floor(w / (bw + gap));
      for (let i = 0; i < n; i++) {
        const bh = Math.max(3, bar(i + shift, v) * wfH);
        rr(ctx, i * (bw + gap) + 1, (wfH - bh) / 2, bw, bh);
      }
      const top = wfH + 18, rows = 26, ch = (h - top) / rows, cw = 5;
      const cols = Math.floor(w / cw);
      for (let k = 0; k < cols; k++) {
        const xb = (k * cw) / (bw + gap) + shift;
        const xi = k + Math.floor((shift * (bw + gap)) / cw);
        for (let r = 0; r < rows; r++) {
          const I = cell(xb, xi, r, v);
          if (I < 0.05) continue;
          ctx.globalAlpha = Math.min(1, I * 1.25);
          ctx.fillRect(k * cw, top + (rows - 1 - r) * ch, cw - 1, ch - 1);
        }
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [inView, t]);

  const go = (to) => {
    anim.current?.stop();
    anim.current = animate(t, to, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
  };

  return (
    <div ref={wrap}>
      <div className="morph glass">
        <canvas ref={cv} aria-hidden="true" />
        <div className="morph-ctrl">
          <button className={mode === "nat" ? "on" : ""} onClick={() => go(0)}>Natural</button>
          <input ref={range} type="range" min="0" max="100" defaultValue="0"
            aria-label="Morph between natural and synthetic speech"
            onChange={(e) => { anim.current?.stop(); t.set(e.target.value / 100); }} />
          <button className={mode === "syn" ? "on" : ""} onClick={() => go(1)}>Synthetic</button>
        </div>
        <p className="morph-cap" aria-live="polite">{captions[mode]}</p>
      </div>
      <p className="morph-note">Top: waveform. Bottom: spectrogram (frequency over time). Illustration only. VoxVerdict’s model learns subtle cues from data and does not rely on one visible rule.</p>
    </div>
  );
}