"""Pydantic domain and API schemas for OmniAI."""

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class ChatMessageInput(BaseModel):
    conversation_id: Optional[str] = None
    message: str = Field(..., min_length=1, max_length=32000)
    model: Optional[str] = None
    mode: Literal["chat", "orchestrate", "rag"] = "chat"
    document_id: Optional[str] = None
    system_prompt: Optional[str] = None


class ChatMessageRecord(BaseModel):
    id: str
    conversation_id: str
    role: Literal["user", "assistant", "system", "agent"]
    content: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: str


class ConversationSummary(BaseModel):
    id: str
    title: str
    module_slug: str
    model_name: str
    created_at: str
    updated_at: str


class ChatResponse(BaseModel):
    conversation_id: str
    title: str
    reply: ChatMessageRecord
    model_used: str
    provider_status: str
    citations: list[dict[str, Any]] = Field(default_factory=list)
    agent_trace: list[dict[str, Any]] = Field(default_factory=list)


class DocumentRecord(BaseModel):
    id: str
    filename: str
    mime_type: str
    size_bytes: int
    chunk_count: int
    status: str
    summary: Optional[str] = None
    storage_path: Optional[str] = None
    created_at: str


class DocumentQueryRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=8000)
    document_id: Optional[str] = None
    top_k: int = Field(default=4, ge=1, le=12)
    model: Optional[str] = None


class StudyArtifactRequest(BaseModel):
    artifact_type: Literal["summary", "notes", "quiz"] = "notes"
    model: Optional[str] = None


class ResearchRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=2000)
    depth: Literal["quick", "deep"] = "quick"
    max_sources: int = Field(default=5, ge=2, le=10)
    model: Optional[str] = None


class ResearchSource(BaseModel):
    title: str
    url: str
    snippet: str
    domain: str = ""


class ResearchReportRecord(BaseModel):
    id: str
    topic: str
    summary: str
    report_markdown: str
    sources: list[ResearchSource] = Field(default_factory=list)
    created_at: str


class OrchestrateRequest(BaseModel):
    goal: str = Field(..., min_length=3, max_length=12000)
    model: Optional[str] = None
    include_web_research: bool = True
    document_id: Optional[str] = None


class AgentStepTrace(BaseModel):
    agent: str
    role: str
    status: Literal["completed", "skipped", "warning"]
    summary: str
    duration_ms: int = 0
    artifacts: dict[str, Any] = Field(default_factory=dict)


class OrchestrateResponse(BaseModel):
    run_id: str
    goal: str
    plan: list[str]
    selected_agents: list[str]
    trace: list[AgentStepTrace]
    final_output: str
    validated: bool
    duration_ms: int


class ModuleSpec(BaseModel):
    slug: str
    name: str
    stage: int
    status: Literal["live", "preview", "roadmap"]
    category: str
    tagline: str
    description: str
    technologies: list[str]
    sample_prompts: list[str]
    default_model: str
    enabled: bool = True


class ModuleInvokeRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=12000)
    parameters: dict[str, Any] = Field(default_factory=dict)
    model: Optional[str] = None


class ModuleConfigUpdate(BaseModel):
    enabled: Optional[bool] = None
    default_model: Optional[str] = None
    config: Optional[dict[str, Any]] = None


class DailyTaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    priority: Literal["low", "medium", "high"] = "medium"
    due_label: Optional[str] = None


class DailyTaskUpdate(BaseModel):
    completed: Optional[bool] = None
    title: Optional[str] = None


class DailyTaskRecord(BaseModel):
    id: str
    title: str
    priority: Literal["low", "medium", "high"]
    due_label: Optional[str] = None
    completed: bool = False
    created_at: str


class NewsItem(BaseModel):
    title: str
    url: str
    source: str
    published_at: str = ""
    summary: str = ""


class CodingAssistRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=16000)
    language: str = "python"
    task_type: Literal["generate", "debug", "refactor", "test", "explain"] = "generate"
    code_context: Optional[str] = None
    model: Optional[str] = None


class ScreenAnalyzeRequest(BaseModel):
    image_data_url: str = Field(..., min_length=32)
    question: str = Field(
        default="Analyze what is visible on this screen, summarize key content, and call out any errors or recommended next actions.",
        min_length=2,
        max_length=4000,
    )
    model: Optional[str] = None


class MacAppLaunchRequest(BaseModel):
    app_name: Optional[str] = Field(default=None, max_length=120)
    shortcut_name: Optional[str] = Field(default=None, max_length=120)
    url: Optional[str] = Field(default=None, max_length=500)


class MacReminderRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    list_name: str = "Reminders"
    priority: Literal["low", "medium", "high"] = "medium"


class WorkspaceAnalyzeRequest(BaseModel):
    relative_path: str = Field(..., min_length=1, max_length=400)
    question: str = Field(
        default="Summarize this file, highlight key metrics or issues, and suggest next actions.",
        min_length=2,
        max_length=2000,
    )


class SocialDraftCreateRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=1000)
    platform: Literal["linkedin", "x", "instagram", "youtube"] = "linkedin"
    tone: str = "sharp, practical, executive"
    model: Optional[str] = None


class SocialDraftRecord(BaseModel):
    id: str
    platform: Literal["linkedin", "x", "instagram", "youtube"]
    topic: str
    content: str
    status: Literal["pending_approval", "approved", "published", "discarded"]
    created_at: str
    updated_at: str
