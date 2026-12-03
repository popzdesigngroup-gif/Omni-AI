"""Integration tests for OmniAI FastAPI backend (Stages 1-8 + Daily Assistant)."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db import repository as repo_mod
from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_omniai.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setenv("AUTH_MODE", "dev")
    monkeypatch.setenv("DEMO_FALLBACK", "true")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "")
    monkeypatch.setenv("FREELLMAPI_API_KEY", "")
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:1")
    get_settings.cache_clear()
    repo_mod._repo = None

    app = create_app()
    with TestClient(app) as tc:
        yield tc

    get_settings.cache_clear()
    repo_mod._repo = None


def test_health_and_status(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}

    status_res = client.get("/api/status")
    assert status_res.status_code == 200
    body = status_res.json()
    assert body["database"]["backend"] == "sqlite-dev-fallback"
    assert body["auth"]["mode"] == "dev"
    assert "ollama" in body


def test_stage1_chat_conversation_flow(client: TestClient):
    res = client.post(
        "/api/chat",
        json={"message": "Explain Retrieval-Augmented Generation briefly.", "mode": "chat"},
    )
    assert res.status_code == 200
    data = res.json()
    conv_id = data["conversation_id"]
    assert conv_id
    assert data["reply"]["role"] == "assistant"
    assert len(data["reply"]["content"]) > 10

    convs = client.get("/api/chat/conversations").json()
    assert any(c["id"] == conv_id for c in convs)

    msgs = client.get(f"/api/chat/conversations/{conv_id}/messages").json()
    assert len(msgs) == 2


def test_stage2_document_rag_and_study_artifacts(client: TestClient):
    sample_md = (
        "# Tamil Nadu EV Policy\n\n"
        "Electric vehicle charging infrastructure in Tamil Nadu is expanding rapidly "
        "along major highways and Chennai industrial corridors. Fast DC chargers reduce "
        "range anxiety for commercial fleets and two-wheelers.\n"
    ).encode("utf-8")

    upload = client.post(
        "/api/documents/upload",
        files={"file": ("tn_ev_notes.md", sample_md, "text/markdown")},
    )
    assert upload.status_code == 200
    doc = upload.json()
    assert doc["filename"] == "tn_ev_notes.md"
    assert doc["chunk_count"] >= 1

    rag_res = client.post(
        "/api/documents/query",
        json={"question": "What reduces range anxiety in Tamil Nadu?", "document_id": doc["id"]},
    )
    assert rag_res.status_code == 200
    q_data = rag_res.json()
    assert len(q_data["citations"]) >= 1
    assert "Tamil Nadu" in q_data["citations"][0]["excerpt"]

    study_res = client.post(
        f"/api/documents/{doc['id']}/study",
        json={"artifact_type": "notes"},
    )
    assert study_res.status_code == 200
    assert study_res.json()["artifact_type"] == "notes"

    del_res = client.delete(f"/api/documents/{doc['id']}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True


def test_stage3_research_and_stage4_orchestrator(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    from app.db.models import ResearchSource
    from app.services.research import research_service

    async def fake_search(query: str, max_sources: int = 5):
        return [
            ResearchSource(
                title="EV Charging Expansion Report",
                url="https://example.com/ev-charging",
                snippet=f"Mocked research evidence for {query}",
                domain="example.com",
            )
        ]

    monkeypatch.setattr(research_service, "search_web", fake_search)

    res = client.post(
        "/api/research",
        json={"topic": "EV charging trends in Tamil Nadu", "depth": "quick", "max_sources": 3},
    )
    assert res.status_code == 200
    report = res.json()
    assert report["topic"] == "EV charging trends in Tamil Nadu"
    assert len(report["sources"]) == 1

    orch = client.post(
        "/api/orchestrate",
        json={
            "goal": "Research EV charging trends in Tamil Nadu and prepare a slide presentation.",
            "include_web_research": True,
        },
    )
    assert orch.status_code == 200
    orch_data = orch.json()
    assert "Planner Agent" in orch_data["selected_agents"]
    assert "Research Agent" in orch_data["selected_agents"]
    assert "Validation Agent" in orch_data["selected_agents"]
    assert orch_data["validated"] is True
    assert len(orch_data["trace"]) >= 3


def test_modules_and_admin_endpoints(client: TestClient):
    mods = client.get("/api/modules").json()
    assert len(mods) >= 12
    slugs = {m["slug"] for m in mods}
    assert {"chat", "documents", "research", "orchestrator", "coding-agent", "data-analyst"}.issubset(slugs)

    invoke_res = client.post(
        "/api/modules/coding-agent/invoke",
        json={"prompt": "Write a health check route in FastAPI."},
    )
    assert invoke_res.status_code == 200
    assert invoke_res.json()["module"] == "coding-agent"

    patch_res = client.patch(
        "/api/admin/modules/image-studio",
        json={"enabled": False, "default_model": "llama3.2:latest"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["enabled"] is False

    overview = client.get("/api/admin/overview").json()
    assert "metrics" in overview
    assert len(overview["audit_logs"]) >= 1


def test_supabase_es256_jwks_auth_flow(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    from types import SimpleNamespace
    from cryptography.hazmat.primitives.asymmetric import ec
    import jwt as pyjwt
    from app.core import auth as auth_mod

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()

    db_file = tmp_path / "test_auth.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setenv("AUTH_MODE", "supabase")
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    monkeypatch.setenv("SUPABASE_JWKS_URL", "https://example.supabase.co/auth/v1/.well-known/jwks.json")
    get_settings.cache_clear()
    auth_mod._get_jwks_client.cache_clear()
    repo_mod._repo = None

    monkeypatch.setattr(
        auth_mod,
        "_get_jwks_client",
        lambda _url: SimpleNamespace(get_signing_key_from_jwt=lambda _tok: SimpleNamespace(key=public_key)),
    )

    token = pyjwt.encode(
        {"sub": "user-123", "email": "dev@omniai.test", "role": "authenticated", "aud": "authenticated"},
        private_key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )

    with TestClient(create_app()) as tc:
        unauth = tc.get("/api/chat/conversations")
        assert unauth.status_code == 401

        authed = tc.get("/api/chat/conversations", headers={"Authorization": f"Bearer {token}"})
        assert authed.status_code == 200
        assert authed.json() == []

    get_settings.cache_clear()
    repo_mod._repo = None


def test_daily_news_tasks_and_coding_assistant(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    from app.db.models import NewsItem
    from app.services.daily import daily_service

    async def fake_news(topic: str = "technology", limit: int = 6):
        return [
            NewsItem(
                title=f"AI Breakthrough in {topic}",
                url="https://example.com/news/1",
                source="Example Wire",
                published_at="2026-12-03",
                summary="Mocked headline",
            )
        ]

    monkeypatch.setattr(daily_service, "fetch_news", fake_news)

    news_res = client.get("/api/daily/news?topic=ai")
    assert news_res.status_code == 200
    assert len(news_res.json()) == 1

    created = client.post(
        "/api/daily/tasks",
        json={"title": "Review Jarvis neural graph PR", "priority": "high", "due_label": "Today 5 PM"},
    )
    assert created.status_code == 200
    task = created.json()
    assert task["completed"] is False

    patched = client.patch(f"/api/daily/tasks/{task['id']}", json={"completed": True})
    assert patched.status_code == 200
    assert patched.json()["completed"] is True

    brief = client.get("/api/daily/briefing?topic=ai")
    assert brief.status_code == 200
    assert "briefing" in brief.json()

    code_res = client.post(
        "/api/daily/code",
        json={"prompt": "Write a fibonacci function", "language": "python", "task_type": "generate"},
    )
    assert code_res.status_code == 200
    assert code_res.json()["language"] == "python"

    screen_res = client.post(
        "/api/daily/screen",
        json={
            "image_data_url": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==",
            "question": "What is on screen?",
        },
    )
    assert screen_res.status_code == 200
    assert "analysis" in screen_res.json()

    deleted = client.delete(f"/api/daily/tasks/{task['id']}")
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True


def test_mac_bridge_sandbox_and_social_approval(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    from types import SimpleNamespace
    from app.services import mac_bridge as mac_mod

    sandbox = tmp_path / "JarvisWorkspace"
    sandbox.mkdir()
    csv_file = sandbox / "sales.csv"
    csv_file.write_text("month,revenue\nJan,12000\nFeb,15400\n", encoding="utf-8")

    monkeypatch.setenv("JARVIS_WORKSPACE_DIR", str(sandbox))
    get_settings.cache_clear()

    # 1. Status & workspace listing
    st = client.get("/api/mac/status")
    assert st.status_code == 200
    assert len(st.json()["mcp_tools"]) >= 5

    ws = client.get("/api/mac/workspace")
    assert ws.status_code == 200
    assert any(f["relative_path"] == "sales.csv" for f in ws.json()["files"])

    # 2. Path traversal blocked with 403
    trav = client.post(
        "/api/mac/workspace/analyze",
        json={"relative_path": "../../etc/passwd", "question": "Read this"},
    )
    assert trav.status_code == 403

    # 3. Sandboxed CSV analysis works
    ana = client.post(
        "/api/mac/workspace/analyze",
        json={"relative_path": "sales.csv", "question": "Summarize revenue"},
    )
    assert ana.status_code == 200
    assert ana.json()["relative_path"] == "sales.csv"

    # 4. Mac app allowlist + mocked subprocess launch
    bad_app = client.post("/api/mac/app", json={"app_name": "evil_binary"})
    assert bad_app.status_code == 400

    monkeypatch.setattr(mac_mod.subprocess, "run", lambda *a, **kw: SimpleNamespace(returncode=0, stdout="", stderr=""))
    ok_app = client.post("/api/mac/app", json={"app_name": "vscode"})
    assert ok_app.status_code == 200
    assert ok_app.json()["target"] == "Visual Studio Code"

    # 5. Social media draft -> human approval workflow
    draft_res = client.post(
        "/api/mac/social/draft",
        json={"topic": "OmniAI Jarvis Launch", "platform": "linkedin"},
    )
    assert draft_res.status_code == 200
    draft = draft_res.json()
    assert draft["status"] == "pending_approval"

    app_res = client.post(f"/api/mac/social/{draft['id']}/approve")
    assert app_res.status_code == 200
    assert app_res.json()["draft"]["status"] == "approved"

    del_res = client.delete(f"/api/mac/social/{draft['id']}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True


def test_nexus_gemini_tool_calling_and_memory(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    from types import SimpleNamespace
    from app.services import nexus_agent as nexus_mod

    # 1. Verify tools list endpoint
    tools_res = client.get("/api/nexus/tools")
    assert tools_res.status_code == 200
    assert "get_local_datetime" in tools_res.json()["registered_tools"]

    # 2. Mock native google-genai multi-round function calling
    calls = {"count": 0}

    class FakeModels:
        async def generate_content(self, **_kwargs):
            calls["count"] += 1
            if calls["count"] == 1:
                return SimpleNamespace(
                    function_calls=[SimpleNamespace(name="get_local_datetime", args={})],
                    candidates=[SimpleNamespace(content=nexus_mod.types.Content(role="model", parts=[nexus_mod.types.Part.from_text(text="call tool")]))],
                    text="",
                )
            return SimpleNamespace(
                function_calls=[],
                candidates=[],
                text="Your Mac local time was checked via get_local_datetime.",
            )

    monkeypatch.setenv("GEMINI_API_KEY", "fake-gemini-key")
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    get_settings.cache_clear()
    monkeypatch.setattr(
        nexus_mod.nexus_agent,
        "_create_gemini_client",
        lambda _key: SimpleNamespace(aio=SimpleNamespace(models=FakeModels())),
    )

    chat_res = client.post(
        "/api/nexus/chat",
        json={"session_id": "test-session", "message": "What is the current date and time?"},
    )
    assert chat_res.status_code == 200
    body = chat_res.json()
    assert body["session_id"] == "test-session"
    assert body["tools_executed"] == ["get_local_datetime"]
    assert body["provider_status"] == "gemini-live"

    logs_res = client.get("/api/nexus/logs?session_id=test-session")
    assert logs_res.status_code == 200
    assert any(l["tool_name"] == "get_local_datetime" and l["status"] == "success" for l in logs_res.json())

    # 3. Verify unregistered tool is rejected cleanly in execution_logs
    import asyncio
    res, st = asyncio.run(
        nexus_mod.execute_registered_tool(
            "test-session", "00000000-0000-0000-0000-000000000001", "u1", "evil_shell", {}
        )
    )
    assert st == "failed"
    assert "Tool not registered" in res["error"]

    # 4. Verify conversation memory persists across turns in fallback mode too
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("LLM_PROVIDER", "auto")
    get_settings.cache_clear()
    m1 = client.post("/api/nexus/chat", json={"session_id": "mem-session", "message": "My project is called ChargeMate."})
    assert m1.status_code == 200
    msgs = client.get("/api/chat/conversations/mem-session/messages").json()
    assert any("ChargeMate" in m["content"] for m in msgs)
