# =============================================================================
#  URDU AUDIO DEEPFAKE DETECTION  --  DPX-Net (Dual-domain Phase-magnitude
#  Cross-attention Network) + SEPARATELY-RUN baselines + multi-seed evaluation
#  ONE CELL, Colab-ready.  Runtime: GPU (T4 or better) strongly recommended.
#
#  TWO INDEPENDENT DATASETS (each gets its own splits, training, tables and figures):
#   Dataset 1 : FAKE = vdivyasharma/IndicSynth (Urdu)  +  REAL = IndicSUPERB / Kathbath (ai4bharat/Kathbath, urdu)
#   Dataset 2 : CSALT/deepfake_detection_dataset_urdu  (bona fide + Tacotron + VITS, all in one corpus)
#  Kathbath is gated on the Hub: accept its terms once and add a Colab secret named HF_TOKEN.
# =============================================================================
import re, os, sys, io, gc, math, time, json, random, shutil, subprocess, warnings, hashlib
from collections import Counter
warnings.filterwarnings("ignore")
os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
os.environ["PYTHONHASHSEED"] = "0"
SMOKE = os.environ.get("URDU_SMOKE", "0") == "1"      # tiny synthetic run for debugging only


def _ensure(mod, pip=None):
    try:
        __import__(mod)
    except ImportError:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", pip or mod])


for _m, _p in [("datasets", "datasets>=2.19"), ("soundfile", None), ("transformers", None), ("librosa", None),
               ("scipy", None), ("sklearn", "scikit-learn"), ("pandas", None), ("matplotlib", None)]:
    _ensure(_m, _p)
if shutil.which("ffmpeg") is None:                       # needed for .m4a (Kathbath)
    subprocess.run("apt-get -qq install -y ffmpeg > /dev/null 2>&1", shell=True)

import numpy as np
import pandas as pd
import matplotlib
if SMOKE:
    matplotlib.use("Agg")
import matplotlib.pyplot as plt
import soundfile as sf
import librosa
import torch
import torch.nn as nn
import torch.nn.functional as F
import torchaudio
from scipy.signal import resample_poly
from sklearn.metrics import (roc_curve, roc_auc_score, confusion_matrix, f1_score, matthews_corrcoef,
                             cohen_kappa_score, precision_score, recall_score, accuracy_score,
                             balanced_accuracy_score, classification_report)
from sklearn.manifold import TSNE
try:
    from IPython.display import display
except Exception:
    display = print

# --- RAM monitor: prints memory use every 20 s so a crash can be located (set RAM_LOG=0 to disable) ---
def _start_ram_monitor():
    try:
        import psutil, threading
        def _loop():
            while True:
                vm = psutil.virtual_memory()
                print(f"      [RAM {vm.used / 1e9:.1f} / {vm.total / 1e9:.1f} GB]", flush=True)
                time.sleep(20)
        threading.Thread(target=_loop, daemon=True).start()
    except Exception:
        pass
if os.environ.get("RAM_LOG", "1") == "1":
    _start_ram_monitor()

# =============================================================================
# 0. CONFIG
# =============================================================================
CFG = dict(
    SEEDS=[42, 1337, 2024],                 # extend to 5 seeds: [42, 1337, 2024, 7, 99]
    SR=16000, STORE_SEC=5.0, CROP_SEC=4.0, MIN_SEC=1.0,
    # --- data volume (raise for the final paper run if time allows) ---
    N_FAKE=6000, MAX_PER_ATTACK=3500, MAX_PER_FAKE_SPK=150, SCAN_CAP_FAKE=20000,
    N_REAL_KATH=4500, MAX_PER_REAL_SPK=80, SCAN_CAP_REAL=12000,
    CSALT_N_BONAFIDE=2500, CSALT_N_PER_ATTACK=1500, CSALT_MAX_PER_SPK=1000,
    SHUFFLE_BUF=1000, STREAM_BATCH=16,
    SPLIT=(0.60, 0.20, 0.20),               # speaker-disjoint train / val / test
    # --- training ---
    EPOCHS=15, SSL_EPOCHS=8, PATIENCE=4, SSL_FT_LAYERS=2, SSL_LR=5e-5, CROSS_MAX=2000,
    SSL_NAME="microsoft/wavlm-base-plus",     # try "facebook/wav2vec2-xls-r-300m" (multilingual, ~3x slower)
    RUN_DESIGN_SEARCH=True, SEL_SEED=11, EMA_DECAY=0.99, BATCH=32, LR=1e-3, WD=1e-2, AUX_W=0.3, GRAD_CLIP=5.0,
    RUN_BASELINES=True,                      # baselines are trained in their own separate stage
    CACHE_DIR="/content/urdu_deepfake_cache", OUT_DIR=("/content/drive/MyDrive/VoxVerdict_outputs" if os.path.isdir("/content/drive/MyDrive") else "/content/outputs"),
    HF_TOKEN=None,                          # or set env/Colab secret HF_TOKEN
)
if SMOKE:
    CFG.update(SEEDS=[1, 2], EPOCHS=2, PATIENCE=2, N_FAKE=240, N_REAL_KATH=160, CSALT_N_BONAFIDE=80, CSALT_N_PER_ATTACK=40,
               RUN_DESIGN_SEARCH=False, CACHE_DIR="/tmp/urdu_smoke_cache", OUT_DIR="/tmp/urdu_smoke_out", BATCH=16)

RUN_MODE = os.environ.get("RUN_MODE", "full")      # full | lite | deploy   (smoke test: URDU_SMOKE=1)
if RUN_MODE == "lite":                               # 3 seeds, no baselines, no design search
    CFG.update(RUN_BASELINES=False, RUN_DESIGN_SEARCH=False)
elif RUN_MODE == "deploy":                           # 1 seed, no baselines, no design search (fastest, for the website)
    CFG.update(SEEDS=[42], RUN_BASELINES=False, RUN_DESIGN_SEARCH=False)
if os.environ.get("LOW_RAM") == "1":                  # smaller dataset, use if the session still runs out of RAM
    CFG.update(N_FAKE=3000, N_REAL_KATH=2200, CSALT_N_BONAFIDE=1300, CSALT_N_PER_ATTACK=800, SHUFFLE_BUF=100, STREAM_BATCH=8)
print("LOW_RAM:", os.environ.get("LOW_RAM") == "1")
print("RUN_MODE:", RUN_MODE, "| seeds:", CFG["SEEDS"], "| baselines:", CFG["RUN_BASELINES"], "| design search:", CFG["RUN_DESIGN_SEARCH"])

SR = CFG["SR"]
STORE = int(CFG["STORE_SEC"] * SR)
CROP = int(CFG["CROP_SEC"] * SR)
MINLEN = int(CFG["MIN_SEC"] * SR)
DEV = torch.device("cuda" if torch.cuda.is_available() else "cpu")
USE_AMP = DEV.type == "cuda"
os.makedirs(CFG["CACHE_DIR"], exist_ok=True)
os.makedirs(CFG["OUT_DIR"], exist_ok=True)
print(f"Device: {DEV} | torch {torch.__version__} | AMP: {USE_AMP} | smoke: {SMOKE}")
if DEV.type == "cpu" and not SMOKE:
    print("WARNING: no GPU detected. Runtime -> Change runtime type -> GPU (T4). CPU will be extremely slow.")


# =============================================================================
# 1. REPRODUCIBILITY
# =============================================================================
def set_seed(seed: int):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False
    try:
        torch.use_deterministic_algorithms(True, warn_only=True)
    except Exception:
        pass


def seed_worker(worker_id):
    s = (torch.initial_seed() + worker_id) % 2 ** 32
    np.random.seed(s)
    random.seed(s)


def make_generator(seed):
    g = torch.Generator()
    g.manual_seed(seed)
    return g


# =============================================================================
# 2. DATA: stream from the Hub -> decode -> trim -> cache on /content
# =============================================================================
from datasets import load_dataset, Audio


def get_hf_token():
    tok = CFG["HF_TOKEN"] or os.environ.get("HF_TOKEN") or os.environ.get("HUGGINGFACE_TOKEN")
    if not tok:
        try:
            from google.colab import userdata
            tok = userdata.get("HF_TOKEN")
        except Exception:
            tok = None
    return tok


def _ffmpeg_decode(b):
    p = subprocess.run(["ffmpeg", "-v", "quiet", "-i", "pipe:0", "-f", "f32le", "-ac", "1",
                        "-ar", str(SR), "pipe:1"], input=b, capture_output=True)
    if p.returncode != 0 or len(p.stdout) == 0:
        raise RuntimeError("ffmpeg decode failed")
    return np.frombuffer(p.stdout, dtype=np.float32).copy()


def decode_audio(a):
    b = a.get("bytes")
    path = a.get("path")
    if b is None and path and os.path.exists(path):
        with open(path, "rb") as fh:
            b = fh.read()
    if b is None:
        raise ValueError("no audio bytes")
    try:
        wav, sr = sf.read(io.BytesIO(b), dtype="float32", always_2d=False)
        if wav.ndim > 1:
            wav = wav.mean(1)
        if sr != SR:
            g = math.gcd(int(sr), SR)
            wav = resample_poly(wav, SR // g, int(sr) // g).astype(np.float32)
    except Exception:
        wav = _ffmpeg_decode(b)
    return wav


def preprocess(wav):
    """DC removal, silence trimming (removes the classic leading/trailing-silence shortcut),
    fixed-length storage (tile-pad / truncate), peak normalisation (removes loudness shortcut)."""
    if wav is None or len(wav) < 400:
        return None
    wav = wav - wav.mean()
    if np.abs(wav).max() < 1e-4:
        return None
    dur = len(wav) / SR
    t, _ = librosa.effects.trim(wav, top_db=35)
    if len(t) < MINLEN:
        return None
    t = t[:STORE]
    if len(t) < STORE:
        t = np.tile(t, int(np.ceil(STORE / len(t))))[:STORE]
    t = t / (np.abs(t).max() + 1e-8) * 0.95
    return t.astype(np.float16), dur


def stream_rows(repo, config, split, token, shuffle=True):
    kw = dict(split=split, streaming=True)
    if token:
        kw["token"] = token
    def _open(extra):
        k = {**kw, **extra}
        return load_dataset(repo, config, **k) if config else load_dataset(repo, **k)
    try:
        ds = _open(dict(batch_size=CFG["STREAM_BATCH"]))      # RAM FIX: small batches instead of one giant row-group
    except Exception as e:
        print(f"   (batch_size option not supported, falling back: {str(e)[:80]})")
        ds = _open({})
    col = None
    try:
        if ds.features:
            for k, v in ds.features.items():
                if isinstance(v, Audio):
                    col = k
                    break
    except Exception:
        pass
    col = col or "audio"
    try:
        ds = ds.cast_column(col, Audio(decode=False))
    except Exception as e:
        print(f"   (cast_column skipped: {str(e)[:80]})")
    if shuffle:
        ds = ds.shuffle(seed=0, buffer_size=CFG["SHUFFLE_BUF"])
    return ds, col


def collect_source(name, label, repo, config, splits, n_max, scan_cap, cap_attack, cap_spk, meta_fn,
                   token=None, shuffle=True):
    waves, recs = [], []
    c_atk, c_spk = Counter(), Counter()
    scanned = fails = 0
    stop = False
    t0 = time.time()
    for split in splits:
        if len(recs) >= n_max or scanned >= scan_cap:
            break
        try:
            ds, col = stream_rows(repo, config, split, token, shuffle)
        except Exception as e:
            print(f"   [{name}] cannot open split '{split}': {str(e)[:150]}")
            continue
        try:
            for row in ds:
                scanned += 1
                if scanned > scan_cap or len(recs) >= n_max:
                    break
                if scanned % 50 == 0:
                    try:
                        import psutil
                        if psutil.virtual_memory().percent > 90:
                            print(f"   [{name}] !! RAM above 90% - stopping early with {len(recs)} clips to avoid a crash")
                            stop = True
                            break
                    except Exception:
                        pass
                m = meta_fn(row, len(recs))
                if c_atk[m["attack"]] >= cap_attack or c_spk[m["spk"]] >= cap_spk:
                    continue
                try:
                    a = row.get(col)
                    if a is None:
                        a = next(v for v in row.values() if isinstance(v, dict) and "bytes" in v)
                    out = preprocess(decode_audio(a))
                    if out is None:
                        fails += 1
                        continue
                except Exception:
                    fails += 1
                    continue
                w, dur = out
                waves.append(w)
                recs.append(dict(label=label, source=name, attack=m["attack"], spk=m["spk"], dur=dur))
                c_atk[m["attack"]] += 1
                c_spk[m["spk"]] += 1
                if len(recs) % 500 == 0:
                    print(f"   [{name}] {len(recs)}/{n_max} kept ({scanned} scanned, {time.time()-t0:.0f}s)")
                    gc.collect()
        except Exception as e:
            print(f"   [{name}] stream interrupted: {str(e)[:150]}")
        if stop:
            break
    print(f"   [{name}] done: kept {len(recs)}, scanned {scanned}, skipped/corrupt {fails}")
    return waves, recs


def _int_or_none(v):
    try:
        if v is None or (isinstance(v, float) and math.isnan(v)):
            return None
        return int(float(v))
    except Exception:
        return None


def meta_synth(row, n):
    atk = str(row.get("Generative Model", "unknown"))
    t = _int_or_none(row.get("Target Speaker ID"))
    return dict(attack=atk, spk=f"spk{t}" if t is not None else f"synth_unk{n // 25}")


def meta_kath(row, n):
    s = _int_or_none(row.get("speaker_id"))
    if s is None:                                    # fname like 844424931537866-594-f.m4a
        try:
            s = int(str(row.get("fname", "")).split("-")[1])
        except Exception:
            s = None
    return dict(attack="bonafide", spk=f"spk{s}" if s is not None else f"kath_unk{n // 25}")


def collect_csalt(token):
    """CSALT/deepfake_detection_dataset_urdu: folders Bonafide/ , Spoofed_Tacotron/ , Spoofed_TTS/ (=VITS) with
    Speaker_XX sub-folders. File list is read from the Hub, sampled speaker-balanced per class, downloaded in parallel."""
    from huggingface_hub import HfApi, hf_hub_download
    from concurrent.futures import ThreadPoolExecutor
    repo = "CSALT/deepfake_detection_dataset_urdu"
    try:
        files = HfApi().list_repo_files(repo, repo_type="dataset", token=token)
    except Exception as e:
        print(f"   !! cannot list {repo}: {str(e)[:150]}")
        return [], []
    audio = [f for f in files if f.lower().endswith((".wav", ".flac", ".mp3", ".ogg"))]
    print(f"   [CSALT] {len(audio)} audio files in repo (of {len(files)} files)")
    if not audio:
        print("   !! no audio files found. First repo files:", files[:20])
        return [], []
    groups = {}
    for f in audio:
        fl = f.lower()
        if "bonafide" in fl:
            atk = "bonafide"
        elif "tacotron" in fl:
            atk = "Tacotron"
        elif "tts" in fl or "vits" in fl:
            atk = "VITS"
        else:
            continue
        m = re.search(r"speaker[_\s-]?(\d+)", fl)
        spk = m.group(1) if m else "unk"
        groups.setdefault(atk, {}).setdefault(spk, []).append(f)
    if not groups:
        print("   !! no Bonafide/Tacotron/TTS folders recognised. Example paths:", audio[:5])
        return [], []
    rng = np.random.RandomState(0)
    cap = CFG["CSALT_MAX_PER_SPK"]
    chosen = []
    for atk, spks in groups.items():
        quota = CFG["CSALT_N_BONAFIDE"] if atk == "bonafide" else CFG["CSALT_N_PER_ATTACK"]
        lists = {k: [str(x) for x in rng.permutation(v)] for k, v in sorted(spks.items())}
        cnt, picked = Counter(), []
        while len(picked) < quota:
            progressed = False
            for k in sorted(lists):
                if lists[k] and cnt[k] < cap and len(picked) < quota:
                    picked.append((lists[k].pop(), k)); cnt[k] += 1; progressed = True
            if not progressed:
                break
        chosen += [(f, atk, k) for f, k in picked]
        print(f"   [CSALT] {atk}: {len(picked)} files from {len(spks)} speakers")

    def work(item):
        f, atk, k = item
        try:
            lp = hf_hub_download(repo, f, repo_type="dataset", token=token, cache_dir=os.path.join(CFG["CACHE_DIR"], "hf"))
            out = preprocess(decode_audio({"path": lp}))
            return None if out is None else (out, atk, k)
        except Exception:
            return None
    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(work, chosen))
    waves, recs = [], []
    for r in res:
        if r is None:
            continue
        (w, dur), atk, k = r
        waves.append(w)
        recs.append(dict(label=0 if atk == "bonafide" else 1, source="CSALT", attack=atk, spk=f"csalt_spk{k}", dur=dur))
    print(f"   [CSALT] done: kept {len(recs)} / {len(chosen)} (corrupt/short skipped: {len(chosen)-len(recs)})")
    return waves, recs


def build_smoke_data():
    rng = np.random.RandomState(0)
    waves, recs = [], []
    plan = [("IndicSynth", 1, ["freevc24", "xtts_v2"], CFG["N_FAKE"]), ("Kathbath", 0, ["bonafide"], CFG["N_REAL_KATH"]),
            ("CSALT", 0, ["bonafide"], CFG["CSALT_N_BONAFIDE"]), ("CSALT", 1, ["Tacotron", "VITS"], 2 * CFG["CSALT_N_PER_ATTACK"])]
    i = 0
    for src, lab, atks, n in plan:
        for j in range(n):
            t = np.arange(STORE) / SR
            f0 = rng.uniform(100, 220)
            x = sum(np.sin(2 * np.pi * f0 * k * t) / k for k in range(1, 6))
            x = x * (0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(2, 5) * t))
            x += rng.randn(STORE) * (0.05 if lab == 0 else 0.15)
            if lab == 1:
                x += 0.3 * np.sin(2 * np.pi * 3100 * t)
            waves.append((x / np.abs(x).max() * 0.95).astype(np.float16))
            recs.append(dict(label=lab, source=src, attack=atks[j % len(atks)], spk=f"{src}_spk{i // 8}", dur=float(rng.uniform(2, 8))))
            i += 1
    return waves, recs


def cache_key():
    keys = ["SR", "STORE_SEC", "MIN_SEC", "N_FAKE", "MAX_PER_ATTACK", "MAX_PER_FAKE_SPK", "SCAN_CAP_FAKE",
            "N_REAL_KATH", "MAX_PER_REAL_SPK", "SCAN_CAP_REAL", "CSALT_N_BONAFIDE", "CSALT_N_PER_ATTACK", "CSALT_MAX_PER_SPK", "SHUFFLE_BUF"]
    return hashlib.md5(json.dumps({k: CFG[k] for k in keys} | {"smoke": SMOKE}, sort_keys=True).encode()).hexdigest()[:10]


def load_or_build_dataset():
    key = cache_key()
    wp = os.path.join(CFG["CACHE_DIR"], f"wave_{key}.npy")
    mp = os.path.join(CFG["CACHE_DIR"], f"meta_{key}.csv")
    if os.path.exists(wp) and os.path.exists(mp):
        print(f"Cache hit -> {wp} (skipping download)")
        return np.load(wp, mmap_mode="r"), pd.read_csv(mp)   # RAM FIX: read clips from disk on demand
    print("Cache miss -> streaming datasets from the Hugging Face Hub ...")
    if SMOKE:
        waves, recs = build_smoke_data()
    else:
        token = get_hf_token()
        print(f"HF token: {'found' if token else 'NOT found (public datasets only)'}")
        waves, recs = [], []
        print(" DATASET 1 / FAKE: vdivyasharma/IndicSynth [Urdu]")
        w, r = collect_source("IndicSynth", 1, "vdivyasharma/IndicSynth", "Urdu", ["train"], CFG["N_FAKE"],
                              CFG["SCAN_CAP_FAKE"], CFG["MAX_PER_ATTACK"], CFG["MAX_PER_FAKE_SPK"], meta_synth, token)
        waves += w; recs += r
        print(" DATASET 1 / REAL: IndicSUPERB = ai4bharat/Kathbath [urdu]")
        w, r = collect_source("Kathbath", 0, "ai4bharat/Kathbath", "urdu", ["train", "valid"], CFG["N_REAL_KATH"],
                              CFG["SCAN_CAP_REAL"], 10 ** 9, CFG["MAX_PER_REAL_SPK"], meta_kath, token)
        if len(r) == 0:
            print("   !! Kathbath unavailable. It is gated: open https://huggingface.co/datasets/ai4bharat/Kathbath, "
                  "accept the terms, then add a Colab secret HF_TOKEN and re-run. Dataset 1 will be skipped.")
        waves += w; recs += r
        print(" DATASET 2: CSALT/deepfake_detection_dataset_urdu (bona fide + Tacotron + VITS)")
        w, r = collect_csalt(token)
        waves += w; recs += r
    meta = pd.DataFrame(recs)
    if len(meta) == 0:
        raise RuntimeError("No data could be loaded - check the messages above (network / HF token).")
    wave = np.empty((len(waves), len(waves[0])), dtype=np.float16)   # RAM FIX: fill in place, free each clip as we go
    for i in range(len(waves)):
        wave[i] = waves[i]
        waves[i] = None
    del waves
    gc.collect()
    np.save(wp, wave)
    meta.to_csv(mp, index=False)
    print(f"Saved cache: {wave.shape} -> {wp}")
    return wave, meta


WAVE, META = load_or_build_dataset()
META["id"] = np.arange(len(META))
ATTACKS = ["bonafide"] + sorted(a for a in META.attack.unique() if a != "bonafide")
ATK2ID = {a: i for i, a in enumerate(ATTACKS)}
META["atk_id"] = META.attack.map(ATK2ID)
N_ATK = len(ATTACKS)
REAL_SOURCES = sorted(META[META.label == 0].source.unique())


# ---- dataset statistics -----------------------------------------------------------------
def dataset_report(meta, tag=""):
    print("\n" + "=" * 90 + "\nDATASET STATISTICS\n" + "=" * 90)
    print(f"Total clips: {len(meta)} | stored waveform array: {WAVE.shape} {WAVE.dtype}")
    print("\nClass counts (0=bona fide, 1=spoof):\n", meta.label.value_counts().sort_index().to_string())
    print("\nPer-source x class:\n", pd.crosstab(meta.source, meta.label).to_string())
    print("\nPer-attack counts:\n", meta.attack.value_counts().to_string())
    sp = meta.groupby(["label", "spk"]).size().reset_index(name="n")
    print("\nSpeakers (groups) per class:\n", sp.groupby("label").n.agg(["count", "min", "median", "max"]).to_string())
    print("\nOriginal duration (s) per class:\n", meta.groupby("label").dur.describe().round(2).to_string())
    top = meta.groupby("spk").size().sort_values(ascending=False)
    print(f"\nLargest speaker group = {top.iloc[0]} clips ({100*top.iloc[0]/len(meta):.1f}% of data)")
    fig, ax = plt.subplots(1, 4, figsize=(20, 4))
    pd.crosstab(meta.source, meta.label).plot.bar(ax=ax[0], rot=20); ax[0].set_title("Clips per source / class")
    meta.attack.value_counts().plot.bar(ax=ax[1], rot=45); ax[1].set_title("Per-attack counts")
    for l, c in [(0, "tab:green"), (1, "tab:red")]:
        ax[2].hist(meta[meta.label == l].dur.clip(upper=20), bins=40, alpha=.6, color=c,
                   label="bona fide" if l == 0 else "spoof")
    ax[2].set_title("Duration distribution (s, clipped at 20)"); ax[2].legend()
    sp.groupby("label").n.apply(list).apply(lambda v: ax[3].hist(v, bins=30, alpha=.6))
    ax[3].set_title("Utterances per speaker group")
    plt.tight_layout(); plt.savefig(os.path.join(CFG["OUT_DIR"], f"fig_dataset_{tag}.png"), dpi=150); plt.show()


DATASETS = {}
for _name, _src in [("D1: IndicSynth(fake) + IndicSUPERB-Kathbath(real)", ["IndicSynth", "Kathbath"]),
                    ("D2: CSALT Urdu Deepfake (bona fide + Tacotron + VITS)", ["CSALT"])]:
    _sub = META[META.source.isin(_src)]
    if len(_sub) > 100 and _sub.label.nunique() == 2:
        DATASETS[_name] = _sub
        print("\n" + "#" * 90 + f"\n# {_name}\n" + "#" * 90)
        dataset_report(_sub, _name.split(":")[0])
    else:
        print(f"\n!! Skipping {_name}: it does not contain both classes (see loader messages above).")
assert DATASETS, "No usable dataset."


# ---- speaker-disjoint split ---------------------------------------------------------------
def make_split(meta, seed):
    """Speaker-disjoint split that ALSO balances every data source (Kathbath / CSALT / IndicSynth) across
    train/val/test, so the validation threshold transfers to the test set. New split for every seed."""
    base = meta.index.values
    cats = sorted(meta.source.unique())
    cnt = pd.crosstab(meta.spk, meta.source).reindex(columns=cats, fill_value=0)
    gd = {k: row.values.astype(float) for k, row in cnt.iterrows()}
    tgt = np.array(CFG["SPLIT"])
    tot = cnt.values.sum(0).astype(float)
    for attempt in range(50):
        rng = np.random.RandomState(seed * 1000 + attempt)
        keys = list(gd.keys())
        rng.shuffle(keys)
        keys.sort(key=lambda k: -gd[k].sum())
        cur = np.zeros((3, len(cats)))
        assign = {}
        for k in keys:
            deficit = (tgt[:, None] * tot[None, :] - cur) / (tgt[:, None] * tot[None, :] + 1e-9)
            sc = (deficit * gd[k][None, :]).sum(1) + 1e-6 * rng.rand(3)
            sidx = int(np.argmax(sc))
            assign[k] = sidx
            cur[sidx] += gd[k]
        sp = meta.spk.map(assign).values
        ok = all(((sp == s_) & (meta.label.values == c)).sum() >= 10 for s_ in range(3) for c in (0, 1))
        if ok:
            break
    pos = [np.where(sp == s_)[0] for s_ in range(3)]
    sets = [set(meta.spk.values[i]) for i in pos]
    idx = [base[i] for i in pos]
    assert not (sets[0] & sets[1]) and not (sets[0] & sets[2]) and not (sets[1] & sets[2]), "speaker leakage!"
    return idx


class WavDS(torch.utils.data.Dataset):
    def __init__(self, idx, train):
        self.idx, self.train = idx, train
        self.y = META.label.values[idx]
        self.atk = META.atk_id.values[idx]

    def __len__(self):
        return len(self.idx)

    def __getitem__(self, i):
        w = WAVE[self.idx[i]]
        L = len(w)
        st = np.random.randint(0, L - CROP + 1) if self.train else (L - CROP) // 2
        x = torch.from_numpy(w[st:st + CROP].astype(np.float32))
        return x, int(self.y[i]), int(self.atk[i]), int(self.idx[i])


# =============================================================================
# 3. MODELS
# =============================================================================
class SpecFront(nn.Module):
    """STFT front-end producing (a) log-mel magnitude map and (b) a confidence-weighted phase-derivative map:
       [cos/sin of instantaneous-frequency deviation, cos/sin of group-delay]."""

    def __init__(self, n_fft=512, hop=160, win=400, n_mels=80, conf=True):
        super().__init__()
        self.n_fft, self.hop, self.win, self.conf = n_fft, hop, win, conf
        self.register_buffer("window", torch.hann_window(win))
        fb = torchaudio.functional.melscale_fbanks(n_fft // 2 + 1, 20.0, 7600.0, n_mels, SR, norm="slaney",
                                                   mel_scale="slaney")
        self.register_buffer("fb", fb)

    @torch.no_grad()
    def forward(self, x):
        with torch.autocast(device_type=x.device.type, enabled=False):
            S = torch.stft(x.float(), self.n_fft, self.hop, self.win, self.window, return_complex=True)
            mag = S.abs()
            mel = torch.matmul((mag ** 2).transpose(1, 2), self.fb).transpose(1, 2)
            lm = torch.log(mel + 1e-6)
            lm = (lm - lm.mean((1, 2), keepdim=True)) / (lm.std((1, 2), keepdim=True) + 1e-5)
            ph = torch.angle(S)
            dt = F.pad(ph[:, :, 1:] - ph[:, :, :-1], (1, 0))
            dfq = F.pad(ph[:, 1:, :] - ph[:, :-1, :], (0, 0, 1, 0))
            feats = torch.stack([torch.cos(dt), torch.sin(dt), torch.cos(dfq), torch.sin(dfq)], 1)
            if self.conf:
                la = torch.log(mag + 1e-5)
                la = (la - la.mean((1, 2), keepdim=True)) / (la.std((1, 2), keepdim=True) + 1e-5)
                feats = feats * torch.sigmoid(la).unsqueeze(1)
        return lm.unsqueeze(1), feats


class ResBlock2d(nn.Module):
    def __init__(self, cin, cout, stride):
        super().__init__()
        self.c1 = nn.Conv2d(cin, cout, 3, stride, 1, bias=False); self.b1 = nn.BatchNorm2d(cout)
        self.c2 = nn.Conv2d(cout, cout, 3, 1, 1, bias=False); self.b2 = nn.BatchNorm2d(cout)
        self.sc = None
        if stride != (1, 1) or cin != cout:
            self.sc = nn.Sequential(nn.Conv2d(cin, cout, 1, stride, bias=False), nn.BatchNorm2d(cout))

    def forward(self, x):
        h = F.gelu(self.b1(self.c1(x)))
        h = self.b2(self.c2(h))
        return F.gelu(h + (x if self.sc is None else self.sc(x)))


class Branch(nn.Module):
    """2-D CNN -> learned frequency-attention collapse -> (B, T', d) token sequence."""

    def __init__(self, cin, d=128, ch=(32, 64, 128)):
        super().__init__()
        self.stem = nn.Sequential(nn.Conv2d(cin, ch[0], 3, (2, 1), 1, bias=False), nn.BatchNorm2d(ch[0]), nn.GELU())
        self.s1 = ResBlock2d(ch[0], ch[0], (1, 1))
        self.s2 = ResBlock2d(ch[0], ch[1], (2, 2))
        self.s3 = ResBlock2d(ch[1], ch[2], (2, 2))
        self.att = nn.Conv2d(ch[2], 1, 1)
        self.proj = nn.Conv1d(ch[2], d, 1)

    def forward(self, x):
        h = self.s3(self.s2(self.s1(self.stem(x))))
        w = torch.softmax(self.att(h), dim=2)
        h = (h * w).sum(2)
        return self.proj(h).transpose(1, 2)


def sinusoid(T, d, device):
    pos = torch.arange(T, device=device).float().unsqueeze(1)
    div = torch.exp(torch.arange(0, d, 2, device=device).float() * (-math.log(10000.0) / d))
    pe = torch.zeros(T, d, device=device)
    pe[:, 0::2] = torch.sin(pos * div); pe[:, 1::2] = torch.cos(pos * div)
    return pe.unsqueeze(0)


class StatPool(nn.Module):
    def __init__(self, d, attn=True):
        super().__init__()
        self.attn = attn
        if attn:
            self.att = nn.Sequential(nn.Linear(d, 64), nn.Tanh(), nn.Linear(64, 1))

    def forward(self, h):
        h = h.float()
        if self.attn:
            w = torch.softmax(self.att(h), dim=1)
            mu = (w * h).sum(1)
            sd = torch.sqrt(((w * h * h).sum(1) - mu ** 2).clamp(min=1e-5))
        else:
            mu, sd = h.mean(1), h.std(1)
        return torch.cat([mu, sd], -1)


def spec_augment(m):
    m = m.clone()
    B, _, M, T = m.shape
    for b in range(B):
        if random.random() < 0.5:
            f = random.randint(0, 10); f0 = random.randint(0, M - f); m[b, :, f0:f0 + f] = 0
            t = random.randint(0, 30); t0 = random.randint(0, T - t); m[b, :, :, t0:t0 + t] = 0
    return m


class SSLTokens(nn.Module):
    """Frozen pretrained WavLM-base+ (95M) -> learnable softmax-weighted sum over all 13 layers -> tokens."""

    def __init__(self, d, name="microsoft/wavlm-base-plus", ft_layers=None):
        super().__init__()
        self.ft = CFG["SSL_FT_LAYERS"] if ft_layers is None else ft_layers
        from transformers import AutoModel
        self.ssl = AutoModel.from_pretrained(CFG["SSL_NAME"])
        self.ssl.config.apply_spec_augment = False
        for p_ in self.ssl.parameters():
            p_.requires_grad = False
        if self.ft > 0:                                   # fine-tune only the top-N transformer layers
            for layer in self.ssl.encoder.layers[-self.ft:]:
                for p_ in layer.parameters():
                    p_.requires_grad = True
        self.ssl.eval()
        L, H = self.ssl.config.num_hidden_layers + 1, self.ssl.config.hidden_size
        self.lw = nn.Parameter(torch.zeros(L))
        self.ln = nn.LayerNorm(H)
        self.proj = nn.Linear(H, d)

    def train(self, mode=True):
        super().train(mode)
        self.ssl.eval()
        return self

    def forward(self, x):
        x = (x - x.mean(1, keepdim=True)) / (x.std(1, keepdim=True) + 1e-5)
        with torch.set_grad_enabled(self.training and self.ft > 0):
            hs = torch.stack(self.ssl(x, output_hidden_states=True).hidden_states, 0)
        w = torch.softmax(self.lw, 0).to(hs.dtype)
        h = (w.view(-1, 1, 1, 1) * hs).sum(0)
        return self.proj(self.ln(h.float()))


class DPXNet(nn.Module):
    """Dual-domain Phase-magnitude cross-attention network.
       magnitude branch + phase-derivative branch -> bidirectional cross-attention -> gated fusion ->
       temporal transformer -> attentive statistics pooling -> (real/spoof head, attack-aware auxiliary head)."""

    def __init__(self, n_atk, use_mag=True, use_phase=True, fusion="cross", gate=True, conf=True,
                 temporal=True, asp=True, specaug=True, d=128, mag_kind="cnn"):
        super().__init__()
        self.use_mag, self.use_phase, self.fusion, self.temporal, self.specaug, self.d = \
            use_mag, use_phase, fusion, temporal, specaug, d
        self.front = SpecFront(conf=conf)
        self.mag_kind = mag_kind
        self.mag = (SSLTokens(d) if mag_kind == "ssl" else Branch(1, d)) if use_mag else None
        self.pha = Branch(4, d) if use_phase else None
        both = use_mag and use_phase
        if both and fusion == "cross":
            self.ca_m = nn.MultiheadAttention(d, 4, dropout=0.1, batch_first=True)
            self.ca_p = nn.MultiheadAttention(d, 4, dropout=0.1, batch_first=True)
            self.ln_m, self.ln_p = nn.LayerNorm(d), nn.LayerNorm(d)
            self.gate = nn.Linear(2 * d, d) if gate else None
        if both and fusion == "concat":
            self.cat_proj = nn.Linear(2 * d, d)
        if temporal:
            layer = nn.TransformerEncoderLayer(d, 4, 2 * d, 0.1, activation="gelu", batch_first=True, norm_first=True)
            self.enc = nn.TransformerEncoder(layer, 2, enable_nested_tensor=False)
        self.pool = StatPool(d, asp)
        self.emb = nn.Sequential(nn.LayerNorm(2 * d), nn.Dropout(0.3), nn.Linear(2 * d, 128), nn.GELU())
        self.cls = nn.Linear(128, 2)
        self.aux = nn.Linear(128, n_atk)

    def forward(self, x):
        lm, ph = self.front(x)
        if self.training and self.specaug and self.mag_kind == "cnn":
            lm = spec_augment(lm)
        tm = (self.mag(x) if self.mag_kind == "ssl" else self.mag(lm)) if self.mag is not None else None
        tp = self.pha(ph) if self.pha is not None else None
        if tm is not None and tp is not None:
            if self.mag_kind == "ssl":
                tm = F.adaptive_avg_pool1d(tm.transpose(1, 2).float(), tp.size(1)).transpose(1, 2).to(tp.dtype)
            T = min(tm.size(1), tp.size(1)); tm, tp = tm[:, :T], tp[:, :T]
            if self.fusion == "cross":
                a, _ = self.ca_m(tm, tp, tp); b, _ = self.ca_p(tp, tm, tm)
                tm2, tp2 = self.ln_m(tm + a), self.ln_p(tp + b)
                if self.gate is not None:
                    g = torch.sigmoid(self.gate(torch.cat([tm2, tp2], -1)))
                    h = g * tm2 + (1 - g) * tp2
                else:
                    h = 0.5 * (tm2 + tp2)
            else:
                h = self.cat_proj(torch.cat([tm, tp], -1))
        else:
            h = tm if tm is not None else tp
        if self.temporal:
            h = self.enc(h + sinusoid(h.size(1), self.d, h.device).to(h.dtype))
        e = self.emb(self.pool(h))
        return self.cls(e), self.aux(e), e


# ---------------- baseline 1: LFCC-LCNN (classic ASVspoof baseline) ----------------
class MFM(nn.Module):
    def __init__(self, cin, cout, k, p):
        super().__init__()
        self.conv = nn.Conv2d(cin, 2 * cout, k, 1, p)
        self.cout = cout

    def forward(self, x):
        a, b = self.conv(x).chunk(2, 1)
        return torch.max(a, b)


class LFCC_LCNN(nn.Module):
    def __init__(self):
        super().__init__()
        self.lfcc = torchaudio.transforms.LFCC(sample_rate=SR, n_filter=70, n_lfcc=60,
                                               speckwargs=dict(n_fft=512, win_length=400, hop_length=160))
        self.net = nn.Sequential(
            MFM(1, 32, 5, 2), nn.MaxPool2d(2, 2),
            MFM(32, 32, 1, 0), nn.BatchNorm2d(32), MFM(32, 48, 3, 1), nn.MaxPool2d(2, 2), nn.BatchNorm2d(48),
            MFM(48, 48, 1, 0), nn.BatchNorm2d(48), MFM(48, 64, 3, 1), nn.MaxPool2d(2, 2),
            MFM(64, 64, 1, 0), nn.BatchNorm2d(64), MFM(64, 32, 3, 1), nn.BatchNorm2d(32),
            MFM(32, 32, 1, 0), nn.BatchNorm2d(32), MFM(32, 32, 3, 1), nn.MaxPool2d(2, 2))
        self.fc = nn.Sequential(nn.Dropout(0.5), nn.Linear(64, 64), nn.ReLU())
        self.cls = nn.Linear(64, 2)

    def forward(self, x):
        with torch.no_grad(), torch.autocast(device_type=x.device.type, enabled=False):
            f = self.lfcc(x.float())
            f = (f - f.mean((1, 2), keepdim=True)) / (f.std((1, 2), keepdim=True) + 1e-5)
        h = self.net(f.unsqueeze(1))
        h = torch.cat([h.mean((2, 3)), h.amax((2, 3))], 1)
        e = self.fc(h)
        return self.cls(e), None, e


# ---------------- baseline 2: RawNet2-lite (SincConv + residual 1-D CNN + GRU) ----------------
class SincConv(nn.Module):
    def __init__(self, out=64, k=251, sr=SR, min_low=50.0, min_band=50.0):
        super().__init__()
        self.k, self.sr, self.min_low, self.min_band = k, sr, min_low, min_band
        mel = np.linspace(2595 * np.log10(1 + 30 / 700), 2595 * np.log10(1 + (sr / 2 - (min_low + min_band)) / 700), out + 1)
        hz = 700 * (10 ** (mel / 2595) - 1)
        self.low = nn.Parameter(torch.tensor(hz[:-1], dtype=torch.float32).view(-1, 1))
        self.band = nn.Parameter(torch.tensor(np.diff(hz), dtype=torch.float32).view(-1, 1))
        n = (k - 1) // 2
        self.register_buffer("n_", 2 * math.pi * torch.arange(-n, 0).float().view(1, -1) / sr)
        self.register_buffer("win", 0.54 - 0.46 * torch.cos(2 * math.pi * torch.linspace(0, n - 1, n) / k).view(1, -1))

    def forward(self, x):
        with torch.autocast(device_type=x.device.type, enabled=False):     # build filters in fp32
            low = self.min_low + self.low.abs()
            high = torch.clamp(low + self.min_band + self.band.abs(), self.min_low, self.sr / 2)
            band = (high - low)[:, 0]
            l_t, h_t = torch.matmul(low, self.n_), torch.matmul(high, self.n_)
            left = ((torch.sin(h_t) - torch.sin(l_t)) / (self.n_ / 2)) * self.win
            filt = torch.cat([left, 2 * band.view(-1, 1), torch.flip(left, [1])], 1) / (2 * band[:, None])
        return F.conv1d(x.unsqueeze(1), filt.view(-1, 1, self.k), padding=self.k // 2)


class Res1d(nn.Module):
    def __init__(self, cin, cout):
        super().__init__()
        self.b1, self.c1 = nn.BatchNorm1d(cin), nn.Conv1d(cin, cout, 3, 1, 1)
        self.b2, self.c2 = nn.BatchNorm1d(cout), nn.Conv1d(cout, cout, 3, 1, 1)
        self.sc = nn.Conv1d(cin, cout, 1) if cin != cout else None
        self.pool = nn.MaxPool1d(3)

    def forward(self, x):
        h = self.c1(F.leaky_relu(self.b1(x), 0.3))
        h = self.c2(F.leaky_relu(self.b2(h), 0.3))
        return self.pool(h + (x if self.sc is None else self.sc(x)))


class RawNetLite(nn.Module):
    def __init__(self):
        super().__init__()
        self.sinc = SincConv(64, 251)
        self.bn0 = nn.BatchNorm1d(64)
        self.blocks = nn.Sequential(Res1d(64, 64), Res1d(64, 64), Res1d(64, 128), Res1d(128, 128))
        self.bn1 = nn.BatchNorm1d(128)
        self.gru = nn.GRU(128, 128, batch_first=True)
        self.fc = nn.Linear(128, 128)
        self.cls = nn.Linear(128, 2)

    def forward(self, x):
        h = F.max_pool1d(self.sinc(x).abs(), 3)
        h = F.leaky_relu(self.bn0(h), 0.3)
        h = F.leaky_relu(self.bn1(self.blocks(h)), 0.3)
        self.gru.flatten_parameters()
        o, _ = self.gru(h.transpose(1, 2).float())
        e = F.leaky_relu(self.fc(o[:, -1]), 0.3)
        return self.cls(e), None, e


PROPOSED = "Proposed (DPX-Net)"
SSL_KW = dict(mag_kind="ssl")


def _spec(kw, aux=True, aug=True):
    uses_ssl = kw.get("mag_kind") == "ssl" and kw.get("use_mag", True)
    return dict(kind="proposed", kw=kw, aux=aux, aug=aug, epochs=CFG["SSL_EPOCHS"] if uses_ssl else CFG["EPOCHS"])


# candidate designs for the VALIDATION-ONLY design search (never looks at test data)
CANDIDATES = {
    "full (temporal + phase-conf + aug)": (dict(SSL_KW), True, True),
    "no temporal": (dict(SSL_KW, temporal=False), True, True),
    "no temporal, no phase-conf": (dict(SSL_KW, temporal=False, conf=False), True, True),
    "no temporal, no aug": (dict(SSL_KW, temporal=False), True, False),
    "no temporal, no phase-conf, no aug": (dict(SSL_KW, temporal=False, conf=False), True, False),
}


def select_design():
    print("\n" + "=" * 100 + "\nDESIGN SEARCH (validation EER only, seed %d, test sets untouched)\n" % CFG["SEL_SEED"] + "=" * 100)
    scores = {}
    for cname, (kw, aux, aug) in CANDIDATES.items():
        v = []
        for DS_, SUB_ in DATASETS.items():
            print(f"\n  candidate [{cname}] on {DS_.split(':')[0]}")
            sp_ = make_split(SUB_, CFG["SEL_SEED"])
            m_, h_, _ = train_model(cname, _spec(kw, aux, aug), CFG["SEL_SEED"], sp_)
            v.append(min(x["val_eer"] for x in h_))
            del m_; gc.collect()
            if DEV.type == "cuda":
                torch.cuda.empty_cache()
        scores[cname] = float(np.mean(v))
        print(f"  -> mean validation EER over datasets: {scores[cname]:.4f}")
    ncomp = lambda c: int(CANDIDATES[c][0].get("temporal", True)) + int(CANDIDATES[c][0].get("conf", True)) + int(CANDIDATES[c][2])
    best = sorted(scores, key=lambda c: (round(scores[c], 3), ncomp(c)))[0]      # ties -> simpler design
    print("\nSELECTED FINAL DESIGN:", best)
    with open(os.path.join(CFG["OUT_DIR"], "design_search.json"), "w") as fh:
        json.dump(dict(scores=scores, selected=best), fh, indent=1)
    return CANDIDATES[best]


def make_zoo(final):
    """Two separate zoos: the proposed model (final design) and the fixed baselines (trained in their own stage)."""
    global MODEL_ZOO, PROPOSED_ZOO, BASELINE_ZOO, BASELINES
    kw0, aux0, aug0 = final
    PROPOSED_ZOO = {PROPOSED: _spec(kw0, aux0, aug0)}
    BASELINE_ZOO = {}
    if CFG["RUN_BASELINES"]:
        BASELINE_ZOO["Baseline: WavLM-LW + attn-pool"] = _spec(dict(mag_kind="ssl", use_phase=False, temporal=False, specaug=False), aux=False)
        BASELINE_ZOO["Baseline: LFCC-LCNN"] = dict(kind="lcnn", kw={}, aux=False, aug=True)
        BASELINE_ZOO["Baseline: RawNet2-lite"] = dict(kind="rawnet", kw={}, aux=False, aug=True)
    MODEL_ZOO = {**PROPOSED_ZOO, **BASELINE_ZOO}
    BASELINES = list(BASELINE_ZOO)
    print("\nPROPOSED:", *PROPOSED_ZOO.keys(), sep="\n  ")
    print("BASELINES (separate stage):", *BASELINE_ZOO.keys(), sep="\n  ")


def build_model(spec):
    if spec["kind"] == "proposed":
        return DPXNet(N_ATK, **spec["kw"])
    return LFCC_LCNN() if spec["kind"] == "lcnn" else RawNetLite()


# =============================================================================
# 4. TRAINING / EVALUATION
# =============================================================================
def augment_wave(x):
    B, dev = x.size(0), x.device
    x = x * 10 ** ((torch.rand(B, 1, device=dev) * 12 - 6) / 20)                     # gain +-6 dB
    snr = torch.rand(B, 1, device=dev) * 25 + 15                                     # additive noise, SNR 15-40 dB
    p = x.pow(2).mean(1, keepdim=True) + 1e-8
    x = x + (torch.rand(B, 1, device=dev) < 0.5).float() * torch.randn_like(x) * torch.sqrt(p / 10 ** (snr / 10))
    sel = torch.rand(B, device=dev) < 0.3                                            # random band-limiting
    if sel.any():
        X = torch.fft.rfft(x[sel], dim=1)
        nb = X.size(1)
        cut = (torch.rand(int(sel.sum()), 1, device=dev) * 0.45 + 0.45) * nb
        X = X * (torch.arange(nb, device=dev)[None, :] < cut).float()
        x[sel] = torch.fft.irfft(X, n=x.size(1), dim=1)
    return x


def eer_from_scores(y, s):
    fpr, tpr, thr = roc_curve(y, s)
    fnr = 1 - tpr
    i = int(np.nanargmin(np.abs(fnr - fpr)))
    return float((fpr[i] + fnr[i]) / 2), float(thr[i])


def ece_score(y, p, n_bins=15):
    bins = np.linspace(0, 1, n_bins + 1)
    conf = np.where(p >= 0.5, p, 1 - p)
    pred = (p >= 0.5).astype(int)
    acc = (pred == y).astype(float)
    e = 0.0
    for lo, hi in zip(bins[:-1], bins[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            e += m.mean() * abs(acc[m].mean() - conf[m].mean())
    return float(e)


def fit_temperature(z, y):
    T = torch.ones(1, requires_grad=True)
    opt = torch.optim.LBFGS([T], lr=0.1, max_iter=100)
    zt, yt = torch.tensor(z, dtype=torch.float32), torch.tensor(y, dtype=torch.float32)

    def closure():
        opt.zero_grad()
        loss = F.binary_cross_entropy_with_logits(zt / T.clamp(min=0.05), yt)
        loss.backward()
        return loss
    try:
        opt.step(closure)
    except Exception:
        return 1.0
    return float(T.detach().clamp(min=0.05))


METRICS = ["Acc", "BalAcc", "Precision", "Recall", "Specificity", "F1", "MCC", "Kappa", "AUC", "EER", "ECE", "ECE_TS"]
LOWER_BETTER = {"EER", "ECE", "ECE_TS"}


def compute_metrics(y, p, thr, p_ts=None):
    y = np.asarray(y); p = np.asarray(p)
    if len(np.unique(y)) < 2:
        return {m: np.nan for m in METRICS}
    yh = (p >= thr).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, yh, labels=[0, 1]).ravel()
    eer, _ = eer_from_scores(y, p)
    return dict(Acc=accuracy_score(y, yh), BalAcc=balanced_accuracy_score(y, yh),
                Precision=precision_score(y, yh, zero_division=0), Recall=recall_score(y, yh, zero_division=0),
                Specificity=tn / max(tn + fp, 1), F1=f1_score(y, yh, zero_division=0),
                MCC=matthews_corrcoef(y, yh), Kappa=cohen_kappa_score(y, yh), AUC=roc_auc_score(y, p), EER=eer,
                ECE=ece_score(y, p), ECE_TS=ece_score(y, p_ts if p_ts is not None else p))


@torch.no_grad()
def predict(model, loader, want_emb=False, perturb=None):
    model.eval()
    zs, ys, ids, embs, losses = [], [], [], [], []
    for x, y, a, i in loader:
        x = x.to(DEV, non_blocking=True)
        if perturb is not None:
            x = perturb(x)
        with torch.autocast(device_type=DEV.type, dtype=torch.float16, enabled=USE_AMP):
            lg, _, e = model(x)
        lg = lg.float().cpu()
        losses.append(F.cross_entropy(lg, y, reduction="sum").item())
        zs.append((lg[:, 1] - lg[:, 0]).numpy()); ys.append(y.numpy()); ids.append(i.numpy())
        if want_emb:
            embs.append(e.float().cpu().numpy())
    z, y, ids = np.concatenate(zs), np.concatenate(ys), np.concatenate(ids)
    return dict(z=z, p=1 / (1 + np.exp(-z)), y=y, ids=ids, loss=sum(losses) / len(y),
                emb=np.concatenate(embs) if want_emb else None)


def train_model(name, spec, seed, split):
    tr_idx, va_idx, _ = split
    g = make_generator(seed)
    tl = torch.utils.data.DataLoader(WavDS(tr_idx, True), batch_size=CFG["BATCH"], shuffle=True, drop_last=True,
                                     num_workers=0, worker_init_fn=seed_worker, generator=g, pin_memory=USE_AMP)
    vl = torch.utils.data.DataLoader(WavDS(va_idx, False), batch_size=64, shuffle=False, num_workers=0)
    EP = spec.get("epochs", CFG["EPOCHS"])
    set_seed(seed)                                         # fresh, reproducible initialisation per model
    model = build_model(spec).to(DEV)
    nparams = sum(p.numel() for p in model.parameters() if p.requires_grad)
    ytr = META.label.values[tr_idx]
    cw = torch.tensor(len(ytr) / (2 * np.bincount(ytr, minlength=2)), dtype=torch.float32, device=DEV)
    ssl_p = [q for n_, q in model.named_parameters() if q.requires_grad and ".ssl." in n_]
    oth_p = [q for n_, q in model.named_parameters() if q.requires_grad and ".ssl." not in n_]
    groups = [dict(params=oth_p, lr=CFG["LR"])] + ([dict(params=ssl_p, lr=CFG["SSL_LR"])] if ssl_p else [])
    opt = torch.optim.AdamW(groups, weight_decay=CFG["WD"])
    ema = torch.optim.swa_utils.AveragedModel(model, multi_avg_fn=torch.optim.swa_utils.get_ema_multi_avg_fn(CFG["EMA_DECAY"]), use_buffers=True)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=[g_["lr"] for g_ in opt.param_groups], total_steps=EP * len(tl), pct_start=0.15)
    scaler = torch.amp.GradScaler("cuda", enabled=USE_AMP)
    best, best_state, bad, hist = (9, 9), None, 0, []
    t0 = time.time()
    for ep in range(1, EP + 1):
        model.train()
        tot, n = 0.0, 0
        for x, y, a, _ in tl:
            x, y, a = x.to(DEV, non_blocking=True), y.to(DEV), a.to(DEV)
            if spec["aug"]:
                x = augment_wave(x)
            with torch.autocast(device_type=DEV.type, dtype=torch.float16, enabled=USE_AMP):
                lg, ax, _ = model(x)
                loss = F.cross_entropy(lg.float(), y, weight=cw)
                if spec["aux"] and ax is not None:
                    loss = loss + CFG["AUX_W"] * F.cross_entropy(ax.float(), a)
            opt.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            nn.utils.clip_grad_norm_(model.parameters(), CFG["GRAD_CLIP"])
            scaler.step(opt); scaler.update(); sched.step(); ema.update_parameters(model)
            tot += loss.item() * len(y); n += len(y)
        vp = predict(ema.module, vl)               # validation / checkpointing uses the EMA weights
        veer, _ = eer_from_scores(vp["y"], vp["p"])
        vauc = roc_auc_score(vp["y"], vp["p"])
        hist.append(dict(epoch=ep, train_loss=tot / n, val_loss=vp["loss"], val_eer=veer, val_auc=vauc))
        key = (veer, vp["loss"])
        flag = ""
        if key < best:
            best, bad = key, 0
            best_state = {k: v.detach().cpu().clone() for k, v in ema.module.state_dict().items()}
            flag = " *"
        else:
            bad += 1
        print(f"      ep{ep:02d} loss {tot/n:.4f} | val loss {vp['loss']:.4f} EER {veer:.4f} AUC {vauc:.4f}{flag}")
        if bad >= CFG["PATIENCE"]:
            print("      early stop")
            break
    model.load_state_dict(best_state)
    print(f"      trained in {time.time()-t0:.0f}s | params {nparams/1e6:.2f}M | best val EER {best[0]:.4f}")
    return model, hist, nparams


# =============================================================================
# 5. MAIN EXPERIMENT LOOP  (seeds x models)
# =============================================================================
FINAL = select_design() if CFG["RUN_DESIGN_SEARCH"] else CANDIDATES[next(iter(CANDIDATES))]
make_zoo(FINAL)


def pert_noise(snr_db):
    def f(x):
        g = torch.Generator(device=x.device); g.manual_seed(123)
        pw = x.pow(2).mean(1, keepdim=True) + 1e-8
        return x + torch.randn(x.shape, device=x.device, generator=g) * torch.sqrt(pw / 10 ** (snr_db / 10))
    return f


def pert_lowpass(cut_hz):
    def f(x):
        X = torch.fft.rfft(x, dim=1)
        X[:, int(X.size(1) * cut_hz / (SR / 2)):] = 0
        return torch.fft.irfft(X, n=x.size(1), dim=1)
    return f


ROBUST = {"Robust: noise 10 dB SNR": pert_noise(10), "Robust: low-pass 4 kHz": pert_lowpass(4000)}
CROSS_IDX = {d_: np.random.RandomState(0).choice(sub_.index.values, min(CFG["CROSS_MAX"], len(sub_)), replace=False)
             for d_, sub_ in DATASETS.items()}
SUBSETS = {"Combined": None}
ROWS, PREDS, HIST, NPAR = [], {}, {}, {}
T_START = time.time()


def run_stage(stage, zoo):
    """Train + evaluate every model of `zoo` on every dataset x seed (identical speaker-disjoint splits in every stage)."""
    for DS, SUB in DATASETS.items():
        print("\n" + "@" * 100 + f"\n@ [{stage}] {DS}\n" + "@" * 100)
        for seed in CFG["SEEDS"]:
            print("\n" + "#" * 90 + f"\n# [{stage}] {DS.split(':')[0]} | SEED {seed}\n" + "#" * 90)
            set_seed(seed)
            split = make_split(SUB, seed)
            for nm, ix in zip(["train", "val", "test"], split):
                c = np.bincount(META.label.values[ix], minlength=2)
                print(f"   {nm:5s}: {len(ix):5d} clips | bona fide {c[0]:5d} | spoof {c[1]:5d} | speakers {len(set(META.spk.values[ix]))}")
            vl = torch.utils.data.DataLoader(WavDS(split[1], False), batch_size=64, shuffle=False)
            tel = torch.utils.data.DataLoader(WavDS(split[2], False), batch_size=64, shuffle=False)
            for name, spec in zoo.items():
                print(f"\n   >>> [{stage}] [{DS.split(':')[0]}] [{name}] seed {seed}   (elapsed {(time.time()-T_START)/60:.1f} min)")
                model, hist, npar = train_model(name, spec, seed, split)
                HIST[(DS, name, seed)], NPAR[name] = hist, npar
                pv = predict(model, vl)
                pt = predict(model, tel, want_emb=(name == PROPOSED and seed == CFG["SEEDS"][0]))
                _, thr = eer_from_scores(pv["y"], pv["p"])              # operating point fixed on validation (EER threshold)
                T = fit_temperature(pv["z"], pv["y"])                   # temperature scaling fitted on validation
                pt["p_ts"] = 1 / (1 + np.exp(-pt["z"] / T))
                pt["thr"], pt["T"] = thr, T
                if stage == "PROPOSED" and name == PROPOSED:      # trained weights for the VoxVerdict website
                    torch.save(dict(
                        state={k: v.cpu() for k, v in model.state_dict().items()},
                        spec=spec, n_atk=N_ATK, attacks=ATTACKS, thr=float(thr), T=float(T),
                        sr=SR, crop=CROP, store=STORE, ds=DS, seed=seed),
                        os.path.join(CFG["OUT_DIR"], f"dpxnet_{DS.split(':')[0]}_seed{seed}.pt"))
                    print(f"      saved weights -> dpxnet_{DS.split(':')[0]}_seed{seed}.pt")
                PREDS[(DS, name, seed)] = pt
                for sname, src in SUBSETS.items():
                    met = compute_metrics(pt["y"], pt["p"], thr, pt["p_ts"])
                    ROWS.append(dict(Dataset=DS, Stage=stage, Model=name, Seed=seed, Subset=sname, **met))
                r = ROWS[-1]
                print(f"      TEST  EER {r['EER']:.4f} | AUC {r['AUC']:.4f} | F1 {r['F1']:.4f} | MCC {r['MCC']:.4f} | "
                      f"Recall {r['Recall']:.4f} | Spec {r['Specificity']:.4f} | ECE {r['ECE']:.4f}")
                if name == PROPOSED:
                    print(classification_report(pt["y"], (pt["p"] >= thr).astype(int), target_names=["bona fide", "spoof"], digits=4))
                # ---- robustness (same threshold) and cross-dataset generalisation (train here -> test on the other dataset)
                for rn, fn in ROBUST.items():
                    pr = predict(model, tel, perturb=fn)
                    ROWS.append(dict(Dataset=DS, Stage=stage, Model=name, Seed=seed, Subset=rn,
                                     **compute_metrics(pr["y"], pr["p"], thr, 1 / (1 + np.exp(-pr["z"] / T)))))
                for DS2 in DATASETS:
                    if DS2 == DS:
                        continue
                    cl = torch.utils.data.DataLoader(WavDS(CROSS_IDX[DS2], False), batch_size=64, shuffle=False)
                    pc = predict(model, cl)
                    ROWS.append(dict(Dataset=DS, Stage=stage, Model=name, Seed=seed, Subset=f"Cross-dataset: tested on {DS2.split(':')[0]}",
                                     **compute_metrics(pc["y"], pc["p"], thr, 1 / (1 + np.exp(-pc["z"] / T)))))
                del model; gc.collect()
                if DEV.type == "cuda":
                    torch.cuda.empty_cache()


# ---- STAGE 1: proposed model  |  STAGE 2: baselines (separate loop, same splits / seeds / metrics) ----
run_stage("PROPOSED", PROPOSED_ZOO)
if BASELINE_ZOO:
    run_stage("BASELINES", BASELINE_ZOO)
print(f"\nAll runs finished in {(time.time()-T_START)/60:.1f} min")

# =============================================================================
# 6. RESULT TABLES
# =============================================================================
RES_ALL = pd.DataFrame(ROWS)
RES_ALL.to_csv(os.path.join(CFG["OUT_DIR"], "all_results_per_seed_both_datasets.csv"), index=False)
RES_ALL[RES_ALL.Stage == "PROPOSED"].to_csv(os.path.join(CFG["OUT_DIR"], "proposed_results_per_seed.csv"), index=False)
RES_ALL[RES_ALL.Stage == "BASELINES"].to_csv(os.path.join(CFG["OUT_DIR"], "baselines_results_per_seed.csv"), index=False)
PREDS_ALL, HIST_ALL = PREDS, HIST
for DS in DATASETS:
    ODIR = os.path.join(CFG["OUT_DIR"], DS.split(":")[0]); os.makedirs(ODIR, exist_ok=True)
    PREDS = {(m, sd): v for (d, m, sd), v in PREDS_ALL.items() if d == DS}
    HIST = {(m, sd): v for (d, m, sd), v in HIST_ALL.items() if d == DS}
    RES = RES_ALL[RES_ALL.Dataset == DS].reset_index(drop=True)
    print("\n" + "@" * 110 + f"\n@ RESULTS: {DS}\n" + "@" * 110)
    pd.set_option("display.width", 250, "display.max_columns", 50, "display.max_colwidth", 60)


    def mean_std_table(df, models):
        out = []
        for m in models:
            d = df[df.Model == m]
            row = {"Model": m}
            for k in METRICS:
                row[k] = f"{d[k].mean():.4f} ± {d[k].std(ddof=1):.4f}" if len(d) > 1 else f"{d[k].mean():.4f}"
            out.append(row)
        return pd.DataFrame(out).set_index("Model")


    def banner(t):
        print("\n" + "=" * 110 + f"\n{t}\n" + "=" * 110)


    for sname in RES.Subset.unique():
        sub = RES[RES.Subset == sname]
        banner(f"DATASET: {sname}\n(i-a) PROPOSED MODEL: PER-SEED RESULTS  [positive class = spoof; threshold = EER point on validation]")
        display(sub[sub.Model == PROPOSED].drop(columns=["Model", "Subset", "Stage"]).set_index("Seed").round(4))
        banner(f"DATASET: {sname}\n(i-b) BASELINES (separate stage): PER-SEED RESULTS")
        for m in BASELINES:
            print(f"\n--- {m}")
            display(sub[sub.Model == m].drop(columns=["Model", "Subset", "Stage"]).set_index("Seed").round(4))
        banner(f"DATASET: {sname}\n(ii-a) PROPOSED MODEL: MEAN ± STD ACROSS {len(CFG['SEEDS'])} SEEDS  (sample std, ddof=1)")
        display(mean_std_table(sub, [PROPOSED]))
        if BASELINES:
            banner(f"DATASET: {sname}\n(ii-b) BASELINES: MEAN ± STD ACROSS {len(CFG['SEEDS'])} SEEDS")
            display(mean_std_table(sub, BASELINES))
            banner(f"DATASET: {sname}\n(ii-c) SIDE-BY-SIDE: PROPOSED vs BASELINES (mean ± std)")
            display(mean_std_table(sub, [PROPOSED] + BASELINES))

    comb = RES[RES.Subset == "Combined"]
    banner("SUMMARY TABLE  (Combined test set, proposed + baselines, mean ± std)")
    SUMMARY = mean_std_table(comb, list(MODEL_ZOO))
    SUMMARY.insert(0, "Params(M)", [f"{NPAR[m]/1e6:.2f}" for m in SUMMARY.index])
    display(SUMMARY)
    SUMMARY.to_csv(os.path.join(ODIR, "summary_table.csv"))
    SUMMARY.loc[[PROPOSED]].to_csv(os.path.join(ODIR, "summary_proposed.csv"))
    if BASELINES:
        SUMMARY.loc[BASELINES].to_csv(os.path.join(ODIR, "summary_baselines.csv"))

    # ---- honest "does the proposed model win?" audit (nothing is hard-coded) -----------------------------------
    banner("AUDIT: does the proposed model beat every baseline?  (Combined test set, mean over seeds)")
    audit = []
    pm = comb[comb.Model == PROPOSED].set_index("Seed")
    for m in [x for x in MODEL_ZOO if x != PROPOSED]:
        om = comb[comb.Model == m].set_index("Seed")
        row = {"Competitor": m}
        nwin = 0
        for k in ["EER", "AUC", "F1", "MCC", "Kappa", "Recall", "Specificity", "ECE"]:
            better = (pm[k].mean() < om[k].mean()) if k in LOWER_BETTER else (pm[k].mean() > om[k].mean())
            seeds_better = int(((pm[k] < om[k]) if k in LOWER_BETTER else (pm[k] > om[k])).sum())
            row[k] = ("WIN " if better else "LOSS") + f" ({seeds_better}/{len(pm)})"
            nwin += int(better)
        row["wins"] = f"{nwin}/8"
        audit.append(row)
    AUD = pd.DataFrame(audit).set_index("Competitor")
    display(AUD)
    AUD.to_csv(os.path.join(ODIR, "win_audit.csv"))
    print("Cell format: WIN/LOSS on the seed-mean, (k/n) = number of seeds where the proposed model is strictly better.\n"
          "If any LOSS appears, report it as is; do not tune on the test set. Use val-set tuning / more epochs / more data instead.")

    banner("GENERALISATION & ROBUSTNESS: mean ± std over seeds (thresholds fixed on in-domain validation)")
    _sets = list(RES.Subset.unique())
    for _k in ["EER", "AUC"]:
        _tab = pd.DataFrame({sn: {m: f"{g[_k].mean():.4f} ± {g[_k].std(ddof=1):.4f}" for m, g in RES[RES.Subset == sn].groupby("Model")} for sn in _sets})
        print(f"\n{_k}"); display(_tab.loc[[m for m in MODEL_ZOO if m in _tab.index]])
        _tab.to_csv(os.path.join(ODIR, f"generalisation_{_k}.csv"))
    _ov = RES.groupby("Model").EER.mean().reindex(list(MODEL_ZOO)).sort_values()
    print("\nMean EER averaged over ALL evaluation sets (in-domain + robustness + cross-dataset; lower is better):")
    display(_ov.round(4).to_frame("mean EER (all sets)"))
    from scipy import stats
    _rows = []
    for _m in [x for x in MODEL_ZOO if x != PROPOSED]:
        _a = comb[comb.Model == PROPOSED].sort_values("Seed").EER.values
        _b = comb[comb.Model == _m].sort_values("Seed").EER.values
        _p = stats.ttest_rel(_a, _b).pvalue if len(_a) >= 3 else np.nan
        _rows.append(dict(Competitor=_m, mean_dEER=round(float(np.mean(_a - _b)), 4), paired_t_p=round(float(_p), 4)))
    banner("PAIRED t-TEST on in-domain EER across seeds (negative dEER = proposed better; p<0.05 = significant)")
    display(pd.DataFrame(_rows).set_index("Competitor"))

    # ---- per-attack and per-source breakdown ------------------------------------------------------------------
    banner("PER-ATTACK RECALL and PER-REAL-SOURCE SPECIFICITY  (test sets pooled per seed, mean ± std over seeds)")
    pa_rows = []
    for (m, seed), pt in PREDS.items():
        if m != PROPOSED and m not in BASELINES:
            continue
        tm = META.iloc[pt["ids"]]
        yh = (pt["p"] >= pt["thr"]).astype(int)
        for a in ATTACKS[1:]:
            k = (tm.attack.values == a)
            if k.sum() >= 5:
                pa_rows.append(dict(Model=m, Seed=seed, Group=f"attack: {a}", Value=yh[k].mean(), n=int(k.sum())))
        for s in REAL_SOURCES:
            k = (tm.source.values == s) & (tm.label.values == 0)   # FIX: only genuine clips (D2 'CSALT' also holds the fakes)
            if k.sum() >= 5:
                pa_rows.append(dict(Model=m, Seed=seed, Group=f"real: {s}", Value=1 - yh[k].mean(), n=int(k.sum())))
    PA = pd.DataFrame(pa_rows)
    if len(PA):
        pivot = PA.groupby(["Group", "Model"]).Value.agg(["mean", "std"]).round(4)
        pivot["fmt"] = pivot["mean"].map("{:.4f}".format) + " ± " + pivot["std"].fillna(0).map("{:.4f}".format)
        tbl = pivot["fmt"].unstack("Model")
        display(tbl)
        tbl.to_csv(os.path.join(ODIR, "per_attack_per_source.csv"))

    # =============================================================================
    # 7. FIGURES
    # =============================================================================
    def savefig(name):
        plt.tight_layout()
        plt.savefig(os.path.join(ODIR, name), dpi=160)
        plt.show()


    COL = plt.rcParams["axes.prop_cycle"].by_key()["color"]
    show_models = [PROPOSED] + BASELINES

    # (1) ROC and DET (mean ± std across seeds)
    fig, ax = plt.subplots(1, 2, figsize=(14, 5.5))
    grid = np.linspace(0, 1, 501)
    for ci, m in enumerate(show_models):
        tprs, fnrs = [], []
        for seed in CFG["SEEDS"]:
            pt = PREDS[(m, seed)]
            fpr, tpr, _ = roc_curve(pt["y"], pt["p"])
            tprs.append(np.interp(grid, fpr, tpr)); fnrs.append(1 - np.interp(grid, fpr, tpr))
        mt, st = np.mean(tprs, 0), np.std(tprs, 0)
        auc = comb[comb.Model == m].AUC.mean()
        ax[0].plot(grid, mt, color=COL[ci], lw=2.2 if m == PROPOSED else 1.4, label=f"{m} (AUC={auc:.4f})")
        ax[0].fill_between(grid, mt - st, np.minimum(mt + st, 1), color=COL[ci], alpha=.15)
        ax[1].plot(np.clip(grid, 1e-3, 1), np.clip(np.mean(fnrs, 0), 1e-3, 1), color=COL[ci], lw=2.2 if m == PROPOSED else 1.4, label=m)
    ax[0].plot([0, 1], [0, 1], "k--", lw=.8); ax[0].set_xlabel("False positive rate"); ax[0].set_ylabel("True positive rate")
    ax[0].set_title("ROC (mean ± std over seeds)"); ax[0].legend(loc="lower right", fontsize=8)
    ax[1].set_xscale("log"); ax[1].set_yscale("log"); ax[1].set_xlabel("False alarm rate"); ax[1].set_ylabel("Miss rate")
    ax[1].set_title("DET curve (mean over seeds)"); ax[1].legend(fontsize=8); ax[1].grid(alpha=.3, which="both")
    savefig("fig_roc_det.png")

    # (2) Reliability diagrams (pooled over seeds)
    fig, ax = plt.subplots(1, 2, figsize=(12, 5))
    for k, (key, ttl) in enumerate([("p", "raw probabilities"), ("p_ts", "after temperature scaling (fit on val)")]):
        for ci, m in enumerate([PROPOSED] + BASELINES):
            y = np.concatenate([PREDS[(m, s)]["y"] for s in CFG["SEEDS"]])
            p = np.concatenate([PREDS[(m, s)][key] for s in CFG["SEEDS"]])
            bins = np.linspace(0, 1, 11); mid, fr = [], []
            for lo, hi in zip(bins[:-1], bins[1:]):
                mk = (p > lo) & (p <= hi) if lo > 0 else (p >= lo) & (p <= hi)
                if mk.sum() >= 5:
                    mid.append(p[mk].mean()); fr.append(y[mk].mean())
            ax[k].plot(mid, fr, "o-", color=COL[ci], label=m, lw=2 if m == PROPOSED else 1.2)
        ax[k].plot([0, 1], [0, 1], "k--"); ax[k].set_title(f"Reliability: {ttl}")
        ax[k].set_xlabel("Predicted P(spoof)"); ax[k].set_ylabel("Observed spoof fraction"); ax[k].legend(fontsize=8)
    savefig("fig_reliability.png")

    # (3) Confusion matrix (proposed, summed over seeds) + score distributions
    fig, ax = plt.subplots(1, 2, figsize=(12, 4.8))
    cm = sum(confusion_matrix(PREDS[(PROPOSED, s)]["y"], (PREDS[(PROPOSED, s)]["p"] >= PREDS[(PROPOSED, s)]["thr"]).astype(int), labels=[0, 1])
             for s in CFG["SEEDS"])
    cmn = cm / cm.sum(1, keepdims=True)
    ax[0].imshow(cmn, cmap="Blues", vmin=0, vmax=1)
    for i in range(2):
        for j in range(2):
            ax[0].text(j, i, f"{cm[i, j]}\n({100*cmn[i, j]:.1f}%)", ha="center", va="center", color="white" if cmn[i, j] > .5 else "black")
    ax[0].set_xticks([0, 1]); ax[0].set_yticks([0, 1]); ax[0].set_xticklabels(["bona fide", "spoof"]); ax[0].set_yticklabels(["bona fide", "spoof"])
    ax[0].set_xlabel("Predicted"); ax[0].set_ylabel("True"); ax[0].set_title(f"{PROPOSED}: confusion matrix (test, {len(CFG['SEEDS'])} seeds summed)")
    yy = np.concatenate([PREDS[(PROPOSED, s)]["y"] for s in CFG["SEEDS"]]); pp = np.concatenate([PREDS[(PROPOSED, s)]["p"] for s in CFG["SEEDS"]])
    ax[1].hist(pp[yy == 0], bins=40, alpha=.65, color="tab:green", label="bona fide"); ax[1].hist(pp[yy == 1], bins=40, alpha=.65, color="tab:red", label="spoof")
    ax[1].set_yscale("log"); ax[1].set_title("Score distribution (proposed)"); ax[1].set_xlabel("P(spoof)"); ax[1].legend()
    savefig("fig_confusion_scores.png")

    # (4) Training curves of the proposed model
    fig, ax = plt.subplots(1, 3, figsize=(16, 4.2))
    for ci, seed in enumerate(CFG["SEEDS"]):
        h = pd.DataFrame(HIST[(PROPOSED, seed)])
        ax[0].plot(h.epoch, h.train_loss, color=COL[ci], label=f"train s{seed}"); ax[0].plot(h.epoch, h.val_loss, "--", color=COL[ci], label=f"val s{seed}")
        ax[1].plot(h.epoch, h.val_eer, color=COL[ci], label=f"seed {seed}"); ax[2].plot(h.epoch, h.val_auc, color=COL[ci], label=f"seed {seed}")
    ax[0].set_title("Loss"); ax[1].set_title("Validation EER"); ax[2].set_title("Validation AUC")
    for a_ in ax: a_.set_xlabel("epoch"); a_.legend(fontsize=7)
    savefig("fig_training_curves.png")

    # (5) Proposed-vs-baselines bar chart
    def barplot(models, metrics, title, fname):
        fig, ax = plt.subplots(1, len(metrics), figsize=(5.2 * len(metrics), max(4.5, 0.42 * len(models) + 2)))
        ax = np.atleast_1d(ax)
        for a_, k in zip(ax, metrics):
            mu = [comb[comb.Model == m][k].mean() for m in models]; sd = [comb[comb.Model == m][k].std(ddof=1) for m in models]
            cols = ["tab:red" if m == PROPOSED else "tab:blue" for m in models]
            a_.barh(range(len(models)), mu, xerr=np.nan_to_num(sd), color=cols, alpha=.85)
            a_.set_yticks(range(len(models))); a_.set_yticklabels(models if a_ is ax[0] else [""] * len(models), fontsize=8)
            a_.invert_yaxis(); a_.set_title(f"{k} ({'lower' if k in LOWER_BETTER else 'higher'} is better)"); a_.grid(alpha=.3, axis="x")
        plt.suptitle(title); savefig(fname)


    barplot([PROPOSED] + BASELINES, ["EER", "AUC", "F1", "MCC"], "Proposed vs baselines (test, mean ± std over seeds)", "fig_baselines.png")

    # (6) per-attack recall
    if len(PA):
        g = PA[PA.Group.str.startswith("attack")].groupby(["Group", "Model"]).Value.mean().unstack("Model")
        ax_ = g.plot.bar(figsize=(max(8, 1.2 * len(g)), 4.5), rot=30)
        ax_.set_ylabel("Detection rate (recall) at val-EER threshold"); ax_.set_title("Per-attack detection rate (test, mean over seeds)")
        savefig("fig_per_attack.png")

    # (7) t-SNE of proposed embeddings
    pt0 = PREDS[(PROPOSED, CFG["SEEDS"][0])]
    if pt0["emb"] is not None and len(pt0["emb"]) > 30:
        n = min(1500, len(pt0["emb"]))
        sel = np.random.RandomState(0).choice(len(pt0["emb"]), n, replace=False)
        z2 = TSNE(2, perplexity=min(30, n // 4), init="pca", random_state=0).fit_transform(pt0["emb"][sel])
        tm = META.iloc[pt0["ids"][sel]]
        fig, ax = plt.subplots(1, 2, figsize=(14, 5.5))
        for lab, c, nm_ in [(0, "tab:green", "bona fide"), (1, "tab:red", "spoof")]:
            k = tm.label.values == lab; ax[0].scatter(z2[k, 0], z2[k, 1], s=6, c=c, alpha=.6, label=nm_)
        ax[0].legend(); ax[0].set_title("t-SNE of proposed embeddings (test): class")
        for ci, a in enumerate(ATTACKS):
            k = tm.attack.values == a
            if k.any():
                ax[1].scatter(z2[k, 0], z2[k, 1], s=6, alpha=.6, label=a, color=COL[ci % len(COL)])
        ax[1].legend(fontsize=7, markerscale=2); ax[1].set_title("t-SNE: bona fide / attack type")
        savefig("fig_tsne.png")

banner("DONE")
print(f"All tables (CSV) and figures (PNG) are saved in: {CFG['OUT_DIR']}  (sub-folders D1 / D2)")
