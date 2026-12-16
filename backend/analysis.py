import os
import tempfile

from flask import Blueprint, current_app, g, jsonify, request

from auth import login_required, user_from_request
from extensions import db, limiter
from models import Analysis
import inference

bp = Blueprint("analysis", __name__, url_prefix="/api/v1")

ALLOWED = {"wav", "mp3", "flac", "ogg", "m4a", "webm"}
MAX_BYTES = 25 * 1024 * 1024


@bp.post("/analyze")
@limiter.limit("30 per hour")
def analyze():
    f = request.files.get("audio")
    if not f or not f.filename:
        return jsonify(error="Please choose or record an audio file."), 400

    name = os.path.basename(f.filename)[:255]
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in ALLOWED:
        return jsonify(error="Unsupported format. Use WAV, MP3, FLAC, OGG, M4A or WebM."), 415

    f.stream.seek(0, os.SEEK_END)
    size = f.stream.tell()
    f.stream.seek(0)
    if size == 0:
        return jsonify(error="The file is empty."), 400
    if size > MAX_BYTES:
        return jsonify(error="File is too large (max 25 MB)."), 413

    fd, path = tempfile.mkstemp(suffix="." + ext)
    os.close(fd)
    try:
        f.save(path)
        out = inference.predict(path)
    except inference.ClipTooShort:
        return jsonify(error="The clip is too short. Use at least 1 second of speech."), 422
    except inference.ModelUnavailable:
        return jsonify(error="The detection model is not available right now."), 503
    except Exception:
        current_app.logger.exception("analysis failed")
        return jsonify(error="We could not analyse this file. Try another one."), 500
    finally:
        try:
            os.remove(path)          # audio is never kept
        except OSError:
            pass

    result = {"filename": name, "verdict": out["verdict"], "confidence": out["confidence"],
              "demo": out.get("demo", False), "id": None, "saved": False}

    user = user_from_request()       # guests can analyse; only signed-in users get history
    if user:
        row = Analysis(user_id=user.id, filename=name, verdict=out["verdict"], confidence=out["confidence"])
        db.session.add(row)
        db.session.commit()
        result.update(id=row.id, saved=True, created_at=row.created_at.isoformat())
    return jsonify(result=result)


@bp.get("/history")
@login_required
def history():
    rows = (Analysis.query.filter_by(user_id=g.user.id)
            .order_by(Analysis.created_at.desc()).limit(200).all())
    return jsonify(items=[r.to_dict() for r in rows])


@bp.delete("/history/<int:item_id>")
@login_required
def delete_item(item_id):
    row = Analysis.query.filter_by(id=item_id, user_id=g.user.id).first()
    if not row:
        return jsonify(error="Not found."), 404
    db.session.delete(row)
    db.session.commit()
    return jsonify(ok=True)