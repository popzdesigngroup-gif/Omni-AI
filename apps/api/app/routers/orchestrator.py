"""Stage 4: Multi-Agent LangGraph Orchestrator router."""

from fastapi import APIRouter, Depends

from app.core.auth import AuthContext, get_current_user
from app.db.models import OrchestrateRequest, OrchestrateResponse
from app.db.repository import get_repository
from app.services.orchestrator import orchestrator_service

router = APIRouter(prefix="/api/orchestrate", tags=["orchestrator"])


@router.get("/runs")
async def list_runs(user: AuthContext = Depends(get_current_user)):
    repo = get_repository()
    return await repo.list_agent_runs(user.workspace_id)


@router.post("", response_model=OrchestrateResponse)
async def execute_orchestration(
    payload: OrchestrateRequest,
    user: AuthContext = Depends(get_current_user),
):
    return await orchestrator_service.execute(
        workspace_id=user.workspace_id,
        user_id=user.user_id,
        goal=payload.goal,
        model=payload.model,
        include_web_research=payload.include_web_research,
        document_id=payload.document_id,
    )
