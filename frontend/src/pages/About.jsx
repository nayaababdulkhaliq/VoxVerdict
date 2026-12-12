import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Mic, ArrowRight } from "lucide-react";
import Reveal from "../components/ui/Reveal";
import Waveform from "../components/ui/Waveform";
import CtaBand from "../components/ui/CtaBand";
import { team, supervisor, institution } from "../data/team";
import "./pages.css";

const ease = [0.22, 1, 0.36, 1];
const rise = (d) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease } });
const initials = (n) => n.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

const statements = [
  <>A short recording is now <em>enough to clone a voice.</em></>,
  <>Fake voices are used in scams, impersonation and <em>misinformation.</em></>,
  <>Hearing is no longer believing, so we need tools that <em>look past the sound.</em></>,
];

const principles = [
  ["Transparent", "We explain how the model works and where it falls short."],
  ["Private", "Audio is analysed and discarded. It is never stored."],
  ["Honest", "Every verdict carries a confidence score, and every limit is listed."],
];

export default function About() {
  return (
    <>
      <section className="container about-hero">
        <div>
          <motion.p className="eyebrow" {...rise(0)}>About us</motion.p>
          <motion.h1 className="h-hero" {...rise(0.08)} style={{ margin: "1.2rem 0 1rem" }}>
            Smarter Detection.<em>A more trustworthy world.</em>
          </motion.h1>
          <motion.p className="lead" {...rise(0.16)}>
            VoxVerdict is a deepfake voice detector that helps you check whether the voice you are hearing is real. It listens to both the spectrum and the phase of speech, and it is trained on Urdu.
          </motion.p>
          <motion.p className="note" {...rise(0.24)}>{institution}</motion.p>
        </div>
        <motion.div className="about-vis" aria-hidden="true" initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, delay: 0.2, ease }}>
          <span className="ring" /><span className="ring" /><span className="ring" />
          <div className="core"><Mic size={44} strokeWidth={1.3} /></div>
          <Waveform className="about-wave" count={30} height={60} />
        </motion.div>
      </section>

      <section className="container section statements">
        {statements.map((s, i) => (
          <motion.p key={i} className="statement" initial={{ opacity: 0.18 }} whileInView={{ opacity: 1 }}
            viewport={{ amount: 0.8, margin: "-8% 0px" }} transition={{ duration: 0.6 }}>{s}</motion.p>
        ))}
      </section>

      <section className="container section" style={{ paddingTop: 0 }}>
        <Reveal className="sec-head">
          <p className="eyebrow">Our principles</p>
          <h2 className="h-2">How we <em>build it.</em></h2>
        </Reveal>
        <div className="principles">
          {principles.map(([t, d], i) => (
            <Reveal key={t} delay={i * 0.1}>
              <div className="princ glass"><span className="num">0{i + 1}</span><h3>{t}</h3><p>{d}</p></div>
            </Reveal>
          ))}
        </div>
        <Reveal><Link to="/technology" className="textlink">See how the model works <ArrowRight size={16} /></Link></Reveal>
      </section>

      <section className="container section" style={{ paddingTop: 0 }}>
        <Reveal className="sec-head">
          <p className="eyebrow">The team</p>
          <h2 className="h-2">The people <em>behind it.</em></h2>
        </Reveal>
        <div className="team">
          {[...team, supervisor].map((m, i) => (
            <Reveal key={m.name + i} delay={i * 0.08}>
              <div className="member glass">
                <div className="avatar">{initials(m.name)}</div>
                <h3>{m.name}</h3><p>{m.role}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <CtaBand title="See it for" accent="yourself." />
    </>
  );
}