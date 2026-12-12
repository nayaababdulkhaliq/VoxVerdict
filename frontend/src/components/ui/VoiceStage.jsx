import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Mic, Square, Upload, ArrowRight } from "lucide-react";
import LiveWave from "./LiveWave";

const prompts = [
  "Try saying “Assalam o Alaikum”",
  "Say your name out loud",
  "Hum a note and watch it move",
  "Read any line in Urdu",
];

export default function VoiceStage() {
  const analyser = useRef(null);
  const res = useRef({});
  const [state, setState] = useState("idle");
  const [p, setP] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setP((i) => (i + 1) % prompts.length), 3600);
    return () => clearInterval(id);
  }, []);

  useEffect(() => () => {
    res.current.stream?.getTracks().forEach((t) => t.stop());
    res.current.ctx?.close();
  }, []);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return setState("denied");
    setState("asking");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser();
      an.fftSize = 256; an.smoothingTimeConstant = 0.75;
      ctx.createMediaStreamSource(stream).connect(an);
      res.current = { stream, ctx };
      analyser.current = an;
      setState("live");
    } catch {
      setState("denied");
    }
  };

  const stop = () => {
    res.current.stream?.getTracks().forEach((t) => t.stop());
    res.current.ctx?.close();
    res.current = {};
    analyser.current = null;
    setState("idle");
  };

  const hint =
    state === "live" ? "Listening… nothing is recorded or uploaded here."
    : state === "asking" ? "Waiting for microphone permission…"
    : state === "denied" ? "Microphone is blocked. You can still upload a file."
    : prompts[p];

  return (
    <div className="stage glass">
      <LiveWave analyserRef={analyser} height={120} />
      <div className="stage-hint" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={hint} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>{hint}</motion.p>
        </AnimatePresence>
      </div>
      <button className={`mic ${state === "live" ? "live" : ""}`} onClick={state === "live" ? stop : start}
        aria-label={state === "live" ? "Stop microphone demo" : "Try the live microphone demo"}>
        {state === "live" ? <Square size={20} /> : <Mic size={24} />}
      </button>
      <p className="mic-label">{state === "live" ? "Tap to stop" : "Try it with your voice"}</p>
      <div className="stage-links">
        <Link to="/analyze" className="btn btn-ghost"><Upload size={17} /> Upload a file</Link>
        <Link to="/analyze?mode=record" className="btn btn-primary">Record &amp; analyse <ArrowRight size={17} className="arrow" /></Link>
      </div>
      <ul className="drop-meta"><li>WAV · MP3 · FLAC · M4A</li><li>Up to 25 MB</li><li>Urdu speech</li></ul>
    </div>
  );
}