import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Sun, Moon, Clock, LogOut } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { initials } from "../../lib/initials";
import Waveform from "../ui/Waveform";

const links = [["Home", "/"], ["About", "/about"], ["Technology", "/technology"], ["FAQ", "/faq"], ["History", "/history"]];

function UserMenu({ user, onSignOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div className="um" ref={ref}>
      <button className="avatar-btn" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu">
        {initials(user.name)}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu glass" role="menu" initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.97 }} transition={{ duration: 0.18 }}>
            <div className="menu-head"><b>{user.name}</b><small>{user.email}</small></div>
            <Link to="/history" role="menuitem" onClick={() => setOpen(false)}><Clock size={17} /> History</Link>
            <button role="menuitem" onClick={() => { setOpen(false); onSignOut(); }}><LogOut size={17} /> Sign out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Navbar() {
  const { theme, toggle } = useTheme();
  const { user, ready, signOut } = useAuth();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`nav ${scrolled ? "is-scrolled" : ""}`}>
      <a href="#main" className="skip">Skip to content</a>
      <div className="container nav-in">
        <Link to="/" className="logo" aria-label="VoxVerdict home">
          <Waveform count={9} height={26} />
          <span>VoxVerdict</span>
        </Link>

        <nav className="nav-links" aria-label="Main">
          {links.map(([label, to]) => (
            <NavLink key={to} to={to} end={to === "/"} className="nav-link">
              {({ isActive }) => (
                <>
                  {label}
                  {isActive && <motion.span layoutId="nav-ind" className="nav-ind" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="nav-actions">
          <button className="icon-btn" onClick={toggle}
            aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={theme} style={{ display: "grid" }}
                initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }}
                exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.18 }}>
                {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
              </motion.span>
            </AnimatePresence>
          </button>
          {ready && (user ? (
            <UserMenu user={user} onSignOut={signOut} />
          ) : (
            <>
              <Link to="/signin" className="btn btn-ghost nav-cta">Sign In</Link>
              <Link to="/signup" className="btn btn-primary nav-cta">Sign Up</Link>
            </>
          ))}
        </div>
      </div>
    </header>
  );
}