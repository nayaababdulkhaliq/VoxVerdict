from flask import Flask, jsonify, request
from flask_cors import CORS
from analysis import bp as analysis_bp      

from auth import bp as auth_bp
from config import Config
from extensions import db, limiter
import models  # noqa: F401  (registers the tables)


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)

    CORS(app, resources={r"/api/*": {"origins": app.config["FRONTEND_ORIGINS"]}},
         allow_headers=["Content-Type", "Authorization"])
    db.init_app(app)
    limiter.init_app(app)
    app.register_blueprint(auth_bp)
    app.register_blueprint(analysis_bp)

    with app.app_context():
        try:
            db.create_all()
        except Exception as e:
            print("\n!! Could not connect to the database. Check DATABASE_URL in backend/.env and that PostgreSQL is running.")
            raise e

    @app.get("/api/v1/health")
    def health():
        return {"status": "ok"}

    @app.errorhandler(429)
    def too_many(_):
        return jsonify(error="Too many attempts. Please wait a minute and try again."), 429

    @app.errorhandler(413)
    def too_big(_):
        return jsonify(error="File is too large (max 25 MB)."), 413

    @app.errorhandler(404)
    def not_found(_):
        if request.path.startswith("/api/"):
            return jsonify(error="Not found."), 404
        return "Not found", 404

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=True, port=5000)