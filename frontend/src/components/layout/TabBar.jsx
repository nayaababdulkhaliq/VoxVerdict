import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Home, BookOpen, AudioLines, Clock, User, Info, Cpu, HelpCircle, Shield, ChevronRight, LogOut } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { initials } from "../../lib/initials";

const learn = [["About", "/about", Info], ["Technology", "/technology", Cpu], ["FAQ", "/faq", HelpCircle], ["Privacy", "/privacy", Shield]];

const cell = (active, Icon, label) => (
  <>
    {active && <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
    <Icon size={21} strokeWidth={1.7} />
    <span>{label}</span>
  </>
);

export default function TabBar() {
  const [sheet, setSheet] = useState(null);   // null | "learn" | "account"
  const { pathname } = useLocation();
  const { user, signOut } = useAuth();
  const close = () => setSheet(null);
  const toggle = (s) => setSheet(sheet === s ? null : s);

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
          <motion.div key="sheet" className="sheet" role="dialog" aria-label={sheet === "learn" ? "Learn more" : "Account"}
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}>
            <div className="sheet-grab" />
            {sheet === "learn" && learn.map(([label, to, Icon]) => (
              <Link key={to} to={to} onClick={close}>
                <Icon size={20} />{label}<ChevronRight size={18} className="chev" />
              </Link>
            ))}
            {sheet === "account" && user && (
              <>
                <div className="sheet-user">
                  <span className="avatar-btn sm">{initials(user.name)}</span>
                  <div><b>{user.name}</b><small>{user.email}</small></div>
                </div>
                <Link to="/history" onClick={close}><Clock size={20} />History<ChevronRight size={18} className="chev" /></Link>
                <button className="row" onClick={() => { close(); signOut(); }}><LogOut size={20} />Sign out</button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <nav className="tabbar" aria-label="Primary">
        <Link to="/" className={`tab ${home ? "active" : ""}`} onClick={close}>{cell(home, Home, "Home")}</Link>
        <button className={`tab ${learnOn || sheet === "learn" ? "active" : ""}`} onClick={() => toggle("learn")} aria-expanded={sheet === "learn"}>
          {cell(learnOn, BookOpen, "Learn")}
        </button>
        <Link to="/analyze" className={`tab ${analyse ? "active" : ""}`} onClick={close}>
          <span className="fab"><AudioLines size={24} strokeWidth={1.8} /></span>
          <span>Analyse</span>
        </Link>
        <Link to="/history" className={`tab ${hist ? "active" : ""}`} onClick={close}>{cell(hist, Clock, "History")}</Link>
        {user ? (
          <button className={`tab ${sheet === "account" ? "active" : ""}`} onClick={() => toggle("account")} aria-expanded={sheet === "account"}>
            {cell(false, User, "Account")}
          </button>
        ) : (
          <Link to="/signin" className={`tab ${acct ? "active" : ""}`} onClick={close}>{cell(acct, User, "Account")}</Link>
        )}
      </nav>
    </>
  );
}