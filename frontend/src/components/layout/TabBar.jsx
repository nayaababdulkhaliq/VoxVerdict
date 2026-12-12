import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Home, BookOpen, AudioLines, Clock, User, Info, Cpu, HelpCircle, ChevronRight } from "lucide-react";

const learn = [["About", "/about", Info], ["Technology", "/technology", Cpu], ["FAQ", "/faq", HelpCircle]];

const cell = (active, Icon, label) => (
  <>
    {active && <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
    <Icon size={21} strokeWidth={1.7} />
    <span>{label}</span>
  </>
);

export default function TabBar() {
  const [sheet, setSheet] = useState(false);
  const { pathname } = useLocation();
  const close = () => setSheet(false);

  const home = pathname === "/";
  const learnOn = learn.some(([, to]) => pathname.startsWith(to));
  const analyse = pathname.startsWith("/analyze") || pathname.startsWith("/result");
  const hist = pathname.startsWith("/history");
  const acct = pathname.startsWith("/sign");

  return (
    <>
      <AnimatePresence>
        {sheet && (
          <motion.div key="back" className="sheet-back" onClick={close}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
        )}
        {sheet && (
          <motion.div key="sheet" className="sheet" role="dialog" aria-label="Learn more"
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}>
            <div className="sheet-grab" />
            {learn.map(([label, to, Icon]) => (
              <Link key={to} to={to} onClick={close}>
                <Icon size={20} />{label}<ChevronRight size={18} className="chev" />
              </Link>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <nav className="tabbar" aria-label="Primary">
        <Link to="/" className={`tab ${home ? "active" : ""}`} onClick={close}>{cell(home, Home, "Home")}</Link>
        <button className={`tab ${learnOn || sheet ? "active" : ""}`} onClick={() => setSheet(!sheet)} aria-expanded={sheet}>
          {cell(learnOn, BookOpen, "Learn")}
        </button>
        <Link to="/analyze" className={`tab ${analyse ? "active" : ""}`} onClick={close}>
          <span className="fab"><AudioLines size={24} strokeWidth={1.8} /></span>
          <span>Analyse</span>
        </Link>
        <Link to="/history" className={`tab ${hist ? "active" : ""}`} onClick={close}>{cell(hist, Clock, "History")}</Link>
        <Link to="/signin" className={`tab ${acct ? "active" : ""}`} onClick={close}>{cell(acct, User, "Account")}</Link>
      </nav>
    </>
  );
}