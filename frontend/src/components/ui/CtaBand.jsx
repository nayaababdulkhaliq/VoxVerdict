import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Waveform from "./Waveform";
import Reveal from "./Reveal";

export default function CtaBand({ title, accent, text = "Check a voice clip in a few clicks. No account needed.", button = "Analyse Audio" }) {
  return (
    <section className="container cta-wrap">
      <Reveal>
        <div className="cta glass">
          <Waveform count={64} height={90} className="cta-wave" />
          <h2 className="h-2">{title} <em>{accent}</em></h2>
          <p className="lead">{text}</p>
          <Link to="/analyze" className="btn btn-primary btn-lg">{button} <ArrowRight size={18} className="arrow" /></Link>
          <p className="fine">A research prototype. Treat results as guidance, not proof.</p>
        </div>
      </Reveal>
    </section>
  );
}