"""Stage 8: Admin Command Center, model routing, usage metrics, and audit logs."""

from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import AuthContext, get_current_user
from app.db.models import ModuleConfigUpdate, ModuleSpec
from app.db.repository import get_repository

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/overview")
async def admin_overview(user: AuthContext = Depends(get_current_user)):
    repo = get_repository()
    data = await repo.get_admin_overview(user.workspace_id)
    modules = await repo.list_modules()
    return {
        **data,
        "modules": [m.model_dump() for m in modules],
        "workspace_id": user.workspace_id,
        "auth_provider": user.auth_provider,
    }


@router.patch("/modules/{slug}", response_model=ModuleSpec)
async def update_module_config(
    slug: str,
    payload: ModuleConfigUpdate,
    user: AuthContext = Depends(get_current_user),
):
    repo = get_repository()
    updated = await repo.update_module_config(
        slug=slug,
        enabled=payload.enabled,
        default_model=payload.default_model,
        config=payload.config,
    )
    if not updated:
        raise HTTPException(status_code=404, detail=f"Module '{slug}' not found.")
    await repo.log_audit(
        user_id=user.user_id,
        action="admin.module_update",
        resource=slug,
        details={"enabled": updated.enabled, "default_model": updated.default_model},
    )
    return updated
