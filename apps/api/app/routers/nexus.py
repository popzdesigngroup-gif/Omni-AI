"""NEXUS Tool-Calling Agent & Execution Logs router."""

from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.auth import AuthContext, get_current_user
from app.db.repository import get_repository
from app.services.nexus_agent import TOOL_REGISTRY, get_agent_capabilities, nexus_agent

router = APIRouter(prefix="/api/nexus", tags=["nexus"])


class NexusChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=10000)
    session_id: Optional[str] = None


@router.get("/tools")
async def list_nexus_tools():
    return {
        "capabilities": get_agent_capabilities(),
        "registered_tools": sorted(TOOL_REGISTRY.keys()),
    }


@router.get("/logs")
async def list_execution_logs(
    session_id: Optional[str] = None,
    limit: int = 30,
    _user: AuthContext = Depends(get_current_user),
):
    return await get_repository().list_execution_logs(session_id=session_id, limit=limit)


@router.post("/chat")
async def nexus_chat(
    payload: NexusChatRequest,
    user: AuthContext = Depends(get_current_user),
):
    session_id = payload.session_id or str(uuid4())
    try:
        return await nexus_agent.run_agent(
            message=payload.message.strip(),
            session_id=session_id,
            workspace_id=user.workspace_id,
            user_id=user.user_id,
        )
    except Exception:
        # Mask internal exception details/keys from client responses
        raise HTTPException(
            status_code=500,
            detail="NEXUS execution error. Check server logs and model credentials.",
        )
