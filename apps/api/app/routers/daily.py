"""Daily AI Assistant router: live news, briefings, tasks, and coding assistant."""

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.auth import AuthContext, get_current_user
from app.db.models import (
    CodingAssistRequest,
    DailyTaskCreate,
    DailyTaskRecord,
    DailyTaskUpdate,
    NewsItem,
    ScreenAnalyzeRequest,
)
from app.db.repository import get_repository
from app.services.daily import daily_service

router = APIRouter(prefix="/api/daily", tags=["daily"])


@router.get("/news", response_model=list[NewsItem])
async def get_news(
    topic: str = Query(default="artificial intelligence"),
    limit: int = Query(default=6, ge=1, le=15),
):
    return await daily_service.fetch_news(topic=topic, limit=limit)


@router.get("/briefing")
async def get_briefing(
    topic: str = Query(default="artificial intelligence and technology"),
    model: str | None = Query(default=None),
    user: AuthContext = Depends(get_current_user),
):
    return await daily_service.generate_daily_briefing(
        workspace_id=user.workspace_id,
        topic=topic,
        model=model,
    )


@router.get("/tasks", response_model=list[DailyTaskRecord])
async def list_tasks(user: AuthContext = Depends(get_current_user)):
    repo = get_repository()
    return await repo.list_daily_tasks(user.workspace_id)


@router.post("/tasks", response_model=DailyTaskRecord)
async def create_task(
    payload: DailyTaskCreate,
    user: AuthContext = Depends(get_current_user),
):
    repo = get_repository()
    return await repo.create_daily_task(
        workspace_id=user.workspace_id,
        user_id=user.user_id,
        title=payload.title,
        priority=payload.priority,
        due_label=payload.due_label,
    )


@router.patch("/tasks/{task_id}", response_model=DailyTaskRecord)
async def update_task(
    task_id: str,
    payload: DailyTaskUpdate,
    user: AuthContext = Depends(get_current_user),
):
    repo = get_repository()
    updated = await repo.update_daily_task(
        workspace_id=user.workspace_id,
        task_id=task_id,
        completed=payload.completed,
        title=payload.title,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Task not found.")
    return updated


@router.delete("/tasks/{task_id}")
async def delete_task(
    task_id: str,
    user: AuthContext = Depends(get_current_user),
):
    repo = get_repository()
    deleted = await repo.delete_daily_task(user.workspace_id, task_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Task not found.")
    return {"deleted": True, "task_id": task_id}


@router.post("/code")
async def coding_assistant(
    payload: CodingAssistRequest,
    user: AuthContext = Depends(get_current_user),
):
    return await daily_service.assist_coding(
        user_id=user.user_id,
        prompt=payload.prompt,
        language=payload.language,
        task_type=payload.task_type,
        code_context=payload.code_context,
        model=payload.model,
    )


@router.post("/screen")
async def analyze_screen(
    payload: ScreenAnalyzeRequest,
    user: AuthContext = Depends(get_current_user),
):
    return await daily_service.analyze_screen(
        user_id=user.user_id,
        image_data_url=payload.image_data_url,
        question=payload.question,
        model=payload.model,
    )
