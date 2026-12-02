"""Stage 1: AI Chat Assistant router."""

from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import AuthContext, get_current_user
from app.core.config import get_settings
from app.db.models import ChatMessageInput, ChatResponse, ConversationSummary
from app.db.repository import get_repository
from app.services.ollama import ollama_service
from app.services.orchestrator import orchestrator_service
from app.services.rag import rag_service

router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.get("/conversations", response_model=list[ConversationSummary])
async def list_conversations(user: AuthContext = Depends(get_current_user)):
    repo = get_repository()
    return await repo.list_conversations(user.workspace_id)


@router.get("/conversations/{conversation_id}/messages")
async def get_conversation_messages(
    conversation_id: str,
    user: AuthContext = Depends(get_current_user),
):
    repo = get_repository()
    return await repo.get_messages(conversation_id)


@router.post("", response_model=ChatResponse)
async def send_chat_message(
    payload: ChatMessageInput,
    user: AuthContext = Depends(get_current_user),
):
    repo = get_repository()
    settings = get_settings()
    model_name = payload.model or settings.ollama_chat_model

    conv_id = payload.conversation_id
    title = payload.message[:48].strip() or "New Conversation"
    if not conv_id:
        conv = await repo.create_conversation(
            workspace_id=user.workspace_id,
            user_id=user.user_id,
            title=title,
            module_slug=payload.mode,
            model_name=model_name,
        )
        conv_id = conv.id
    else:
        convs = await repo.list_conversations(user.workspace_id, limit=100)
        matched = next((c for c in convs if c.id == conv_id), None)
        if not matched:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        title = matched.title

    await repo.add_message(conv_id, "user", payload.message)

    citations = []
    agent_trace = []
    provider_status = "ollama-live"

    if payload.mode == "orchestrate":
        orch = await orchestrator_service.execute(
            workspace_id=user.workspace_id,
            user_id=user.user_id,
            goal=payload.message,
            model=model_name,
            document_id=payload.document_id,
        )
        reply_text = orch.final_output
        agent_trace = [s.model_dump() for s in orch.trace]
        provider_status = "orchestrated"
    elif payload.mode == "rag":
        rag_res = await rag_service.query_documents(
            workspace_id=user.workspace_id,
            question=payload.message,
            document_id=payload.document_id,
            model=model_name,
        )
        reply_text = rag_res["answer"]
        citations = rag_res["citations"]
        model_name = rag_res["model_used"]
        provider_status = rag_res["provider_status"]
    else:
        history = await repo.get_messages(conv_id, limit=16)
        ollama_msgs = []
        sys_prompt = payload.system_prompt or (
            "You are OmniAI, a sharp, helpful autonomous AI assistant. "
            "Give clear, accurate, structured answers."
        )
        ollama_msgs.append({"role": "system", "content": sys_prompt})
        for m in history:
            role = "assistant" if m.role in ("assistant", "agent") else "user"
            ollama_msgs.append({"role": role, "content": m.content})
        reply_text, model_name, provider_status = await ollama_service.chat(
            messages=ollama_msgs,
            model=model_name,
        )

    reply_record = await repo.add_message(
        conv_id,
        "assistant",
        reply_text,
        metadata={
            "model": model_name,
            "provider_status": provider_status,
            "citations": citations,
            "agent_trace": agent_trace,
        },
    )
    await repo.log_audit(
        user_id=user.user_id,
        action=f"chat.{payload.mode}",
        resource=conv_id,
        details={"model": model_name, "provider_status": provider_status},
    )
    return ChatResponse(
        conversation_id=conv_id,
        title=title,
        reply=reply_record,
        model_used=model_name,
        provider_status=provider_status,
        citations=citations,
        agent_trace=agent_trace,
    )
