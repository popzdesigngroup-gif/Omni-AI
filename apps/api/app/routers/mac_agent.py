"""Native macOS OS Bridge, Sandboxed Workspace, and Social Approval router."""

from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import AuthContext, get_current_user
from app.db.models import (
    MacAppLaunchRequest,
    MacReminderRequest,
    SocialDraftCreateRequest,
    SocialDraftRecord,
    WorkspaceAnalyzeRequest,
)
from app.db.repository import get_repository
from app.services.mac_bridge import mac_bridge

router = APIRouter(prefix="/api/mac", tags=["mac-agent"])


@router.get("/status")
async def mac_status():
    return mac_bridge.status()


@router.post("/app")
async def launch_mac_app(
    payload: MacAppLaunchRequest,
    user: AuthContext = Depends(get_current_user),
):
    try:
        res = mac_bridge.launch(
            app_name=payload.app_name,
            shortcut_name=payload.shortcut_name,
            url=payload.url,
        )
        await get_repository().log_audit(
            user_id=user.user_id,
            action="mac.launch",
            resource=str(res.get("target", "")),
            details=res,
        )
        return res
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/reminder")
async def create_reminder(
    payload: MacReminderRequest,
    user: AuthContext = Depends(get_current_user),
):
    return await mac_bridge.create_reminder(
        workspace_id=user.workspace_id,
        user_id=user.user_id,
        title=payload.title,
        list_name=payload.list_name,
        priority=payload.priority,
    )


@router.get("/workspace")
async def list_workspace():
    return {
        "workspace_dir": str(mac_bridge.get_workspace_root()),
        "files": mac_bridge.list_workspace_files(),
    }


@router.post("/workspace/analyze")
async def analyze_workspace_file(
    payload: WorkspaceAnalyzeRequest,
    user: AuthContext = Depends(get_current_user),
):
    try:
        return await mac_bridge.analyze_workspace_file(
            user_id=user.user_id,
            relative_path=payload.relative_path,
            question=payload.question,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/social", response_model=list[SocialDraftRecord])
async def list_social_drafts(user: AuthContext = Depends(get_current_user)):
    return await get_repository().list_social_drafts(user.workspace_id)


@router.post("/social/draft", response_model=SocialDraftRecord)
async def create_social_draft(
    payload: SocialDraftCreateRequest,
    user: AuthContext = Depends(get_current_user),
):
    return await mac_bridge.create_social_draft(
        workspace_id=user.workspace_id,
        user_id=user.user_id,
        topic=payload.topic,
        platform_name=payload.platform,
        tone=payload.tone,
        model=payload.model,
    )


@router.post("/social/{draft_id}/approve")
async def approve_social_draft(
    draft_id: str,
    user: AuthContext = Depends(get_current_user),
):
    try:
        return await mac_bridge.approve_social_draft(
            workspace_id=user.workspace_id,
            user_id=user.user_id,
            draft_id=draft_id,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/social/{draft_id}")
async def delete_social_draft(
    draft_id: str,
    user: AuthContext = Depends(get_current_user),
):
    deleted = await get_repository().delete_social_draft(user.workspace_id, draft_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Social draft not found.")
    return {"deleted": True, "draft_id": draft_id}
