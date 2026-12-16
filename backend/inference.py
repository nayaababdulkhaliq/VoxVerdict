import hashlib
import os


class ModelUnavailable(Exception):
    pass


class ClipTooShort(Exception):
    pass


def demo_mode():
    return os.environ.get("DEMO_MODE", "0") == "1"


def predict(path):
    """Return {"verdict", "confidence", "demo"}.

    DEMO MODE returns a placeholder derived from the file hash. It is NOT a real
    detection and must be switched off (DEMO_MODE=0) before any real demo.
    """
    if demo_mode():
        h = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        d = h.digest()
        verdict = "ai_generated" if d[0] % 2 else "genuine"
        confidence = round(0.60 + (d[1] / 255) * 0.38, 4)
        return {"verdict": verdict, "confidence": confidence, "demo": True}

    # Real model goes here later: load audio (16 kHz mono), reject < 1 s (ClipTooShort),
    # run DPX-Net, apply threshold + temperature scaling.
    raise ModelUnavailable("The detection model is not available yet.")