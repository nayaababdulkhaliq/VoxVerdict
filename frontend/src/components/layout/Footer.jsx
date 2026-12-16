import { Link } from "react-router-dom";
import Waveform from "../ui/Waveform";

const cols = [
  ["Product", [["Analyse audio", "/analyze"], ["History", "/history"]]],
  ["Learn", [["About", "/about"], ["Technology", "/technology"], ["FAQ", "/faq"], ["Privacy", "/privacy"]]],
  ["Account", [["Sign in", "/signin"], ["Sign up", "/signup"]]],
];

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container foot-grid">
        <div className="foot-brand">
          <Link to="/" className="logo"><Waveform count={9} height={26} /><span>VoxVerdict</span></Link>
          <p>Deepfake voice detection, built for Urdu speech.</p>
        </div>
        {cols.map(([title, items]) => (
          <div key={title} className="foot-col">
            <h4>{title}</h4>
            {items.map(([label, to]) => <Link key={to} to={to}>{label}</Link>)}
          </div>
        ))}
      </div>
      <div className="container foot-base">
        <span>© {new Date().getFullYear()} VoxVerdict · Final Year Project</span>
        <span>Results are decision support, not legal proof. <Link to="/privacy" className="foot-link">Privacy</Link></span>
      </div>
    </footer>
  );
}