import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Mail, Lock, User, Eye, EyeOff, ArrowRight, Check, Loader2 } from "lucide-react";
import Waveform from "../components/ui/Waveform";
import { useAuth } from "../context/AuthContext";
import "./auth.css";

const ease = [0.22, 1, 0.36, 1];
const rise = (d) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease } });
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const copy = {
  in: { eyebrow: "Welcome back", title: "Good to hear", accent: "from you again.",
    lead: "Sign in to see your saved verdicts and keep checking voices.", cta: "Sign In",
    alt: ["New to VoxVerdict?", "Create an account", "/signup"] },
  up: { eyebrow: "Create account", title: "Keep a record of", accent: "every verdict.",
    lead: "A free account saves your history, so you can come back to any result.", cta: "Create Account",
    alt: ["Already have an account?", "Sign in", "/signin"] },
};
const perks = ["Your verdict history, saved", "Delete any entry, any time", "Your audio is never stored"];

function validate(mode, v) {
  const e = {};
  if (mode === "up" && v.name.trim().length < 2) e.name = "Enter your name.";
  if (!EMAIL_RE.test(v.email.trim())) e.email = "Enter a valid email address.";
  if (mode === "up") { if (v.password.length < 8) e.password = "Use at least 8 characters."; }
  else if (!v.password) e.password = "Enter your password.";
  return e;
}

function strength(pw) {
  if (!pw) return { n: 0, t: "" };
  if (pw.length < 8) return { n: 1, t: "Too short" };
  let n = 1;
  if (pw.length >= 12) n++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) n++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) n++;
  return { n, t: ["", "Weak", "Okay", "Good", "Strong"][n] };
}

function Field({ id, label, icon: Icon, error, right, ...input }) {
  return (
    <div className={`fld ${error ? "bad" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className="fld-box">
        <Icon size={18} />
        <input id={id} name={id} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} {...input} />
        {right}
      </div>
      {error && <p id={`${id}-err`} className="fld-err" role="alert">{error}</p>}
    </div>
  );
}

export default function Auth({ mode }) {
  const up = mode === "up";
  const c = copy[mode];
  const { signIn, signUp } = useAuth();
  const [v, setV] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const pw = useMemo(() => strength(v.password), [v.password]);

  const set = (k) => (e) => {
    setV({ ...v, [k]: e.target.value });
    if (errors[k]) setErrors({ ...errors, [k]: undefined });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const errs = validate(mode, v);
    setErrors(errs);
    setFormError("");
    if (Object.keys(errs).length) return;

    setBusy(true);
    try {
      const payload = { email: v.email.trim(), password: v.password, ...(up && { name: v.name.trim() }) };
      await (up ? signUp(payload) : signIn(payload));
      // GuestOnly redirects automatically once the user is set
    } catch (err) {
      const fields = err.fields || {};
      setErrors(fields);
      setFormError(Object.keys(fields).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="container auth">
      <div className="auth-aside">
        <motion.p className="eyebrow" {...rise(0)}>{c.eyebrow}</motion.p>
        <motion.h1 className="h-hero auth-h" {...rise(0.08)}>{c.title}<em>{c.accent}</em></motion.h1>
        <motion.p className="lead" {...rise(0.16)}>{c.lead}</motion.p>
        <ul className="perks">
          {perks.map((p, i) => (
            <motion.li key={p} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.3 + i * 0.1, ease }}><Check size={14} />{p}</motion.li>
          ))}
        </ul>
        <Waveform className={busy ? "wave-busy" : ""} count={36} height={56} />
      </div>

      <motion.form className="auth-card glass" onSubmit={submit} noValidate
        initial={{ opacity: 0, y: 30, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.8, delay: 0.15, ease }}>
        <h2>{up ? "Create account" : "Sign in"}</h2>
        {formError && <p className="form-err" role="alert">{formError}</p>}

        {up && <Field id="name" label="Name" icon={User} type="text" autoComplete="name" placeholder="Your full name"
          value={v.name} onChange={set("name")} error={errors.name} />}
        <Field id="email" label="Email" icon={Mail} type="email" inputMode="email" autoComplete="email" placeholder="you@example.com"
          value={v.email} onChange={set("email")} error={errors.email} />
        <Field id="password" label="Password" icon={Lock} type={show ? "text" : "password"}
          autoComplete={up ? "new-password" : "current-password"} placeholder={up ? "At least 8 characters" : "Your password"}
          value={v.password} onChange={set("password")} error={errors.password}
          right={<button type="button" className="eye" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}</button>} />

        {up && v.password && (
          <div className="meter4" aria-live="polite">
            <div className="segs">{[1, 2, 3, 4].map((n) => <span key={n} className={n <= pw.n ? `l${pw.n}` : ""} />)}</div>
            <small>{pw.t}</small>
          </div>
        )}

        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? <><Loader2 className="spin" size={18} /> Please wait</> : <>{c.cta} <ArrowRight size={18} className="arrow" /></>}
        </button>
        <p className="alt">{c.alt[0]} <Link to={c.alt[2]}>{c.alt[1]}</Link></p>

        <div className="or"><span>or</span></div>
        <Link to="/analyze" className="btn btn-ghost btn-block">Continue as guest</Link>
        {up && <p className="legal-note">By creating an account you agree to how we handle data in our <Link to="/privacy">Privacy policy</Link>.</p>}
      </motion.form>
    </section>
  );
}