"""Stage 3: AI Research Agent router."""

from fastapi import APIRouter, Depends

from app.core.auth import AuthContext, get_current_user
from app.db.models import ResearchReportRecord, ResearchRequest
from app.db.repository import get_repository
from app.services.research import research_service

router = APIRouter(prefix="/api/research", tags=["research"])


@router.get("", response_model=list[ResearchReportRecord])
async def list_research_reports(user: AuthContext = Depends(get_current_user)):
    repo = get_repository()
    return await repo.list_research_reports(user.workspace_id)


@router.post("", response_model=ResearchReportRecord)
async def create_research_report(
    payload: ResearchRequest,
    user: AuthContext = Depends(get_current_user),
):
    return await research_service.run_research(
        workspace_id=user.workspace_id,
        user_id=user.user_id,
        topic=payload.topic,
        depth=payload.depth,
        max_sources=payload.max_sources,
        model=payload.model,
    )
