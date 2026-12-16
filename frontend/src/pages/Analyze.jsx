
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { UploadCloud, Mic, Square, X, FileAudio, ShieldCheck, AlertCircle, Loader2, Lock } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { setAnalysis } from "../lib/analysisStore";
import "./analyze.css";

const ALLOWED = ["wav", "mp3", "flac", "ogg", "m4a", "webm"];
const MAX_BYTES = 25 * 1024 * 1024;
const MIN_SEC = 1;
const MAX_REC = 60;
const MIMES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
const STEPS = ["Uploading your audio…", "Preparing the audio…", "Analysing the voice…", "Almost there…"];

const extOf = (n) => (n.includes(".") ? n.split(".").pop().toLowerCase() : "");
const fmtSize = (b) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const hasToken = () => { try { return !!localStorage.getItem("token"); } catch { return false; } };

function readDuration(url) {
  return new Promise((resolve) => {
    const a = new Audio();
    a.preload = "metadata";
    const done = (v) => { a.removeAttribute("src"); resolve(v); };
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : null);
    a.onerror = () => done(null);
    setTimeout(() => done(null), 4000);
    a.src = url;
  });
}

export default function Analyze() {
  const navigate = useNavigate();
  const [mode, setMode] = useState("upload");
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [drag, setDrag] = useState(false);
  const [rec, setRec] = useState("idle"); // idle | asking | recording
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);

  const pickedRef = useRef(null);
  const handedOff = useRef(false);
  const abortRef = useRef(null);
  const recRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { pickedRef.current = picked; }, [picked]);

  useEffect(() => () => {
    abortRef.current?.abort();
    recRef.current?.cleanup();
    if (pickedRef.current && !handedOff.current) URL.revokeObjectURL(pickedRef.current.url);
  }, []);

  // FIXED: Removed setStepIdx(0) from inside the effect.
  useEffect(() => {
    if (!loading) return;

    const t = setInterval(() => {
      setStepIdx((i) => Math.min(i + 1, STEPS.length - 1));
    }, 2200);

    return () => clearInterval(t);
  }, [loading]);

  const pickFile = async (file, source = "upload", knownDuration = null) => {
    setError("");
    if (!file) return;
    if (!ALLOWED.includes(extOf(file.name))) return setError("That file type isn’t supported. Use WAV, MP3, FLAC, OGG, M4A or WebM.");
    if (file.size === 0) return setError("That file is empty.");
    if (file.size > MAX_BYTES) return setError(`That file is ${fmtSize(file.size)}. The limit is 25 MB.`);
    const url = URL.createObjectURL(file);
    const duration = knownDuration ?? (await readDuration(url));
    if (duration !== null && duration < MIN_SEC) {
      URL.revokeObjectURL(url);
      return setError("That clip is shorter than 1 second. Please use a longer one.");
    }
    if (pickedRef.current) URL.revokeObjectURL(pickedRef.current.url);
    setPicked({ file, url, duration, source });
  };

  const clearPicked = () => {
    if (pickedRef.current) URL.revokeObjectURL(pickedRef.current.url);
    setPicked(null);
    setError("");
  };

  const startRec = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Recording isn’t supported in this browser. Please upload a file instead.");
      return;
    }
    setRec("asking");
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setRec("idle");
      setError(e.name === "NotAllowedError" || e.name === "SecurityError"
        ? "Microphone access is blocked. Allow it in your browser settings, or upload a file instead."
        : "We couldn’t find a microphone on this device.");
      return;
    }

    const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
    let mr;
    try {
      mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setRec("idle");
      setError("Recording isn’t supported in this browser. Please upload a file instead.");
      return;
    }

    const chunks = [];
    const t0 = Date.now();
    let raf = 0, ctx = null, timer = 0;
    const cleanup = () => {
      clearInterval(timer);
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
      setLevel(0);
    };

    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      ctx.resume?.();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let s = 0;
        for (const v of buf) { const d = (v - 128) / 128; s += d * d; }
        setLevel(Math.min(1, Math.sqrt(s / buf.length) * 4));
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch { /* level meter is optional */ }

    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      const secs = (Date.now() - t0) / 1000;
      cleanup();
      recRef.current = null;
      setRec("idle");
      if (secs < MIN_SEC) return setError("That recording was too short. Keep going for at least 1 second.");
      const type = (mr.mimeType || mime || "audio/webm").split(";")[0];
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      pickFile(new File([new Blob(chunks, { type })], `recording-${stamp}.${ext}`, { type }), "record", secs);
    };

    timer = setInterval(() => {
      const s = (Date.now() - t0) / 1000;
      setElapsed(s);
      if (s >= MAX_REC && mr.state === "recording") mr.stop();
    }, 200);

    recRef.current = {
      stop: () => { if (mr.state !== "inactive") mr.stop(); },
      cleanup: () => { mr.onstop = null; if (mr.state !== "inactive") mr.stop(); cleanup(); },
    };
    setElapsed(0);
    setRec("recording");
    mr.start();
  };

  const stopRec = () => recRef.current?.stop();

  const submit = async () => {
    if (!picked || loading) return;
    setError("");

    // FIXED: Reset progress before starting analysis.
    setStepIdx(0);
    setLoading(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const form = new FormData();
    form.append("audio", picked.file, picked.file.name);
    try {
      const data = await api("/analyze", { method: "POST", form, signal: ctrl.signal });
      setAnalysis({ result: data.result, audioUrl: picked.url, fileName: picked.file.name });
      handedOff.current = true;
      navigate("/result");
    } catch (e) {
      setLoading(false);
      if (e.name === "AbortError") return;
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    }
  };

  const cancel = () => { abortRef.current?.abort(); setLoading(false); };

  const onDrop = (e) => {
    e.preventDefault();
    setDrag(false);
    pickFile(e.dataTransfer.files?.[0]);
  };

  const signedIn = hasToken();

  return (
    <section className="section az">
      <div className="container az-grid">
        <div className="az-intro">
          <span className="eyebrow">Analyse</span>
          <h1 className="h-hero az-title">Check a voice</h1>
          <p className="az-lede">
            Upload a recording or speak into your microphone. VoxVerdict listens for the traces that synthetic Urdu speech tends to leave behind.
          </p>
          <ol className="az-steps">
            <li><b>1</b><span>Add an audio clip of Urdu speech, at least 1 second long.</span></li>
            <li><b>2</b><span>We analyse it on our server. This takes a few seconds.</span></li>
            <li><b>3</b><span>You get a verdict and how sure the system is.</span></li>
          </ol>
          <p className="az-privacy"><ShieldCheck size={18} aria-hidden="true" /> Your audio is never stored. It is deleted as soon as the analysis finishes.</p>
        </div>

        <div className="az-card glass">
          {!picked && !loading && (
            <div className="az-tabs" role="tablist" aria-label="Input method">
              {[["upload", "Upload", UploadCloud], ["record", "Record", Mic]].map(([id, label, Icon]) => (
                <button key={id} role="tab" aria-selected={mode === id} className={mode === id ? "on" : ""}
                  disabled={rec !== "idle"} onClick={() => { setMode(id); setError(""); }}>
                  <Icon size={16} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
          )}

          <AnimatePresence mode="wait">
            {picked ? (
              <motion.div key="file" className="az-file" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="az-file-head">
                  <span className="az-file-ico"><FileAudio size={22} aria-hidden="true" /></span>
                  <div className="az-file-meta">
                    <strong title={picked.file.name}>{picked.file.name}</strong>
                    <span>
                      {fmtSize(picked.file.size)}
                      {picked.duration ? ` · ${fmtTime(picked.duration)}` : ""}
                      {` · ${picked.source === "record" ? "recorded" : "uploaded"}`}
                    </span>
                  </div>
                  <button className="az-x" onClick={clearPicked} disabled={loading} aria-label="Remove this audio">
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
                <audio controls src={picked.url} className="az-audio" />
              </motion.div>
            ) : mode === "upload" ? (
              <motion.div key="up" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <label className={`az-drop ${drag ? "drag" : ""}`}
                  onDragEnter={(e) => { e.preventDefault(); setDrag(true); }}
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={onDrop}>
                  <input ref={inputRef} type="file" accept=".wav,.mp3,.flac,.ogg,.m4a,.webm,audio/*"
                    onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
                  <UploadCloud size={34} aria-hidden="true" />
                  <strong>Drop an audio file here</strong>
                  <span>or click to browse</span>
                  <small>WAV, MP3, FLAC, OGG, M4A, WebM · up to 25 MB</small>
                </label>
              </motion.div>
            ) : (
              <motion.div key="rec" className="az-rec" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="az-mic-wrap" style={{ "--lvl": level }}>
                  <span className="az-ring" aria-hidden="true" />
                  {rec === "recording" ? (
                    <button className="az-mic stop" onClick={stopRec} aria-label="Stop recording"><Square size={26} aria-hidden="true" /></button>
                  ) : (
                    <button className="az-mic" onClick={startRec} disabled={rec === "asking"} aria-label="Start recording">
                      {rec === "asking" ? <Loader2 size={28} className="spin" aria-hidden="true" /> : <Mic size={28} aria-hidden="true" />}
                    </button>
                  )}
                </div>
                <div className="az-timer" aria-live="polite">{fmtTime(elapsed)}</div>
                <p className="az-hint">
                  {rec === "recording" ? "Recording… tap the square to stop." : rec === "asking" ? "Waiting for microphone permission…" : "Tap the mic and speak in Urdu. You can record up to 60 seconds."}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {error && (
            <div className="az-error" role="alert">
              <AlertCircle size={18} aria-hidden="true" /> <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="az-loading" role="status" aria-live="polite">
              <div className="az-load-row"><Loader2 size={18} className="spin" aria-hidden="true" /> <span>{STEPS[stepIdx]}</span></div>
              <div className="az-bar"><i /></div>
              <button className="btn btn-ghost" onClick={cancel}>Cancel</button>
            </div>
          ) : (
            <div className="az-actions">
              <button className="btn btn-primary" disabled={!picked || rec !== "idle"} onClick={submit}>Analyse voice</button>
            </div>
          )}

          <p className="az-note">
            <Lock size={14} aria-hidden="true" />{" "}
            {signedIn
              ? "You’re signed in. The filename, verdict and confidence are saved to your history. The audio is not."
              : <>You’re not signed in, so this result won’t be saved. <Link to="/signin">Sign in</Link> to keep a history.</>}
          </p>
        </div>
      </div>
    </section>
  );
}
