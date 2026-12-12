import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { ChevronDown, Check, X, Fingerprint, RefreshCw, Cpu, Info } from "lucide-react";
import Reveal from "../components/ui/Reveal";
import Waveform from "../components/ui/Waveform";
import CtaBand from "../components/ui/CtaBand";
import { metrics } from "../data/metrics";
import "./pages.css";

const ease = [0.22, 1, 0.36, 1];
const rise = (d) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease } });

const stages = [
  { id: "listen", title: "Listen", tag: "Pre-processing",
    text: "The clip is converted to 16 kHz mono, trimmed of silence, level-normalised and cropped to a 4-second window. Clips shorter than one second are rejected.",
    chips: ["16 kHz · mono", "Silence trimmed", "4 s window"] },
    { id: "views", title: "Two views", tag: "Speech model + phase",
    text: "One branch listens with WavLM, a pretrained speech model that has learned from huge amounts of real speech. A second, convolutional branch studies the phase of the signal. Synthetic voices can fool one view and still give themselves away in the other.",
    chips: ["WavLM speech branch", "Phase branch"] },
  { id: "fuse", title: "Cross-attention", tag: "Fusion",
    text: "The two branches look at each other through bidirectional cross-attention. A learned gate then decides, moment by moment, how much to trust each view.",
    chips: ["Bidirectional", "Gated fusion"] },
  { id: "time", title: "Over time", tag: "Temporal modelling",
    text: "A small transformer follows how the voice evolves across the clip, and attentive statistics pooling summarises it into one compact fingerprint.",
    chips: ["Transformer", "Attentive pooling"] },
  { id: "verdict", title: "Verdict", tag: "Decision",
    text: "A classifier decides genuine or AI-generated. Its score is calibrated and compared with a threshold tuned on held-out data, so the confidence you see is meaningful. A second head, used during training, teaches the network to tell generator types apart.",
    chips: ["Calibrated confidence", "Attack-aware training"] },
];

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

function Spec({ kind }) {
  const cols = 30, rows = 16;
  const rects = useMemo(() => {
    const out = [];
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const v = kind === "mag"
          ? (r % 4 === 0 ? 0.95 : 0.3) * Math.exp(-r / 11) * (0.6 + 0.4 * Math.sin(c * 0.5 + r * 0.3) ** 2) + 0.08 * hash(c, r)
          : 0.12 + 0.88 * hash(c, Math.floor(r / 2)) * (0.5 + 0.5 * Math.sin(c * 0.9));
        if (v > 0.08) out.push(<rect key={`${c}-${r}`} x={c * 4} y={(rows - 1 - r) * 5} width="3.4" height="4.4" rx=".8" fill="currentColor" opacity={Math.min(1, v).toFixed(2)} />);
      }
    }
    return out;
  }, [kind]);
  return (
    <svg viewBox={`0 0 ${cols * 4} ${rows * 5}`} className={`spec ${kind}`} role="img"
      aria-label={kind === "mag" ? "Illustration of a magnitude spectrogram" : "Illustration of phase features"}>
      <g>{rects}</g>
    </svg>
  );
}

function Fuse() {
  const xs = Array.from({ length: 6 }, (_, i) => 20 + i * 36);
  return (
    <svg viewBox="0 0 220 120" className="vis-svg" role="img" aria-label="Magnitude and phase tokens attending to each other">
      {xs.flatMap((a, i) => xs.map((b, j) => Math.abs(i - j) <= 2 && (
        <line key={`${i}-${j}`} x1={a} y1="28" x2={b} y2="92" className="lnk" style={{ animationDelay: `${(i + j) * 0.12}s` }} />
      )))}
      {xs.map((x) => <circle key={`t${x}`} cx={x} cy="28" r="6" className="tk m" />)}
      {xs.map((x) => <circle key={`b${x}`} cx={x} cy="92" r="6" className="tk p" />)}
    </svg>
  );
}

function Verdict() {
  const [fake, setFake] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setFake((f) => !f), 3200);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="vis-verdict">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={fake ? "f" : "r"} className={`vchip-lg ${fake ? "bad" : "ok"}`}
          initial={{ opacity: 0, scale: 0.9, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.3 }}>
          {fake ? <X size={22} /> : <Check size={22} />} {fake ? "AI-generated" : "Genuine"}
        </motion.div>
      </AnimatePresence>
      <div className="meter"><motion.span animate={{ width: fake ? "88%" : "93%" }} transition={{ duration: 0.8, ease }} /></div>
      <small>Sample output</small>
    </div>
  );
}

function StageVisual({ id }) {
  return (
    <motion.div className="vis" key={id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
      {id === "listen" && (
        <div className="vis-listen"><Waveform count={44} height={96} /><div className="crop"><span>4 s window</span></div></div>
      )}
      {id === "views" && (
        <div className="pair">
          <figure><Spec kind="mag" /><figcaption>Speech</figcaption></figure>
          <figure><Spec kind="pha" /><figcaption>Phase</figcaption></figure>
        </div>
      )}
      {id === "fuse" && <Fuse />}
      {id === "time" && (
        <>
          <div className="vis-time">{Array.from({ length: 14 }, (_, i) => <span key={i} style={{ animationDelay: `${i * 0.18}s` }} />)}</div>
          <small>Many moments, one fingerprint</small>
        </>
      )}
      {id === "verdict" && <Verdict />}
    </motion.div>
  );
}

const detects = [[Fingerprint, "Voice cloning"], [RefreshCw, "Voice conversion"], [Cpu, "Text-to-speech"]];

const datasets = [
  ["IndicSynth (Urdu)", "Synthetic", "bad", "Urdu speech generated by text-to-speech and voice-conversion systems."],
  ["Kathbath (Urdu)", "Genuine", "ok", "Real, recorded Urdu speech from the IndicSUPERB benchmark."],
  ["CSALT Urdu Deepfake", "Both", "mix", "Bona fide speech alongside Tacotron and VITS fakes in one corpus."],
];

const limits = [
  ["Urdu first", "The model is trained and tested on Urdu. Other languages have not been validated."],
  ["Short clips", "Analysis uses a 4-second window, and clips under one second are rejected."],
  ["Unseen generators", "A voice made by a system the model has never met can slip through."],
  ["Noise and compression", "Heavy background noise or aggressive compression can reduce reliability."],
];

const cols = [["eer", "EER"], ["auc", "AUC"], ["f1", "F1"], ["acc", "Accuracy"]];

function Metrics() {
  const has = metrics.datasets.some((d) => cols.some(([k]) => d[k]));
  return (
    <>
      <div className="metrics">
        {metrics.datasets.map((d, i) => (
          <Reveal key={d.name} delay={i * 0.1}>
            <div className="mcard glass">
              <h3>{d.name}</h3><p>{d.note}</p>
              <div className="tiles">
                {cols.map(([k, l]) => <div key={k} className="tile"><b>{d[k] ?? "—"}</b><span>{l}</span></div>)}
              </div>
            </div>
          </Reveal>
        ))}
      </div>
      <p className="morph-note">
        {has
          ? `Mean ± standard deviation over ${metrics.seeds} random seeds, on held-out speakers. EER: lower is better. AUC, F1 and accuracy: higher is better. Decision threshold set on validation data.`
          : "Evaluation results will appear here."}
      </p>
    </>
  );
}

export default function Technology() {
  const [open, setOpen] = useState(0);
  const [auto, setAuto] = useState(true);
  const ref = useRef(null);
  const inView = useInView(ref, { margin: "-20% 0px" });
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!auto || !inView || reduce) return;
    const id = setInterval(() => setOpen((o) => (o + 1) % stages.length), 5500);
    return () => clearInterval(id);
  }, [auto, inView, reduce]);

  const pick = (i) => { setAuto(false); setOpen(i); };

  return (
    <>
      <section className="container page-head">
        <motion.p className="eyebrow" {...rise(0)}>Technology</motion.p>
        <motion.h1 className="h-hero" {...rise(0.08)}>Two ways of listening.<em>One verdict.</em></motion.h1>
        <motion.p className="lead" {...rise(0.16)}>
          VoxVerdict never trusts a single signal. It studies a voice through a pretrained speech model and through the phase of the signal, then combines the two with attention into one calibrated verdict.
        </motion.p>
        <motion.ul className="detects" {...rise(0.24)}>
          {detects.map(([Icon, t]) => <li key={t}><Icon size={16} />{t}</li>)}
        </motion.ul>
      </section>

      <section className="container section" style={{ paddingTop: 0 }} ref={ref}>
        <div className="pipe">
          <ol className="pipe-list">
            {stages.map((s, i) => (
              <li key={s.id} className={i === open ? "on" : ""}>
                <button onClick={() => pick(i)} aria-expanded={i === open}>
                  <span className="pn">{i + 1}</span>
                  <span className="pt"><b>{s.title}</b><small>{s.tag}</small></span>
                  <ChevronDown className="pc" size={18} />
                </button>
                <AnimatePresence initial={false}>
                  {i === open && (
                    <motion.div className="pbody" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease }}>
                      <div className="pbody-in">
                        <p>{s.text}</p>
                        <ul className="chips">{s.chips.map((c) => <li key={c}>{c}</li>)}</ul>
                        <div className="pvis-m"><StageVisual id={s.id} /></div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            ))}
          </ol>
          <div className="pvis glass"><StageVisual id={stages[open].id} /></div>
        </div>
      </section>

      <section className="container section" style={{ paddingTop: 0 }}>
        <Reveal className="sec-head">
          <p className="eyebrow">Training data</p>
          <h2 className="h-2">Trained on <em>Urdu speech.</em></h2>
          <p className="lead" style={{ marginTop: "1rem" }}>Two independent datasets, each split by speaker, so the model is always tested on voices it has never heard.</p>
        </Reveal>
        <div className="data-grid">
          {datasets.map(([name, tag, kind, text], i) => (
            <Reveal key={name} delay={i * 0.1}>
              <div className="data-card glass">
                <span className={`tag ${kind}`}>{tag}</span>
                <h3>{name}</h3><p>{text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="container section" style={{ paddingTop: 0 }}>
        <Reveal className="sec-head">
          <p className="eyebrow">Performance</p>
          <h2 className="h-2">Measured, <em>not assumed.</em></h2>
        </Reveal>
        <Metrics />
      </section>

      <section className="container section" style={{ paddingTop: 0 }}>
        <Reveal className="sec-head">
          <p className="eyebrow">Limitations</p>
          <h2 className="h-2">What it <em>can’t do yet.</em></h2>
        </Reveal>
        <div className="limits">
          {limits.map(([t, d], i) => (
            <Reveal key={t} delay={(i % 2) * 0.1}>
              <div className="limit glass"><Info size={20} /><div><h3>{t}</h3><p>{d}</p></div></div>
            </Reveal>
          ))}
        </div>
      </section>

      <CtaBand title="Ready to test" accent="a voice?" />
    </>
  );
}