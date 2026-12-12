import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Sun, Moon, Menu, X } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import Waveform from "../ui/Waveform";

const links = [["Home", "/"], ["About", "/about"], ["Technology", "/technology"], ["FAQ", "/faq"], ["History", "/history"]];

export default function Navbar() {
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const close = () => setOpen(false);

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
        <Link to="/" className="logo" aria-label="VoxVerdict home" onClick={close}>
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
          <Link to="/signin" className="btn btn-ghost nav-cta">Sign In</Link>
          <Link to="/signup" className="btn btn-primary nav-cta">Sign Up</Link>
          <button className="icon-btn burger" onClick={() => setOpen(!open)}
            aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}>
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div className="drawer" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
            {links.map(([label, to]) => (
              <Link key={to} to={to} className="d-link" onClick={close}>{label}</Link>
            ))}
            <div className="drawer-auth">
              <Link to="/signin" className="btn btn-ghost" onClick={close}>Sign In</Link>
              <Link to="/signup" className="btn btn-primary" onClick={close}>Sign Up</Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}