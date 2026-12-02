"""All 12 OmniAI Modules registry + interactive module execution router."""

from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import AuthContext, get_current_user
from app.db.models import ModuleInvokeRequest, ModuleSpec
from app.db.repository import get_repository
from app.services.ollama import ollama_service

router = APIRouter(prefix="/api/modules", tags=["modules"])


@router.get("", response_model=list[ModuleSpec])
async def list_modules():
    repo = get_repository()
    return await repo.list_modules()


@router.get("/{slug}", response_model=ModuleSpec)
async def get_module(slug: str):
    repo = get_repository()
    modules = await repo.list_modules()
    mod = next((m for m in modules if m.slug == slug), None)
    if not mod:
        raise HTTPException(status_code=404, detail=f"Module '{slug}' not found.")
    return mod


@router.post("/{slug}/invoke")
async def invoke_module(
    slug: str,
    payload: ModuleInvokeRequest,
    user: AuthContext = Depends(get_current_user),
):
    repo = get_repository()
    modules = await repo.list_modules()
    mod = next((m for m in modules if m.slug == slug), None)
    if not mod:
        raise HTTPException(status_code=404, detail=f"Module '{slug}' not found.")
    if not mod.enabled:
        raise HTTPException(status_code=403, detail=f"Module '{slug}' is disabled by admin.")

    chosen_model = payload.model or mod.default_model
    messages = [
        {
            "role": "system",
            "content": (
                f"You are OmniAI's specialized {mod.name} module (Stage {mod.stage}). "
                f"Capabilities: {mod.description}. "
                "Deliver structured, high-signal output tailored to this domain."
            ),
        },
        {"role": "user", "content": payload.prompt},
    ]
    output, model_used, provider_status = await ollama_service.chat(
        messages=messages, model=chosen_model
    )
    if provider_status == "demo-fallback":
        output = (
            f"### {mod.name} (Stage {mod.stage} — {mod.status.title()} Workspace)\n\n"
            f"**Prompt:** {payload.prompt}\n\n"
            f"**Module Stack:** {', '.join(mod.technologies)}\n\n"
            f"This specialized endpoint is wired to Ollama (`{model_used}`). "
            "Start `ollama serve` to generate live domain output."
        )

    await repo.log_audit(
        user_id=user.user_id,
        action="module.invoke",
        resource=slug,
        details={"model": model_used, "provider_status": provider_status},
    )
    return {
        "module": mod.slug,
        "name": mod.name,
        "stage": mod.stage,
        "status": mod.status,
        "model_used": model_used,
        "provider_status": provider_status,
        "output": output,
    }
