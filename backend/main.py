"""Vercel entrypoint (vercel.json -> services.backend.entrypoint = "main:app")."""

from app.main import app

__all__ = ["app"]
