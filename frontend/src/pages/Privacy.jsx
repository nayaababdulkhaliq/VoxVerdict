import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Lock, Clock, ShieldCheck } from "lucide-react";
import Reveal from "../components/ui/Reveal";
import { contactEmail, privacyUpdated } from "../data/site";
import "./support.css";

const ease = [0.22, 1, 0.36, 1];
const rise = (d) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease } });

const summary = [
  [Lock, "Audio is discarded", "Your clip is analysed and then deleted. It is never stored."],
  [Clock, "Only verdicts are saved", "And only if you are signed in: file name, verdict, confidence and date."],
  [ShieldCheck, "No selling, no ads", "We don’t sell your data or share it with advertisers."],
];

const sections = [
  { id: "overview", title: "Overview", body: (
    <p>VoxVerdict is a university final year project that checks whether a voice recording is genuine or AI-generated. This page explains, in plain language, what happens to your information.</p>
  ) },
  { id: "audio", title: "Your audio", body: (
    <>
      <p>When you upload or record a clip, it is sent to our server so the model can analyse it. It is used only to produce your verdict and is then discarded. We do not keep a copy, and we do not use your audio to train or improve any model.</p>
      <p>Recordings you make in your browser stay on your device until you choose to analyse them. The live microphone demo on the home page runs entirely in your browser and sends nothing to us.</p>
    </>
  ) },
  { id: "account", title: "Account and history", body: (
    <>
      <p>If you create an account, we store your name, your email address and a securely hashed version of your password. We never store the password itself.</p>
      <p>When you analyse audio while signed in, we save a history entry: the file name, the verdict, the confidence score and the date. File names can contain personal details, so consider renaming sensitive files first. You can delete any entry from your History at any time.</p>
      <p>If you analyse audio without signing in, nothing is saved.</p>
    </>
  ) },
  { id: "browser", title: "Cookies and local storage", body: (
    <p>We do not use advertising or tracking cookies. Your browser’s local storage keeps your light or dark preference and, if you are signed in, a sign-in token so you stay logged in. Signing out removes the token.</p>
  ) },
  { id: "sharing", title: "Sharing", body: (
    <p>We do not sell your data and we do not share it with advertisers. The service runs on hosting infrastructure that processes requests on our behalf and may keep standard server logs, such as IP address and request time.</p>
  ) },
  { id: "limits", title: "Using results responsibly", body: (
    <p>VoxVerdict is a research prototype trained on Urdu speech. Its verdicts are guidance and can be wrong, so please do not treat them as proof, and avoid using them on their own to accuse anyone.</p>
  ) },
  { id: "contact", title: "Contact and changes", body: (
    <p>
      Questions or requests, including removing your account, can be sent to the project team
      {contactEmail && <> at <a className="inline-link" href={`mailto:${contactEmail}`}>{contactEmail}</a></>}.
      If this policy changes, the date at the top of this page will be updated.
    </p>
  ) },
];

export default function Privacy() {
  const [active, setActive] = useState(sections[0].id);

  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-30% 0px -60% 0px" }
    );
    sections.forEach((s) => { const el = document.getElementById(s.id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, []);

  return (
    <>
      <section className="container page-head">
        <motion.p className="eyebrow" {...rise(0)}>Privacy</motion.p>
        <motion.h1 className="h-hero" {...rise(0.08)}>Your voice,<em>your business.</em></motion.h1>
        <motion.p className="lead" {...rise(0.16)}>Plain-language answers to what we collect, why, and how long we keep it.</motion.p>
        <motion.p className="note" {...rise(0.24)}>Last updated {privacyUpdated}</motion.p>
      </section>

      <section className="container" style={{ paddingBottom: "1.5rem" }}>
        <div className="sum">
          {summary.map(([Icon, t, d], i) => (
            <Reveal key={t} delay={i * 0.1}>
              <div className="sum-card glass"><Icon size={26} strokeWidth={1.4} /><h3>{t}</h3><p>{d}</p></div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="container legal">
        <nav className="toc" aria-label="On this page">
          {sections.map((s) => (
            <a key={s.id} href={`#${s.id}`} className={active === s.id ? "on" : ""}>{s.title}</a>
          ))}
        </nav>
        <div className="legal-body">
          {sections.map((s) => (
            <section key={s.id} id={s.id}><h2>{s.title}</h2>{s.body}</section>
          ))}
        </div>
      </section>
    </>
  );
}