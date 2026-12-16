import datetime as dt
import functools

import jwt
from email_validator import EmailNotValidError, validate_email
from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from extensions import db, limiter
from models import User, utcnow

bp = Blueprint("auth", __name__, url_prefix="/api/v1/auth")

COMMON = {"password", "password1", "12345678", "123456789", "qwerty123", "iloveyou", "11111111", "abc12345"}
DUMMY_HASH = generate_password_hash("not-a-real-password")   # keeps sign-in timing similar for unknown emails


def make_token(user):
    now = utcnow()
    payload = {"sub": str(user.id), "iat": now, "exp": now + dt.timedelta(days=current_app.config["TOKEN_DAYS"])}
    return jwt.encode(payload, current_app.config["SECRET_KEY"], algorithm="HS256")


def user_from_request():
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    try:
        data = jwt.decode(header[7:], current_app.config["SECRET_KEY"], algorithms=["HS256"])
        return db.session.get(User, int(data["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def login_required(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        user = user_from_request()
        if not user:
            return jsonify(error="Please sign in to continue."), 401
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


def clean_email(raw):
    try:
        return validate_email((raw or "").strip(), check_deliverability=False).normalized.lower()
    except EmailNotValidError:
        return None


def validate_signup(data):
    errors = {}
    name = " ".join((data.get("name") or "").split())
    email = clean_email(data.get("email"))
    password = data.get("password") or ""
    if not 2 <= len(name) <= 80:
        errors["name"] = "Enter your name (2 to 80 characters)."
    if not email:
        errors["email"] = "Enter a valid email address."
    if len(password) < 8:
        errors["password"] = "Use at least 8 characters."
    elif len(password) > 128:
        errors["password"] = "Password is too long."
    elif password.isdigit() or password.lower() in COMMON:
        errors["password"] = "Choose a less common password."
    return name, email, password, errors


@bp.post("/signup")
@limiter.limit("20 per hour")
def signup():
    name, email, password, errors = validate_signup(request.get_json(silent=True) or {})
    if errors:
        return jsonify(error="Please fix the highlighted fields.", fields=errors), 422
    if User.query.filter_by(email=email).first():
        return jsonify(error="This email is already registered.", fields={"email": "This email is already registered. Try signing in."}), 409

    user = User(name=name, email=email, last_login_at=utcnow())
    user.set_password(password)
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify(error="This email is already registered.", fields={"email": "This email is already registered. Try signing in."}), 409
    return jsonify(token=make_token(user), user=user.to_dict()), 201


@bp.post("/signin")
@limiter.limit("10 per minute")
def signin():
    data = request.get_json(silent=True) or {}
    email = clean_email(data.get("email"))
    password = data.get("password") or ""
    user = User.query.filter_by(email=email).first() if email else None
    valid = check_password_hash(user.password_hash if user else DUMMY_HASH, password) and user is not None
    if not valid:
        return jsonify(error="Incorrect email or password."), 401
    user.last_login_at = utcnow()
    db.session.commit()
    return jsonify(token=make_token(user), user=user.to_dict())


@bp.get("/me")
@login_required
def me():
    return jsonify(user=g.user.to_dict())