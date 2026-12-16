import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Search, Plus, X, Mail, ArrowRight } from "lucide-react";
import { categories, faqs } from "../data/faq";
import { contactEmail } from "../data/site";
import "./support.css";

const ease = [0.22, 1, 0.36, 1];
const rise = (d) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease } });

function Stuck({ className }) {
  return (
    <div className={`stuck glass ${className}`}>
      <h3>Still curious?</h3>
      <p>The Technology page explains how the model works, how it was tested and where it falls short.</p>
      <div className="stuck-links">
        <Link to="/technology">Read the technology <ArrowRight size={15} /></Link>
        {contactEmail && <a href={`mailto:${contactEmail}`}><Mail size={15} /> Email us</a>}
      </div>
    </div>
  );
}

export default function Faq() {
  const [cat, setCat] = useState("All");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(faqs[0].q);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return faqs.filter((f) => (cat === "All" || f.cat === cat) && (!q || `${f.q} ${f.a}`.toLowerCase().includes(q)));
  }, [cat, query]);

  return (
    <section className="container faq">
      <div className="faq-side">
        <motion.p className="eyebrow" {...rise(0)}>FAQ</motion.p>
        <motion.h1 className="h-hero" {...rise(0.08)}>Got questions?<em>We’ve got answers.</em></motion.h1>
        <motion.p className="lead" {...rise(0.16)}>Quick answers about how VoxVerdict works, what it can and can’t do, and what happens to your audio.</motion.p>

        <motion.label className="search" {...rise(0.24)}>
          <Search size={18} />
          <input type="search" placeholder="Search questions" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search questions" />
          {query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X size={16} /></button>}
        </motion.label>

        <motion.div className="cats" role="group" aria-label="Filter by topic" {...rise(0.3)}>
          {categories.map((c) => (
            <button key={c} className={`cat ${cat === c ? "on" : ""}`} onClick={() => setCat(c)} aria-pressed={cat === c}>
              {cat === c && <motion.span layoutId="cat-pill" className="cat-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              {c}
            </button>
          ))}
        </motion.div>

        <Stuck className="stuck-d" />
      </div>

      <div>
        <p className="count" aria-live="polite">{list.length} {list.length === 1 ? "answer" : "answers"}</p>
        <div className="faq-acc glass">
          {list.length === 0 && (
            <div className="faq-empty">
              <p>No answers match “{query}”.</p>
              <button className="btn btn-ghost" onClick={() => { setQuery(""); setCat("All"); }}>Clear filters</button>
            </div>
          )}
          {list.map((f, i) => {
            const isOpen = open === f.q;
            return (
              <motion.div key={f.q} className={`qa ${isOpen ? "open" : ""}`}
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(i, 6) * 0.04 }}>
                <button id={`q-${i}`} aria-expanded={isOpen} aria-controls={`a-${i}`} onClick={() => setOpen(isOpen ? null : f.q)}>
                  {f.q}<Plus className="plus" size={20} />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div id={`a-${i}`} role="region" aria-labelledby={`q-${i}`} className="qa-body"
                      initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }}>
                      <p>{f.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
        <Stuck className="stuck-m" />
      </div>
    </section>
  );
}