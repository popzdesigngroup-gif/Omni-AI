"""NEXUS AI Tool-Calling Orchestrator powered by google-genai (Gemini 2.5 Flash) + FreeLLMAPI/Ollama fallback."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Callable, Coroutine
from zoneinfo import ZoneInfo

from google import genai
from google.genai import types

from app.core.config import get_settings
from app.db.repository import get_repository
from app.services.daily import daily_service
from app.services.mac_bridge import ALLOWED_MAC_APPS, mac_bridge
from app.services.ollama import ollama_service

NEXUS_SYSTEM_INSTRUCTION = """
You are NEXUS / POPZ J.A.R.V.I.S., a local-first personal AI operating agent running on macOS inside OmniAI.
Your responsibilities:
1. Understand the user's natural language and conversation history.
2. Answer clearly and concisely.
3. Use ONLY registered tools from the allowlist when external data or Mac actions are required.
4. Never claim an action was completed unless a tool confirms its successful execution.
5. Never invent tool results or execute actions outside registered tools.
6. Note that social media drafts always stay in `pending_approval` until a human approves them.
""".strip()


def get_local_datetime() -> dict[str, str]:
    """Get the current local date and time on this Mac."""
    now = datetime.now(ZoneInfo("Asia/Kolkata"))
    return {
        "date": now.strftime("%Y-%m-%d"),
        "time": now.strftime("%H:%M:%S"),
        "timezone": "Asia/Kolkata",
    }


def get_agent_capabilities() -> dict[str, Any]:
    """List currently available NEXUS / OmniAI registered tools and capabilities."""
    return {
        "name": "POPZ J.A.R.V.I.S. / NEXUS AI",
        "status": "operational",
        "available_tools": sorted(TOOL_REGISTRY.keys()),
        "allowed_mac_apps": sorted(set(ALLOWED_MAC_APPS.values())),
        "workspace_dir": str(mac_bridge.get_workspace_root()),
    }


ToolFn = Callable[[str, str, dict[str, Any]], Coroutine[Any, Any, Any]]


async def _tool_datetime(_ws: str, _uid: str, args: dict[str, Any]) -> dict[str, str]:
    if args:
        raise ValueError("Unexpected tool arguments for get_local_datetime.")
    return get_local_datetime()


async def _tool_capabilities(_ws: str, _uid: str, args: dict[str, Any]) -> dict[str, Any]:
    if args:
        raise ValueError("Unexpected tool arguments for get_agent_capabilities.")
    return get_agent_capabilities()


async def _tool_open_mac_app(_ws: str, _uid: str, args: dict[str, Any]) -> dict[str, Any]:
    app_name = str(args.get("app_name", "")).strip()
    if not app_name:
        raise ValueError("app_name is required.")
    return mac_bridge.launch(app_name=app_name)


async def _tool_create_reminder(ws: str, uid: str, args: dict[str, Any]) -> dict[str, Any]:
    title = str(args.get("title", "")).strip()
    if not title:
        raise ValueError("title is required.")
    priority = str(args.get("priority", "medium"))
    return await mac_bridge.create_reminder(workspace_id=ws, user_id=uid, title=title, priority=priority)


async def _tool_fetch_news(_ws: str, _uid: str, args: dict[str, Any]) -> list[dict[str, Any]]:
    topic = str(args.get("topic", "artificial intelligence")).strip()
    items = await daily_service.fetch_news(topic=topic, limit=5)
    return [i.model_dump() for i in items]


async def _tool_list_workspace(_ws: str, _uid: str, args: dict[str, Any]) -> list[dict[str, Any]]:
    if args:
        raise ValueError("Unexpected tool arguments for list_workspace_files.")
    return mac_bridge.list_workspace_files()


async def _tool_analyze_workspace(_ws: str, uid: str, args: dict[str, Any]) -> dict[str, Any]:
    rel = str(args.get("relative_path", "")).strip()
    question = str(args.get("question", "Summarize this file.")).strip()
    if not rel:
        raise ValueError("relative_path is required.")
    return await mac_bridge.analyze_workspace_file(user_id=uid, relative_path=rel, question=question)


async def _tool_social_draft(ws: str, uid: str, args: dict[str, Any]) -> dict[str, Any]:
    topic = str(args.get("topic", "")).strip()
    platform_name = str(args.get("platform", "linkedin")).strip().lower()
    if not topic:
        raise ValueError("topic is required.")
    draft = await mac_bridge.create_social_draft(
        workspace_id=ws,
        user_id=uid,
        topic=topic,
        platform_name=platform_name,
        tone="sharp, practical, executive",
    )
    return draft.model_dump()


TOOL_REGISTRY: dict[str, ToolFn] = {
    "get_local_datetime": _tool_datetime,
    "get_agent_capabilities": _tool_capabilities,
    "open_mac_app": _tool_open_mac_app,
    "create_reminder": _tool_create_reminder,
    "fetch_news": _tool_fetch_news,
    "list_workspace_files": _tool_list_workspace,
    "analyze_workspace_file": _tool_analyze_workspace,
    "create_social_draft": _tool_social_draft,
}


GEMINI_TOOLS = [
    types.Tool(
        function_declarations=[
            types.FunctionDeclaration(
                name="get_local_datetime",
                description="Get the current date and time on the user's Mac.",
                parameters_json_schema={"type": "object", "properties": {}},
            ),
            types.FunctionDeclaration(
                name="get_agent_capabilities",
                description="List currently available NEXUS / OmniAI capabilities and allowlisted tools.",
                parameters_json_schema={"type": "object", "properties": {}},
            ),
            types.FunctionDeclaration(
                name="open_mac_app",
                description="Open an allowlisted macOS application (e.g., Visual Studio Code, Slack, Safari, Notes).",
                parameters_json_schema={
                    "type": "object",
                    "properties": {"app_name": {"type": "string"}},
                    "required": ["app_name"],
                },
            ),
            types.FunctionDeclaration(
                name="create_reminder",
                description="Create a task in Apple Reminders and OmniAI Daily Tasks.",
                parameters_json_schema={
                    "type": "object",
                    "properties": {
                        "title": {"type": "string"},
                        "priority": {"type": "string", "enum": ["low", "medium", "high"]},
                    },
                    "required": ["title"],
                },
            ),
            types.FunctionDeclaration(
                name="fetch_news",
                description="Fetch live news headlines for a topic.",
                parameters_json_schema={
                    "type": "object",
                    "properties": {"topic": {"type": "string"}},
                    "required": ["topic"],
                },
            ),
            types.FunctionDeclaration(
                name="list_workspace_files",
                description="List files in the sandboxed ~/JarvisWorkspace directory.",
                parameters_json_schema={"type": "object", "properties": {}},
            ),
            types.FunctionDeclaration(
                name="analyze_workspace_file",
                description="Read and summarize a file inside ~/JarvisWorkspace.",
                parameters_json_schema={
                    "type": "object",
                    "properties": {
                        "relative_path": {"type": "string"},
                        "question": {"type": "string"},
                    },
                    "required": ["relative_path"],
                },
            ),
            types.FunctionDeclaration(
                name="create_social_draft",
                description="Draft a social media post queued in pending_approval for human approval.",
                parameters_json_schema={
                    "type": "object",
                    "properties": {
                        "topic": {"type": "string"},
                        "platform": {"type": "string", "enum": ["linkedin", "x", "instagram", "youtube"]},
                    },
                    "required": ["topic"],
                },
            ),
        ]
    )
]


async def execute_registered_tool(
    session_id: str,
    workspace_id: str,
    user_id: str,
    tool_name: str,
    arguments: dict[str, Any],
) -> tuple[Any, str]:
    """Validate against TOOL_REGISTRY allowlist, execute, and record execution_log."""
    fn = TOOL_REGISTRY.get(tool_name)
    if fn is None:
        result: Any = {"error": f"Tool not registered: {tool_name}"}
        status = "failed"
    else:
        try:
            result = await fn(workspace_id, user_id, arguments)
            status = "success"
        except Exception as exc:
            result = {"error": str(exc)}
            status = "failed"

    await get_repository().save_execution_log(
        session_id=session_id,
        tool_name=tool_name,
        arguments=arguments,
        result=result,
        status=status,
    )
    return result, status


class NexusAgentService:
    """Runs Gemini function-calling orchestration with session memory and fallback."""

    def _create_gemini_client(self, api_key: str) -> genai.Client:
        return genai.Client(api_key=api_key)

    async def run_agent(
        self,
        message: str,
        session_id: str,
        workspace_id: str,
        user_id: str,
    ) -> dict[str, Any]:
        settings = get_settings()
        repo = get_repository()
        conv_id = await repo.ensure_conversation_session(
            session_id=session_id,
            workspace_id=workspace_id,
            user_id=user_id,
            title=message[:48].strip() or "NEXUS Session",
            model_name=settings.gemini_model if settings.gemini_api_key else settings.freellmapi_model,
        )

        history = await repo.get_messages(conv_id, limit=20)
        await repo.add_message(conv_id, "user", message)

        executed_tools: list[str] = []

        # Path 1: Native Google Gemini (google-genai) multi-round tool-calling
        if settings.gemini_api_key and settings.llm_provider in ("auto", "gemini"):
            client = self._create_gemini_client(settings.gemini_api_key)
            contents: list[types.Content] = []
            for item in history:
                role = "model" if item.role in ("assistant", "model", "agent") else "user"
                contents.append(types.Content(role=role, parts=[types.Part.from_text(text=item.content)]))
            contents.append(types.Content(role="user", parts=[types.Part.from_text(text=message)]))

            for _ in range(settings.max_tool_rounds):
                response = await client.aio.models.generate_content(
                    model=settings.gemini_model,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=NEXUS_SYSTEM_INSTRUCTION,
                        tools=GEMINI_TOOLS,
                        temperature=0.3,
                    ),
                )
                function_calls = response.function_calls or []
                if not function_calls:
                    answer = (response.text or "I couldn't generate a response.").strip()
                    await repo.add_message(
                        conv_id,
                        "assistant",
                        answer,
                        metadata={"model": settings.gemini_model, "tools_executed": executed_tools},
                    )
                    return {
                        "session_id": session_id,
                        "response": answer,
                        "tools_executed": executed_tools,
                        "model_used": settings.gemini_model,
                        "provider_status": "gemini-live",
                    }

                if response.candidates and response.candidates[0].content:
                    contents.append(response.candidates[0].content)

                for fn_call in function_calls:
                    tool_name = str(fn_call.name or "")
                    arguments = dict(fn_call.args or {})
                    result, status = await execute_registered_tool(
                        session_id=session_id,
                        workspace_id=workspace_id,
                        user_id=user_id,
                        tool_name=tool_name,
                        arguments=arguments,
                    )
                    executed_tools.append(tool_name)
                    contents.append(
                        types.Content(
                            role="tool",
                            parts=[
                                types.Part.from_function_response(
                                    name=tool_name,
                                    response={"result": result, "status": status},
                                )
                            ],
                        )
                    )

            raise RuntimeError("Maximum tool execution rounds reached.")

        # Path 2: Deterministic allowlisted tool check + FreeLLMAPI / Ollama / Demo fallback
        lower = message.lower()
        tool_context = ""
        verified_prefix = ""
        if any(k in lower for k in ["date", "time", "clock", "today"]):
            res, _ = await execute_registered_tool(session_id, workspace_id, user_id, "get_local_datetime", {})
            executed_tools.append("get_local_datetime")
            tool_context = f"\nVerified tool output (`get_local_datetime`): {res}"
            verified_prefix = f"Current Mac time: **{res['date']} {res['time']} ({res['timezone']})**.\n\n"
        elif any(k in lower for k in ["capabilit", "what can you", "currently control", "tools"]):
            res, _ = await execute_registered_tool(session_id, workspace_id, user_id, "get_agent_capabilities", {})
            executed_tools.append("get_agent_capabilities")
            tool_context = f"\nVerified tool output (`get_agent_capabilities`): {res}"
            verified_prefix = f"Registered tools: `{', '.join(res['available_tools'])}`.\n\n"

        llm_messages = [
            {
                "role": "system",
                "content": (
                    NEXUS_SYSTEM_INSTRUCTION
                    + "\nIf verified tool output is attached to the user message, use those exact facts and do NOT claim you lack access."
                ),
            }
        ]
        for item in history:
            role = "assistant" if item.role in ("assistant", "model", "agent") else "user"
            llm_messages.append({"role": role, "content": item.content})
        user_turn = f"{message}\n{tool_context}" if tool_context else message
        llm_messages.append({"role": "user", "content": user_turn})

        answer, model_used, provider_status = await ollama_service.chat(messages=llm_messages)
        if verified_prefix and ("cannot" in answer.lower() or "don't have" in answer.lower() or provider_status == "demo-fallback"):
            answer = verified_prefix + answer

        await repo.add_message(
            conv_id,
            "assistant",
            answer,
            metadata={"model": model_used, "tools_executed": executed_tools},
        )
        return {
            "session_id": session_id,
            "response": answer,
            "tools_executed": executed_tools,
            "model_used": model_used,
            "provider_status": provider_status,
        }


nexus_agent = NexusAgentService()
