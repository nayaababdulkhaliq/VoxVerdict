import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Upload, Mic, Lock, Layers, Languages, Check, X, CloudUpload, AudioLines, ShieldCheck } from "lucide-react";
import Waveform from "../components/ui/Waveform";
import Reveal from "../components/ui/Reveal";
import "./landing.css";

const ease = [0.22, 1, 0.36, 1];
const rise = (d) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease } });

const trust = [[Lock, "Audio is never stored"], [Layers, "Spectrum + phase analysis"], [Languages, "Built for Urdu"]];
const steps = [
  [CloudUpload, "Upload or record", "Add a file, or record straight from your browser."],
  [AudioLines, "We analyse the signal", "The model studies both the spectrum and the phase of the voice."],
  [ShieldCheck, "Get a clear verdict", "Genuine or AI-generated, with a confidence score."],
];

export default function Landing() {
  return (
    <>
      <section className="container hero">
        <div>
          <motion.p className="pill" {...rise(0)}><span className="dot" /> Urdu deepfake voice detection</motion.p>
          <motion.h1 className="h-hero" {...rise(0.08)}>Real or Fake,<em>Let the Spectrum Decide.</em></motion.h1>
          <motion.p className="lead" {...rise(0.16)}>
            Upload or record a voice clip. VoxVerdict analyses its spectrum and phase to tell you whether the voice is genuine or AI-generated.
          </motion.p>
          <motion.div className="hero-cta" {...rise(0.24)}>
            <Link to="/analyze" className="btn btn-primary btn-lg">Analyse Audio <ArrowRight size={18} className="arrow" /></Link>
            <a href="#how" className="btn btn-ghost btn-lg">How it works</a>
          </motion.div>
          <motion.ul className="trust" {...rise(0.32)}>
            {trust.map(([Icon, t]) => <li key={t}><Icon size={16} />{t}</li>)}
          </motion.ul>
        </div>

        <motion.div className="hero-visual" initial={{ opacity: 0, y: 30, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.8, delay: 0.2, ease }}>
          <div className="hero-card glass">
            <Waveform count={44} height={84} />
            <p className="drop-title">Add a voice clip</p>
            <p className="drop-sub">Upload a file or record from your microphone.</p>
            <div className="drop-actions">
              <Link to="/analyze" className="btn btn-primary"><Upload size={17} /> Upload file</Link>
              <Link to="/analyze?mode=record" className="btn btn-ghost"><Mic size={17} /> Record</Link>
            </div>
            <ul className="drop-meta"><li>WAV · MP3 · FLAC · M4A</li><li>Up to 25 MB</li><li>Urdu speech</li></ul>
          </div>
          <span className="vchip ok"><Check size={15} /> Genuine</span>
          <span className="vchip bad"><X size={15} /> AI-generated</span>
        </motion.div>
      </section>

      <section id="how" className="container section">
        <Reveal className="sec-head">
          <p className="eyebrow">How it works</p>
          <h2 className="h-2">A simple process. <em>Powerful results.</em></h2>
        </Reveal>
        <ol className="steps">
          {steps.map(([Icon, t, d], i) => (
            <Reveal as="li" key={t} delay={i * 0.12}>
              <div className="step glass">
                <span className="step-n">0{i + 1}</span>
                <span className="step-ic"><Icon size={24} strokeWidth={1.5} /></span>
                <h3>{t}</h3><p>{d}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </section>

      <section className="container section" style={{ paddingTop: 0 }}>
        <Reveal className="sec-head">
          <p className="eyebrow">Why VoxVerdict</p>
          <h2 className="h-2">Built to be <em>trusted.</em></h2>
        </Reveal>
        <div className="bento">
          <Reveal className="wide">
            <div className="bento-card glass">
              <div>
                <h3>Two views of every voice</h3>
                <p>Many detectors only look at the spectrum. VoxVerdict also reads the phase of the signal, where synthetic voices can leave traces.</p>
              </div>
              <div className="dual">
                <div><small>Spectrum</small><Waveform count={40} height={36} /></div>
                <div><small>Phase</small><Waveform count={40} height={36} seed={3} className="alt" /></div>
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="bento-card glass">
              <div><h3>Built for Urdu</h3><p>Trained and tested on Urdu speech. Other languages may be less reliable.</p></div>
              <Languages size={28} strokeWidth={1.4} color="var(--brand-text)" />
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="bento-card glass">
              <div><h3>Private by design</h3><p>Your audio is analysed and discarded. Only the verdict is saved, and only if you are signed in.</p></div>
              <Lock size={28} strokeWidth={1.4} color="var(--brand-text)" />
            </div>
          </Reveal>
          <Reveal className="wide" delay={0.2}>
            <div className="bento-card glass">
              <div>
                <h3>Honest confidence</h3>
                <p>Every verdict comes with a confidence score, so you know how much weight to give it.</p>
              </div>
              <div>
                <div className="meter-row"><span>Confidence</span><span>Sample</span></div>
                <div className="meter">
                  <motion.span initial={{ width: 0 }} whileInView={{ width: "82%" }}
                    viewport={{ once: true }} transition={{ duration: 1.2, ease }} />
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="container cta-wrap">
        <Reveal>
          <div className="cta glass">
            <Waveform count={64} height={90} className="cta-wave" />
            <h2 className="h-2">Heard something that <em>doesn’t sound right?</em></h2>
            <p className="lead">Check a voice clip in a few clicks. No account needed.</p>
            <Link to="/analyze" className="btn btn-primary btn-lg">Analyse Audio <ArrowRight size={18} className="arrow" /></Link>
            <p className="fine">A research prototype. Treat results as guidance, not proof.</p>
          </div>
        </Reveal>
      </section>
    </>
  );
}