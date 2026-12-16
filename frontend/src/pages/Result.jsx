
import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Play, Pause, CheckCircle2, AlertTriangle, RotateCcw, History, Info, FlaskConical } from "lucide-react";
import { getAnalysis, clearAnalysis } from "../lib/analysisStore";
import "./result.css";

const BARS = 64;
const SCAN_MS = 2000;
// Placeholder rule: below this the page tells the user the system is unsure.
// Replace with a value based on the real calibration once the model is evaluated.
const LOW_CONF = 0.65;

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function fallbackPeaks(seed) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: BARS }, (_, i) => {
    h = (h * 1664525 + 1013904223) >>> 0;
    const env = 0.35 + 0.65 * Math.abs(Math.sin(i / 5.5 + (h % 7)));
    return Math.max(0.12, Math.min(1, env * (0.55 + (h % 100) / 220)));
  });
}

async function decodePeaks(url) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  try {
    const buf = await (await fetch(url)).arrayBuffer();
    const audio = await ctx.decodeAudioData(buf);
    const data = audio.getChannelData(0);
    const size = Math.floor(data.length / BARS);
    if (size < 1) return null;
    const peaks = [];
    for (let i = 0; i < BARS; i++) {
      let max = 0;
      for (let j = i * size; j < (i + 1) * size; j += 8) max = Math.max(max, Math.abs(data[j]));
      peaks.push(max);
    }
    const top = Math.max(...peaks) || 1;
    return peaks.map((p) => Math.max(0.1, p / top));
  } finally {
    ctx.close().catch(() => {});
  }
}

// FIXED: Removed synchronous setState from the effect.
function useCountUp(target, run, ms = 1300) {
  const [v, setV] = useState(0);

  useEffect(() => {
    if (!run) return;

    let raf, t0;

    const tick = (t) => {
      if (t0 === undefined) t0 = t;
      const p = Math.min(1, (t - t0) / ms);
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, run, ms]);

  return v;
}

export default function Result() {
  const data = getAnalysis();
  if (!data) return <Navigate to="/analyze" replace />;
  return <ResultView data={data} />;
}

function ResultView({ data }) {
  const { result, audioUrl, fileName } = data;
  const reduce = useReducedMotion();
  const ok = result.verdict === "genuine";
  const [phase, setPhase] = useState(reduce ? "done" : "scan");
  const [peaks, setPeaks] = useState(() => fallbackPeaks(fileName || "audio"));
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dur, setDur] = useState(0);
  const audioRef = useRef(null);

  // FIXED: No synchronous setState inside this effect.
  useEffect(() => {
    if (reduce) return;

    const t = setTimeout(() => setPhase("done"), SCAN_MS + 150);
    return () => clearTimeout(t);
  }, [reduce]);

  useEffect(() => {
    let alive = true;
    if (audioUrl) decodePeaks(audioUrl).then((p) => { if (alive && p) setPeaks(p); }).catch(() => {});
    return () => { alive = false; };
  }, [audioUrl]);

  // FIXED: Respect reduced-motion preference immediately.
  const done = reduce || phase === "done";
  const pct = useCountUp(Math.round(result.confidence * 100), done);
  const low = result.confidence < LOW_CONF;

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  };

  const seek = (e) => {
    const a = audioRef.current;
    if (!a || !done || !Number.isFinite(a.duration) || !a.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * a.duration;
  };

  return (
    <section className={`section rs ${ok ? "ok" : "bad"}`}>
      <div className="container rs-wrap">
        {result.demo && (
          <div className="rs-demo" role="note">
            <FlaskConical size={18} aria-hidden="true" />
            <span><b>Demo mode.</b> This result is a placeholder and not a real detection. The trained model is not connected yet.</span>
          </div>
        )}

        <span className="eyebrow">Result</span>
        <h1 className="h-2 rs-title" aria-live="polite">
          {!done ? "Reading the waveform…" : ok ? "This sounds like a genuine voice" : "This voice looks AI-generated"}
        </h1>
        <p className="rs-file" title={fileName}>{fileName}</p>

        <div className="rs-card glass">
          <div className={`rs-stage ${done ? "done" : "scan"}`} style={{ "--step": `${SCAN_MS / BARS}ms`, "--scan": `${SCAN_MS}ms` }}
            onClick={seek}>
            <div className="rs-bars" aria-hidden="true">
              {peaks.map((p, i) => (
                <i key={i} className={`rs-bar ${done && i / BARS < progress ? "played" : ""}`} style={{ "--h": p, "--i": i }} />
              ))}
            </div>
            {!done && <span className="rs-line" aria-hidden="true" />}
          </div>

          <div className="rs-player">
            <button className="rs-play" onClick={toggle} disabled={!audioUrl} aria-label={playing ? "Pause audio" : "Play audio"}>
              {playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
            </button>
            <span className="rs-time">{dur ? `${fmtTime(progress * dur)} / ${fmtTime(dur)}` : "Audio"}</span>
            <audio ref={audioRef} src={audioUrl} preload="metadata"
              onLoadedMetadata={(e) => setDur(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
              onTimeUpdate={(e) => { const a = e.currentTarget; if (Number.isFinite(a.duration) && a.duration) setProgress(a.currentTime / a.duration); }}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
              onEnded={() => { setPlaying(false); setProgress(0); }} />
          </div>

          <div className="rs-verdict" aria-hidden={!done}>
            <div className="rs-stamp-slot">
              {done && (
                <motion.div className="rs-stamp"
                  initial={reduce ? false : { scale: 2.4, rotate: -16, opacity: 0 }}
                  animate={{ scale: 1, rotate: -4, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 380, damping: 18 }}>
                  {ok ? <CheckCircle2 size={26} aria-hidden="true" /> : <AlertTriangle size={26} aria-hidden="true" />}
                  <span>{ok ? "Genuine" : "AI-generated"}</span>
                </motion.div>
              )}
            </div>
            <div className="rs-conf">
              <span className="rs-conf-label">Confidence</span>
              <strong className="rs-conf-num">{done ? Math.round(pct) : 0}<small>%</small></strong>
              <div className="rs-track"><i style={{ width: `${done ? pct : 0}%` }} /></div>
            </div>
          </div>

          {done && low && (
            <p className="rs-low" role="note">
              <AlertTriangle size={16} aria-hidden="true" /> The system is not very sure about this clip. Treat it as a weak signal.
            </p>
          )}
        </div>

        <p className="rs-info">
          <Info size={16} aria-hidden="true" />
          <span>This is a statistical estimate and not proof. VoxVerdict works for Urdu speech only, and it can be less reliable on voices or generators it has not seen. Use it as one clue among others.</span>
        </p>

        <p className="rs-saved">
          {result.saved
            ? <>Saved to your history (filename, verdict and confidence only). <Link to="/history">Open history</Link></>
            : <>This result was not saved. <Link to="/signin">Sign in</Link> to keep a history.</>}
        </p>

        <div className="rs-actions">
          <Link to="/analyze" className="btn btn-primary" onClick={clearAnalysis}><RotateCcw size={16} aria-hidden="true" /> Analyse another</Link>
          {result.saved && <Link to="/history" className="btn btn-ghost"><History size={16} aria-hidden="true" /> History</Link>}
        </div>
      </div>
    </section>
  );
}
