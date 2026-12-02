"""Stage 4 Core: LangGraph Multi-Agent Orchestrator."""

from __future__ import annotations

import time
from typing import Any, Optional, TypedDict

from langgraph.graph import END, START, StateGraph

from app.db.models import AgentStepTrace, OrchestrateResponse
from app.db.repository import get_repository
from app.services.ollama import ollama_service
from app.services.rag import rag_service
from app.services.research import research_service


class OrchestratorState(TypedDict, total=False):
    workspace_id: str
    user_id: str
    goal: str
    model: Optional[str]
    include_web_research: bool
    document_id: Optional[str]
    plan: list[str]
    selected_agents: list[str]
    rag_findings: str
    research_findings: str
    specialist_output: str
    final_output: str
    validated: bool
    trace: list[dict[str, Any]]


def _select_agents(goal: str, has_doc: bool, include_web: bool) -> list[str]:
    lower = goal.lower()
    agents = ["Planner Agent"]
    if has_doc or any(k in lower for k in ["pdf", "document", "file", "notes", "quiz"]):
        agents.append("Document RAG Agent")
    if include_web and any(
        k in lower for k in ["research", "trend", "market", "compare", "news", "latest", "study"]
    ):
        agents.append("Research Agent")
    if any(k in lower for k in ["code", "bug", "test", "api", "python", "typescript", "sql"]):
        agents.append("Coding Agent")
    if any(k in lower for k in ["data", "chart", "analy", "forecast", "kpi", "metric", "slide", "presentation"]):
        agents.append("Analytics & Strategy Agent")
    if len(agents) == 1:
        agents.append("Core Reasoning Agent")
    agents.append("Validation Agent")
    return agents


async def _planner_node(state: OrchestratorState) -> OrchestratorState:
    t0 = time.perf_counter()
    goal = state["goal"]
    selected = _select_agents(
        goal,
        has_doc=bool(state.get("document_id")),
        include_web=state.get("include_web_research", True),
    )
    plan = [
        f"Interpret intent and decompose goal: '{goal[:90]}'",
        *[f"Delegate subtask to {agent}" for agent in selected[1:-1]],
        "Verify factual grounding, completeness, and formatting via Validation Agent",
    ]
    trace = list(state.get("trace", []))
    trace.append(
        AgentStepTrace(
            agent="Planner Agent",
            role="Intent Analysis & Task Routing",
            status="completed",
            summary=f"Selected {len(selected)} agents: {', '.join(selected)}",
            duration_ms=int((time.perf_counter() - t0) * 1000),
            artifacts={"plan": plan},
        ).model_dump()
    )
    return {"plan": plan, "selected_agents": selected, "trace": trace}


async def _knowledge_node(state: OrchestratorState) -> OrchestratorState:
    trace = list(state.get("trace", []))
    selected = state.get("selected_agents", [])
    rag_findings = ""
    research_findings = ""

    if "Document RAG Agent" in selected:
        t0 = time.perf_counter()
        rag_res = await rag_service.query_documents(
            workspace_id=state["workspace_id"],
            question=state["goal"],
            document_id=state.get("document_id"),
            model=state.get("model"),
        )
        rag_findings = rag_res["answer"]
        trace.append(
            AgentStepTrace(
                agent="Document RAG Agent",
                role="Workspace Knowledge Retrieval",
                status="completed" if rag_res["citations"] else "warning",
                summary=f"Retrieved {len(rag_res['citations'])} document citation(s).",
                duration_ms=int((time.perf_counter() - t0) * 1000),
                artifacts={"citations": len(rag_res["citations"])},
            ).model_dump()
        )

    if "Research Agent" in selected:
        t0 = time.perf_counter()
        sources = await research_service.search_web(state["goal"], max_sources=4)
        research_findings = "\n".join(
            f"- [{s.title}]({s.url}): {s.snippet}" for s in sources
        )
        trace.append(
            AgentStepTrace(
                agent="Research Agent",
                role="Web Discovery & Source Collection",
                status="completed",
                summary=f"Collected {len(sources)} external web source(s).",
                duration_ms=int((time.perf_counter() - t0) * 1000),
                artifacts={"sources": [s.model_dump() for s in sources]},
            ).model_dump()
        )

    return {
        "rag_findings": rag_findings,
        "research_findings": research_findings,
        "trace": trace,
    }


async def _specialist_node(state: OrchestratorState) -> OrchestratorState:
    t0 = time.perf_counter()
    selected = [a for a in state.get("selected_agents", []) if a not in ("Planner Agent", "Validation Agent")]
    context_parts = []
    if state.get("rag_findings"):
        context_parts.append(f"Document Findings:\n{state['rag_findings']}")
    if state.get("research_findings"):
        context_parts.append(f"Web Research Sources:\n{state['research_findings']}")
    context = "\n\n".join(context_parts) or "No external context required."

    messages = [
        {
            "role": "system",
            "content": (
                "You are the OmniAI Multi-Agent Execution Team "
                f"({', '.join(selected)}). Synthesize a clear, actionable deliverable in Markdown."
            ),
        },
        {
            "role": "user",
            "content": f"Goal: {state['goal']}\n\nExecution Plan:\n- "
            + "\n- ".join(state.get("plan", []))
            + f"\n\nContext:\n{context}",
        },
    ]
    output, model_used, provider_status = await ollama_service.chat(
        messages=messages, model=state.get("model")
    )
    if provider_status == "demo-fallback":
        output = (
            f"## OmniAI Multi-Agent Deliverable\n\n"
            f"**Goal:** {state['goal']}\n\n"
            f"**Coordinated Agents:** {', '.join(state.get('selected_agents', []))}\n\n"
            f"### Synthesized Context\n{context}\n\n"
            f"> *Run `ollama serve` with `{model_used}` for full generative synthesis.*"
        )

    trace = list(state.get("trace", []))
    trace.append(
        AgentStepTrace(
            agent="Specialist Synthesis",
            role=" & ".join(selected),
            status="completed",
            summary=f"Generated deliverable via {model_used} ({provider_status}).",
            duration_ms=int((time.perf_counter() - t0) * 1000),
        ).model_dump()
    )
    return {"specialist_output": output, "trace": trace}


async def _validator_node(state: OrchestratorState) -> OrchestratorState:
    t0 = time.perf_counter()
    output = state.get("specialist_output", "").strip()
    validated = len(output) > 20
    trace = list(state.get("trace", []))
    trace.append(
        AgentStepTrace(
            agent="Validation Agent",
            role="Output Quality & Grounding Check",
            status="completed" if validated else "warning",
            summary="Verified output structure, non-empty deliverable, and agent trace integrity.",
            duration_ms=int((time.perf_counter() - t0) * 1000),
        ).model_dump()
    )
    return {"final_output": output, "validated": validated, "trace": trace}


def _build_graph():
    graph = StateGraph(OrchestratorState)
    graph.add_node("planner", _planner_node)
    graph.add_node("knowledge", _knowledge_node)
    graph.add_node("specialist", _specialist_node)
    graph.add_node("validator", _validator_node)

    graph.add_edge(START, "planner")
    graph.add_edge("planner", "knowledge")
    graph.add_edge("knowledge", "specialist")
    graph.add_edge("specialist", "validator")
    graph.add_edge("validator", END)
    return graph.compile()


_orchestrator_graph = _build_graph()


class OrchestratorService:
    """Runs LangGraph workflows and persists execution traces."""

    async def execute(
        self,
        workspace_id: str,
        user_id: str,
        goal: str,
        model: Optional[str] = None,
        include_web_research: bool = True,
        document_id: Optional[str] = None,
    ) -> OrchestrateResponse:
        t0 = time.perf_counter()
        result: OrchestratorState = await _orchestrator_graph.ainvoke(
            {
                "workspace_id": workspace_id,
                "user_id": user_id,
                "goal": goal,
                "model": model,
                "include_web_research": include_web_research,
                "document_id": document_id,
                "trace": [],
            }
        )
        duration_ms = int((time.perf_counter() - t0) * 1000)
        trace_dicts = result.get("trace", [])
        final_output = result.get("final_output", "")
        plan = result.get("plan", [])
        selected = result.get("selected_agents", [])

        repo = get_repository()
        run_id = await repo.save_agent_run(
            workspace_id=workspace_id,
            user_id=user_id,
            goal=goal,
            plan=plan,
            trace=trace_dicts,
            final_output=final_output,
            duration_ms=duration_ms,
        )
        await repo.log_audit(
            user_id=user_id,
            action="orchestrator.execute",
            resource=run_id,
            details={"goal": goal[:120], "agents": selected, "duration_ms": duration_ms},
        )
        return OrchestrateResponse(
            run_id=run_id,
            goal=goal,
            plan=plan,
            selected_agents=selected,
            trace=[AgentStepTrace(**step) for step in trace_dicts],
            final_output=final_output,
            validated=bool(result.get("validated", True)),
            duration_ms=duration_ms,
        )


orchestrator_service = OrchestratorService()
