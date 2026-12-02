"""Health and platform status router."""

from fastapi import APIRouter

from app.core.config import get_settings
from app.db.repository import get_repository
from app.services.ollama import ollama_service
from app.services.storage import storage_service

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/api/status")
async def platform_status() -> dict:
    settings = get_settings()
    repo = get_repository()
    ollama = await ollama_service.status()
    return {
        "app": settings.app_name,
        "version": settings.app_version,
        "database": {
            "backend": "postgresql+pgvector" if repo.is_postgres else "sqlite-dev-fallback",
            "pgvector_enabled": repo.is_postgres,
        },
        "auth": {
            "mode": settings.auth_mode,
            "supabase_configured": settings.supabase_configured,
            "jwks_configured": bool(settings.effective_jwks_url),
            "storage_configured": storage_service.enabled,
        },
        "ollama": ollama,
        "demo_fallback": settings.demo_fallback,
    }
