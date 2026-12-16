import os
from dotenv import load_dotenv

load_dotenv()

_db = os.environ.get("DATABASE_URL", "sqlite:///voxverdict.db")
if _db.startswith("postgres://"):
    _db = _db.replace("postgres://", "postgresql+psycopg://", 1)
elif _db.startswith("postgresql://"):
    _db = _db.replace("postgresql://", "postgresql+psycopg://", 1)


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-change-me")
    SQLALCHEMY_DATABASE_URI = _db
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = [o.strip() for o in os.environ.get("FRONTEND_ORIGIN", "http://localhost:5173").split(",")]
    TOKEN_DAYS = int(os.environ.get("TOKEN_DAYS", "7"))
    MAX_CONTENT_LENGTH = 25 * 1024 * 1024