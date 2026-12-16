
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  AlertTriangle,
  Trash2,
  FileAudio,
  AlertCircle,
  Loader2,
  RefreshCw,
  History as HistoryIcon,
  Mic,
} from "lucide-react";
import { api, ApiError } from "../lib/api";
import "./history.css";

const FILTERS = [
  ["all", "All"],
  ["genuine", "Genuine"],
  ["ai_generated", "AI-generated"],
];

const fmtDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
};

export default function HistoryPage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [confirmId, setConfirmId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [rowError, setRowError] = useState({ id: null, msg: "" });

  // Used only by the Try again button
  const load = useCallback(async (signal) => {
    try {
      const data = await api("/history", { signal });

      setError("");
      setItems(data.items || []);
    } catch (e) {
      if (e.name === "AbortError") return;

      setError(
        e instanceof ApiError
          ? e.message
          : "Could not load your history."
      );
      setItems([]);
    }
  }, []);

  // Initial history request
  useEffect(() => {
    const ctrl = new AbortController();

    api("/history", { signal: ctrl.signal })
      .then((data) => {
        if (ctrl.signal.aborted) return;

        setError("");
        setItems(data.items || []);
      })
      .catch((e) => {
        if (e.name === "AbortError" || ctrl.signal.aborted) return;

        setError(
          e instanceof ApiError
            ? e.message
            : "Could not load your history."
        );
        setItems([]);
      });

    return () => ctrl.abort();
  }, []);

  const counts = useMemo(() => {
    const list = items || [];

    return {
      total: list.length,
      genuine: list.filter((i) => i.verdict === "genuine").length,
      ai: list.filter((i) => i.verdict === "ai_generated").length,
    };
  }, [items]);

  const shown = useMemo(
    () =>
      (items || []).filter(
        (i) => filter === "all" || i.verdict === filter
      ),
    [items, filter]
  );

  const remove = async (id) => {
    setBusyId(id);
    setRowError({ id: null, msg: "" });

    try {
      await api(`/history/${id}`, { method: "DELETE" });

      setItems((list) => list.filter((i) => i.id !== id));
      setConfirmId(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setItems((list) => list.filter((i) => i.id !== id));
        setConfirmId(null);
      } else {
        setRowError({
          id,
          msg:
            e instanceof ApiError
              ? e.message
              : "Could not delete. Please try again.",
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const loading = items === null;
  const empty = !loading && !error && items.length === 0;

  return (
    <section className="section hs">
      <div className="container hs-wrap">
        <span className="eyebrow">History</span>

        <h1 className="h-2 hs-title">Your analyses</h1>

        <p className="hs-lede">
          Only the filename, verdict, confidence and date are saved.
          Your audio is never stored.
        </p>

        {error && (
          <div className="hs-error" role="alert">
            <AlertCircle size={18} aria-hidden="true" />

            <span>{error}</span>

            <button
              className="btn btn-ghost"
              onClick={() => {
                setError("");
                setItems(null);
                load();
              }}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Try again
            </button>
          </div>
        )}

        {!error && !empty && (
          <>
            <div className="hs-stats">
              <div>
                <strong>{loading ? "–" : counts.total}</strong>
                <span>Total</span>
              </div>

              <div className="ok">
                <strong>{loading ? "–" : counts.genuine}</strong>
                <span>Genuine</span>
              </div>

              <div className="bad">
                <strong>{loading ? "–" : counts.ai}</strong>
                <span>AI-generated</span>
              </div>
            </div>

            <div
              className="hs-filters"
              role="group"
              aria-label="Filter by verdict"
            >
              {FILTERS.map(([id, label]) => (
                <button
                  key={id}
                  className={filter === id ? "on" : ""}
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  disabled={loading}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}

        {loading && (
          <div
            className="hs-list"
            aria-busy="true"
            aria-label="Loading history"
          >
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="hs-row hs-skel">
                <i />
                <i />
                <i />
              </div>
            ))}
          </div>
        )}

        {empty && (
          <div className="hs-empty">
            <span className="hs-empty-ico">
              <HistoryIcon size={30} aria-hidden="true" />
            </span>

            <h2>No analyses yet</h2>

            <p>
              When you analyse a voice while signed in, the result
              shows up here.
            </p>

            <Link to="/analyze" className="btn btn-primary">
              <Mic size={16} aria-hidden="true" />
              Analyse a voice
            </Link>
          </div>
        )}

        {!loading && !error && items.length > 0 && shown.length === 0 && (
          <p className="hs-none">
            No {filter === "genuine" ? "genuine" : "AI-generated"} results yet.
          </p>
        )}

        {!loading && shown.length > 0 && (
          <ul className="hs-list">
            <AnimatePresence initial={false}>
              {shown.map((it) => {
                const ok = it.verdict === "genuine";
                const asking = confirmId === it.id;

                return (
                  <motion.li
                    key={it.id}
                    layout
                    className={`hs-row ${ok ? "ok" : "bad"}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{
                      opacity: 0,
                      x: -24,
                      height: 0,
                      marginBottom: 0,
                      paddingTop: 0,
                      paddingBottom: 0,
                    }}
                    transition={{ duration: 0.25 }}
                  >
                    <span className="hs-ico">
                      <FileAudio size={20} aria-hidden="true" />
                    </span>

                    <div className="hs-meta">
                      <strong title={it.filename}>{it.filename}</strong>
                      <span>{fmtDate(it.created_at)}</span>
                    </div>

                    <span className="hs-pill">
                      {ok ? (
                        <CheckCircle2 size={15} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={15} aria-hidden="true" />
                      )}
                      {ok ? "Genuine" : "AI-generated"}
                    </span>

                    <span className="hs-conf">
                      {Math.round(it.confidence * 100)}%
                    </span>

                    {asking ? (
                      <div
                        className="hs-confirm"
                        role="group"
                        aria-label="Confirm delete"
                      >
                        <span>Delete this entry?</span>

                        <button
                          className="btn btn-ghost"
                          onClick={() => {
                            setConfirmId(null);
                            setRowError({ id: null, msg: "" });
                          }}
                          disabled={busyId === it.id}
                        >
                          Cancel
                        </button>

                        <button
                          className="hs-del-yes"
                          onClick={() => remove(it.id)}
                          disabled={busyId === it.id}
                        >
                          {busyId === it.id ? (
                            <Loader2
                              size={15}
                              className="spin"
                              aria-hidden="true"
                            />
                          ) : null}
                          Delete
                        </button>
                      </div>
                    ) : (
                      <button
                        className="hs-del"
                        onClick={() => {
                          setConfirmId(it.id);
                          setRowError({ id: null, msg: "" });
                        }}
                        aria-label={`Delete ${it.filename}`}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    )}

                    {rowError.id === it.id && (
                      <p className="hs-rowerr" role="alert">
                        {rowError.msg}
                      </p>
                    )}
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </section>
  );
}
