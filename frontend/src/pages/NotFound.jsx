import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";

const ease = [0.22, 1, 0.36, 1];
const drop = (d) => ({ initial: { opacity: 0, y: -40 }, animate: { opacity: 1, y: 0 }, transition: { type: "spring", stiffness: 260, damping: 18, delay: d } });

export default function NotFound() {
  return (
    <section className="container nf">
      <div className="nf-code" role="img" aria-label="Error 404">
        <motion.span {...drop(0)}>4</motion.span>
        <motion.span className="nf-zero" {...drop(0.12)}><i /></motion.span>
        <motion.span {...drop(0.24)}>4</motion.span>
      </div>
      <motion.h1 className="h-2" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.5, ease }}>
        This voice went <em>silent.</em>
      </motion.h1>
      <motion.p className="lead" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.6 }}>
        We couldn’t find the page you were looking for. It may have moved, or the link may be wrong.
      </motion.p>
      <motion.div className="nf-cta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.7 }}>
        <Link to="/" className="btn btn-primary btn-lg">Back to home <ArrowRight size={18} className="arrow" /></Link>
        <Link to="/analyze" className="btn btn-ghost btn-lg">Analyse audio</Link>
      </motion.div>
      <motion.ul className="nf-links" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.8 }}>
        <li><Link to="/about">About</Link></li>
        <li><Link to="/technology">Technology</Link></li>
        <li><Link to="/faq">FAQ</Link></li>
      </motion.ul>
    </section>
  );
}