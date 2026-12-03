"""Unified async database repository supporting PostgreSQL+pgvector and SQLite fallback."""

from __future__ import annotations

import json
import math
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

import aiosqlite

from app.core.config import get_settings
from app.db.models import (
    ChatMessageRecord,
    ConversationSummary,
    DailyTaskRecord,
    DocumentRecord,
    ModuleSpec,
    ResearchReportRecord,
    ResearchSource,
    SocialDraftRecord,
)
from app.services.registry import DEFAULT_MODULES

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:  # pragma: no cover
    psycopg = None  # type: ignore
    dict_row = None  # type: ignore


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


class DatabaseRepository:
    """Repository abstracting PostgreSQL+pgvector and local SQLite persistence."""

    def __init__(self, database_url: str | None = None) -> None:
        settings = get_settings()
        self.database_url = database_url or settings.database_url
        self._sqlite_path = self._parse_sqlite_path(self.database_url)

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgres")

    @staticmethod
    def _parse_sqlite_path(url: str) -> str:
        if url.startswith("sqlite:///"):
            return url.removeprefix("sqlite:///")
        return "./omniai_dev.db"

    async def init(self) -> None:
        if self.is_postgres:
            await self._init_postgres()
        else:
            await self._init_sqlite()

    async def _init_sqlite(self) -> None:
        async with aiosqlite.connect(self._sqlite_path) as db:
            await db.executescript(
                """
                PRAGMA foreign_keys = ON;
                CREATE TABLE IF NOT EXISTS conversations (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    module_slug TEXT NOT NULL,
                    model_name TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS messages (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    metadata TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS documents (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    mime_type TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    storage_path TEXT,
                    chunk_count INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'ready',
                    summary TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS document_chunks (
                    id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                    chunk_index INTEGER NOT NULL,
                    content TEXT NOT NULL,
                    embedding TEXT NOT NULL,
                    metadata TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS research_reports (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    topic TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    report_markdown TEXT NOT NULL,
                    sources TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS agent_runs (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    goal TEXT NOT NULL,
                    status TEXT NOT NULL,
                    plan TEXT NOT NULL DEFAULT '[]',
                    trace TEXT NOT NULL DEFAULT '[]',
                    final_output TEXT,
                    duration_ms INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS module_configs (
                    slug TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    stage INTEGER NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    default_model TEXT NOT NULL,
                    config TEXT NOT NULL DEFAULT '{}',
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT,
                    action TEXT NOT NULL,
                    resource TEXT NOT NULL,
                    details TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS daily_tasks (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    priority TEXT NOT NULL DEFAULT 'medium',
                    due_label TEXT,
                    completed INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS social_drafts (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    platform TEXT NOT NULL,
                    topic TEXT NOT NULL,
                    content TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending_approval',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS execution_logs (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    tool_name TEXT NOT NULL,
                    arguments TEXT NOT NULL DEFAULT '{}',
                    result TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )
            now = _utc_now()
            for mod in DEFAULT_MODULES:
                await db.execute(
                    """
                    INSERT OR IGNORE INTO module_configs (slug, name, stage, enabled, default_model, config, updated_at)
                    VALUES (?, ?, ?, ?, ?, '{}', ?)
                    """,
                    (mod.slug, mod.name, mod.stage, 1 if mod.enabled else 0, mod.default_model, now),
                )
            await db.commit()

    async def _init_postgres(self) -> None:
        if psycopg is None:
            raise RuntimeError("psycopg is required for PostgreSQL mode.")
        async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
            async with conn.cursor() as cur:
                for mod in DEFAULT_MODULES:
                    await cur.execute(
                        """
                        INSERT INTO public.module_configs (slug, name, stage, enabled, default_model, config)
                        VALUES (%s, %s, %s, %s, %s, '{}'::jsonb)
                        ON CONFLICT (slug) DO NOTHING
                        """,
                        (mod.slug, mod.name, mod.stage, mod.enabled, mod.default_model),
                    )
            await conn.commit()

    # --- Conversations & Messages ---

    async def create_conversation(
        self,
        workspace_id: str,
        user_id: str,
        title: str,
        module_slug: str,
        model_name: str,
    ) -> ConversationSummary:
        conv_id = str(uuid.uuid4())
        now = _utc_now()
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.conversations (id, workspace_id, user_id, title, module_slug, model_name)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        """,
                        (conv_id, workspace_id, user_id, title, module_slug, model_name),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    INSERT INTO conversations (id, workspace_id, user_id, title, module_slug, model_name, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (conv_id, workspace_id, user_id, title, module_slug, model_name, now, now),
                )
                await db.commit()
        return ConversationSummary(
            id=conv_id,
            title=title,
            module_slug=module_slug,
            model_name=model_name,
            created_at=now,
            updated_at=now,
        )

    async def list_conversations(self, workspace_id: str, limit: int = 30) -> list[ConversationSummary]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id::text, title, module_slug, model_name, created_at::text, updated_at::text
                        FROM public.conversations
                        WHERE workspace_id = %s
                        ORDER BY updated_at DESC
                        LIMIT %s
                        """,
                        (workspace_id, limit),
                    )
                    rows = await cur.fetchall()
                    return [ConversationSummary(**r) for r in rows]
        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                """
                SELECT id, title, module_slug, model_name, created_at, updated_at
                FROM conversations
                WHERE workspace_id = ?
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (workspace_id, limit),
            ) as cursor:
                rows = await cursor.fetchall()
                return [ConversationSummary(**dict(r)) for r in rows]

    async def add_message(
        self,
        conversation_id: str,
        role: str,
        content: str,
        metadata: Optional[dict[str, Any]] = None,
    ) -> ChatMessageRecord:
        msg_id = str(uuid.uuid4())
        now = _utc_now()
        meta = metadata or {}
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.messages (id, conversation_id, role, content, metadata)
                        VALUES (%s, %s, %s, %s, %s::jsonb)
                        """,
                        (msg_id, conversation_id, role, content, json.dumps(meta)),
                    )
                    await cur.execute(
                        "UPDATE public.conversations SET updated_at = now() WHERE id = %s",
                        (conversation_id,),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    INSERT INTO messages (id, conversation_id, role, content, metadata, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (msg_id, conversation_id, role, content, json.dumps(meta), now),
                )
                await db.execute(
                    "UPDATE conversations SET updated_at = ? WHERE id = ?",
                    (now, conversation_id),
                )
                await db.commit()
        return ChatMessageRecord(
            id=msg_id,
            conversation_id=conversation_id,
            role=role,  # type: ignore[arg-type]
            content=content,
            metadata=meta,
            created_at=now,
        )

    async def get_messages(self, conversation_id: str, limit: int = 50) -> list[ChatMessageRecord]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id::text, conversation_id::text, role, content, metadata, created_at::text
                        FROM public.messages
                        WHERE conversation_id = %s
                        ORDER BY created_at ASC
                        LIMIT %s
                        """,
                        (conversation_id, limit),
                    )
                    rows = await cur.fetchall()
                    return [ChatMessageRecord(**r) for r in rows]
        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                """
                SELECT id, conversation_id, role, content, metadata, created_at
                FROM messages
                WHERE conversation_id = ?
                ORDER BY created_at ASC
                LIMIT ?
                """,
                (conversation_id, limit),
            ) as cursor:
                rows = await cursor.fetchall()
                result = []
                for r in rows:
                    d = dict(r)
                    d["metadata"] = json.loads(d["metadata"] or "{}")
                    result.append(ChatMessageRecord(**d))
                return result

    # --- Documents & Vector Chunks ---

    async def create_document_with_chunks(
        self,
        workspace_id: str,
        user_id: str,
        filename: str,
        mime_type: str,
        size_bytes: int,
        summary: str,
        chunks: list[tuple[str, list[float], dict[str, Any]]],
        storage_path: Optional[str] = None,
    ) -> DocumentRecord:
        doc_id = str(uuid.uuid4())
        now = _utc_now()
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.documents
                            (id, workspace_id, user_id, filename, mime_type, size_bytes, storage_path, chunk_count, status, summary)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'ready', %s)
                        """,
                        (doc_id, workspace_id, user_id, filename, mime_type, size_bytes, storage_path, len(chunks), summary),
                    )
                    for idx, (text, vec, meta) in enumerate(chunks):
                        vec_literal = "[" + ",".join(f"{v:.6f}" for v in vec) + "]"
                        await cur.execute(
                            """
                            INSERT INTO public.document_chunks (id, document_id, chunk_index, content, embedding, metadata)
                            VALUES (%s, %s, %s, %s, %s::vector, %s::jsonb)
                            """,
                            (str(uuid.uuid4()), doc_id, idx, text, vec_literal, json.dumps(meta)),
                        )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    INSERT INTO documents
                        (id, workspace_id, user_id, filename, mime_type, size_bytes, storage_path, chunk_count, status, summary, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?)
                    """,
                    (doc_id, workspace_id, user_id, filename, mime_type, size_bytes, storage_path, len(chunks), summary, now),
                )
                for idx, (text, vec, meta) in enumerate(chunks):
                    await db.execute(
                        """
                        INSERT INTO document_chunks (id, document_id, chunk_index, content, embedding, metadata, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (str(uuid.uuid4()), doc_id, idx, text, json.dumps(vec), json.dumps(meta), now),
                    )
                await db.commit()
        return DocumentRecord(
            id=doc_id,
            filename=filename,
            mime_type=mime_type,
            size_bytes=size_bytes,
            chunk_count=len(chunks),
            status="ready",
            summary=summary,
            storage_path=storage_path,
            created_at=now,
        )

    async def list_documents(self, workspace_id: str) -> list[DocumentRecord]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id::text, filename, mime_type, size_bytes, chunk_count, status, summary, storage_path, created_at::text
                        FROM public.documents
                        WHERE workspace_id = %s
                        ORDER BY created_at DESC
                        """,
                        (workspace_id,),
                    )
                    rows = await cur.fetchall()
                    return [DocumentRecord(**r) for r in rows]
        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                """
                SELECT id, filename, mime_type, size_bytes, chunk_count, status, summary, storage_path, created_at
                FROM documents
                WHERE workspace_id = ?
                ORDER BY created_at DESC
                """,
                (workspace_id,),
            ) as cursor:
                rows = await cursor.fetchall()
                return [DocumentRecord(**dict(r)) for r in rows]

    async def get_document_chunks(self, document_id: str) -> list[dict[str, Any]]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id::text, document_id::text, chunk_index, content, metadata
                        FROM public.document_chunks
                        WHERE document_id = %s
                        ORDER BY chunk_index ASC
                        """,
                        (document_id,),
                    )
                    return list(await cur.fetchall())
        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                """
                SELECT id, document_id, chunk_index, content, metadata
                FROM document_chunks
                WHERE document_id = ?
                ORDER BY chunk_index ASC
                """,
                (document_id,),
            ) as cursor:
                rows = await cursor.fetchall()
                out = []
                for r in rows:
                    d = dict(r)
                    d["metadata"] = json.loads(d["metadata"] or "{}")
                    out.append(d)
                return out

    async def search_similar_chunks(
        self,
        workspace_id: str,
        query_embedding: list[float],
        top_k: int = 4,
        document_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        if self.is_postgres:
            vec_literal = "[" + ",".join(f"{v:.6f}" for v in query_embedding) + "]"
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    if document_id:
                        await cur.execute(
                            """
                            SELECT dc.id::text, dc.document_id::text, d.filename, dc.chunk_index, dc.content, dc.metadata,
                                   1 - (dc.embedding <=> %s::vector) AS similarity
                            FROM public.document_chunks dc
                            JOIN public.documents d ON d.id = dc.document_id
                            WHERE d.workspace_id = %s AND dc.document_id = %s
                            ORDER BY dc.embedding <=> %s::vector
                            LIMIT %s
                            """,
                            (vec_literal, workspace_id, document_id, vec_literal, top_k),
                        )
                    else:
                        await cur.execute(
                            """
                            SELECT dc.id::text, dc.document_id::text, d.filename, dc.chunk_index, dc.content, dc.metadata,
                                   1 - (dc.embedding <=> %s::vector) AS similarity
                            FROM public.document_chunks dc
                            JOIN public.documents d ON d.id = dc.document_id
                            WHERE d.workspace_id = %s
                            ORDER BY dc.embedding <=> %s::vector
                            LIMIT %s
                            """,
                            (vec_literal, workspace_id, vec_literal, top_k),
                        )
                    return list(await cur.fetchall())

        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            query = """
                SELECT dc.id, dc.document_id, d.filename, dc.chunk_index, dc.content, dc.embedding, dc.metadata
                FROM document_chunks dc
                JOIN documents d ON d.id = dc.document_id
                WHERE d.workspace_id = ?
            """
            params: list[Any] = [workspace_id]
            if document_id:
                query += " AND dc.document_id = ?"
                params.append(document_id)
            async with db.execute(query, params) as cursor:
                rows = await cursor.fetchall()
                scored = []
                for r in rows:
                    vec = json.loads(r["embedding"])
                    sim = _cosine_similarity(query_embedding, vec)
                    scored.append(
                        {
                            "id": r["id"],
                            "document_id": r["document_id"],
                            "filename": r["filename"],
                            "chunk_index": r["chunk_index"],
                            "content": r["content"],
                            "metadata": json.loads(r["metadata"] or "{}"),
                            "similarity": round(float(sim), 4),
                        }
                    )
                scored.sort(key=lambda item: item["similarity"], reverse=True)
                return scored[:top_k]

    async def delete_document(self, workspace_id: str, document_id: str) -> bool:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        "DELETE FROM public.documents WHERE id = %s AND workspace_id = %s",
                        (document_id, workspace_id),
                    )
                    deleted = cur.rowcount > 0
                await conn.commit()
                return deleted
        async with aiosqlite.connect(self._sqlite_path) as db:
            cur = await db.execute(
                "DELETE FROM documents WHERE id = ? AND workspace_id = ?",
                (document_id, workspace_id),
            )
            await db.commit()
            return cur.rowcount > 0

    # --- Research Reports ---

    async def save_research_report(
        self,
        workspace_id: str,
        user_id: str,
        topic: str,
        summary: str,
        report_markdown: str,
        sources: list[ResearchSource],
    ) -> ResearchReportRecord:
        rep_id = str(uuid.uuid4())
        now = _utc_now()
        sources_json = [s.model_dump() for s in sources]
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.research_reports (id, workspace_id, user_id, topic, summary, report_markdown, sources)
                        VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
                        """,
                        (rep_id, workspace_id, user_id, topic, summary, report_markdown, json.dumps(sources_json)),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    INSERT INTO research_reports (id, workspace_id, user_id, topic, summary, report_markdown, sources, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (rep_id, workspace_id, user_id, topic, summary, report_markdown, json.dumps(sources_json), now),
                )
                await db.commit()
        return ResearchReportRecord(
            id=rep_id,
            topic=topic,
            summary=summary,
            report_markdown=report_markdown,
            sources=sources,
            created_at=now,
        )

    async def list_research_reports(self, workspace_id: str, limit: int = 20) -> list[ResearchReportRecord]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id::text, topic, summary, report_markdown, sources, created_at::text
                        FROM public.research_reports
                        WHERE workspace_id = %s
                        ORDER BY created_at DESC
                        LIMIT %s
                        """,
                        (workspace_id, limit),
                    )
                    rows = await cur.fetchall()
                    return [ResearchReportRecord(**r) for r in rows]
        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                """
                SELECT id, topic, summary, report_markdown, sources, created_at
                FROM research_reports
                WHERE workspace_id = ?
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (workspace_id, limit),
            ) as cursor:
                rows = await cursor.fetchall()
                out = []
                for r in rows:
                    d = dict(r)
                    d["sources"] = json.loads(d["sources"] or "[]")
                    out.append(ResearchReportRecord(**d))
                return out

    # --- Agent Runs, Modules & Audit Logs ---

    async def save_agent_run(
        self,
        workspace_id: str,
        user_id: str,
        goal: str,
        plan: list[str],
        trace: list[dict[str, Any]],
        final_output: str,
        duration_ms: int,
    ) -> str:
        run_id = str(uuid.uuid4())
        now = _utc_now()
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.agent_runs (id, workspace_id, user_id, goal, status, plan, trace, final_output, duration_ms)
                        VALUES (%s, %s, %s, %s, 'completed', %s::jsonb, %s::jsonb, %s, %s)
                        """,
                        (run_id, workspace_id, user_id, goal, json.dumps(plan), json.dumps(trace), final_output, duration_ms),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    INSERT INTO agent_runs (id, workspace_id, user_id, goal, status, plan, trace, final_output, duration_ms, created_at)
                    VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?)
                    """,
                    (run_id, workspace_id, user_id, goal, json.dumps(plan), json.dumps(trace), final_output, duration_ms, now),
                )
                await db.commit()
        return run_id

    async def list_agent_runs(self, workspace_id: str, limit: int = 15) -> list[dict[str, Any]]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id::text, goal, status, plan, trace, final_output, duration_ms, created_at::text
                        FROM public.agent_runs
                        WHERE workspace_id = %s
                        ORDER BY created_at DESC
                        LIMIT %s
                        """,
                        (workspace_id, limit),
                    )
                    return list(await cur.fetchall())
        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                """
                SELECT id, goal, status, plan, trace, final_output, duration_ms, created_at
                FROM agent_runs
                WHERE workspace_id = ?
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (workspace_id, limit),
            ) as cursor:
                rows = await cursor.fetchall()
                out = []
                for r in rows:
                    d = dict(r)
                    d["plan"] = json.loads(d["plan"] or "[]")
                    d["trace"] = json.loads(d["trace"] or "[]")
                    out.append(d)
                return out

    async def list_modules(self) -> list[ModuleSpec]:
        overrides: dict[str, dict[str, Any]] = {}
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute("SELECT slug, enabled, default_model FROM public.module_configs")
                    for r in await cur.fetchall():
                        overrides[r["slug"]] = r
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                db.row_factory = aiosqlite.Row
                async with db.execute("SELECT slug, enabled, default_model FROM module_configs") as cursor:
                    for r in await cursor.fetchall():
                        overrides[r["slug"]] = {
                            "enabled": bool(r["enabled"]),
                            "default_model": r["default_model"],
                        }

        modules: list[ModuleSpec] = []
        for mod in DEFAULT_MODULES:
            ov = overrides.get(mod.slug)
            if ov:
                modules.append(
                    mod.model_copy(
                        update={
                            "enabled": bool(ov["enabled"]),
                            "default_model": ov["default_model"],
                        }
                    )
                )
            else:
                modules.append(mod)
        return modules

    async def update_module_config(
        self,
        slug: str,
        enabled: Optional[bool] = None,
        default_model: Optional[str] = None,
        config: Optional[dict[str, Any]] = None,
    ) -> Optional[ModuleSpec]:
        modules = {m.slug: m for m in await self.list_modules()}
        target = modules.get(slug)
        if not target:
            return None
        new_enabled = target.enabled if enabled is None else enabled
        new_model = target.default_model if default_model is None else default_model
        now = _utc_now()
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        UPDATE public.module_configs
                        SET enabled = %s, default_model = %s, config = COALESCE(%s::jsonb, config), updated_at = now()
                        WHERE slug = %s
                        """,
                        (new_enabled, new_model, json.dumps(config) if config is not None else None, slug),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    UPDATE module_configs
                    SET enabled = ?, default_model = ?, updated_at = ?
                    WHERE slug = ?
                    """,
                    (1 if new_enabled else 0, new_model, now, slug),
                )
                await db.commit()
        return target.model_copy(update={"enabled": new_enabled, "default_model": new_model})

    async def log_audit(
        self,
        user_id: str,
        action: str,
        resource: str,
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        log_id = str(uuid.uuid4())
        now = _utc_now()
        payload = details or {}
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.audit_logs (id, user_id, action, resource, details)
                        VALUES (%s, %s, %s, %s, %s::jsonb)
                        """,
                        (log_id, user_id, action, resource, json.dumps(payload)),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    INSERT INTO audit_logs (id, user_id, action, resource, details, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (log_id, user_id, action, resource, json.dumps(payload), now),
                )
                await db.commit()

    async def get_admin_overview(self, workspace_id: str) -> dict[str, Any]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute("SELECT COUNT(*) AS c FROM public.conversations WHERE workspace_id = %s", (workspace_id,))
                    conv_count = (await cur.fetchone())["c"]
                    await cur.execute("SELECT COUNT(*) AS c FROM public.messages")
                    msg_count = (await cur.fetchone())["c"]
                    await cur.execute("SELECT COUNT(*) AS c FROM public.documents WHERE workspace_id = %s", (workspace_id,))
                    doc_count = (await cur.fetchone())["c"]
                    await cur.execute("SELECT COUNT(*) AS c FROM public.research_reports WHERE workspace_id = %s", (workspace_id,))
                    res_count = (await cur.fetchone())["c"]
                    await cur.execute("SELECT COUNT(*) AS c FROM public.agent_runs WHERE workspace_id = %s", (workspace_id,))
                    run_count = (await cur.fetchone())["c"]
                    await cur.execute(
                        "SELECT id::text, user_id::text, action, resource, details, created_at::text FROM public.audit_logs ORDER BY created_at DESC LIMIT 20"
                    )
                    logs = list(await cur.fetchall())
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                db.row_factory = aiosqlite.Row
                conv_count = (await (await db.execute("SELECT COUNT(*) FROM conversations WHERE workspace_id = ?", (workspace_id,))).fetchone())[0]
                msg_count = (await (await db.execute("SELECT COUNT(*) FROM messages")).fetchone())[0]
                doc_count = (await (await db.execute("SELECT COUNT(*) FROM documents WHERE workspace_id = ?", (workspace_id,))).fetchone())[0]
                res_count = (await (await db.execute("SELECT COUNT(*) FROM research_reports WHERE workspace_id = ?", (workspace_id,))).fetchone())[0]
                run_count = (await (await db.execute("SELECT COUNT(*) FROM agent_runs WHERE workspace_id = ?", (workspace_id,))).fetchone())[0]
                rows = await (await db.execute("SELECT id, user_id, action, resource, details, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 20")).fetchall()
                logs = []
                for r in rows:
                    d = dict(r)
                    d["details"] = json.loads(d["details"] or "{}")
                    logs.append(d)

        return {
            "metrics": {
                "conversations": conv_count,
                "messages": msg_count,
                "documents": doc_count,
                "research_reports": res_count,
                "agent_runs": run_count,
            },
            "audit_logs": logs,
        }

    # --- Daily Tasks ---

    async def create_daily_task(
        self,
        workspace_id: str,
        user_id: str,
        title: str,
        priority: str = "medium",
        due_label: Optional[str] = None,
    ) -> DailyTaskRecord:
        task_id = str(uuid.uuid4())
        now = _utc_now()
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.daily_tasks (id, workspace_id, user_id, title, priority, due_label, completed)
                        VALUES (%s, %s, %s, %s, %s, %s, false)
                        """,
                        (task_id, workspace_id, user_id, title, priority, due_label),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    INSERT INTO daily_tasks (id, workspace_id, user_id, title, priority, due_label, completed, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
                    """,
                    (task_id, workspace_id, user_id, title, priority, due_label, now),
                )
                await db.commit()
        return DailyTaskRecord(
            id=task_id,
            title=title,
            priority=priority,  # type: ignore[arg-type]
            due_label=due_label,
            completed=False,
            created_at=now,
        )

    async def list_daily_tasks(self, workspace_id: str) -> list[DailyTaskRecord]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id::text, title, priority, due_label, completed, created_at::text
                        FROM public.daily_tasks
                        WHERE workspace_id = %s
                        ORDER BY completed ASC, created_at DESC
                        """,
                        (workspace_id,),
                    )
                    return [DailyTaskRecord(**r) for r in await cur.fetchall()]
        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                """
                SELECT id, title, priority, due_label, completed, created_at
                FROM daily_tasks
                WHERE workspace_id = ?
                ORDER BY completed ASC, created_at DESC
                """,
                (workspace_id,),
            ) as cursor:
                rows = await cursor.fetchall()
                return [
                    DailyTaskRecord(
                        id=r["id"],
                        title=r["title"],
                        priority=r["priority"],
                        due_label=r["due_label"],
                        completed=bool(r["completed"]),
                        created_at=r["created_at"],
                    )
                    for r in rows
                ]

    async def update_daily_task(
        self,
        workspace_id: str,
        task_id: str,
        completed: Optional[bool] = None,
        title: Optional[str] = None,
    ) -> Optional[DailyTaskRecord]:
        tasks = await self.list_daily_tasks(workspace_id)
        target = next((t for t in tasks if t.id == task_id), None)
        if not target:
            return None
        new_completed = target.completed if completed is None else completed
        new_title = target.title if title is None else title
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        "UPDATE public.daily_tasks SET completed = %s, title = %s WHERE id = %s AND workspace_id = %s",
                        (new_completed, new_title, task_id, workspace_id),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    "UPDATE daily_tasks SET completed = ?, title = ? WHERE id = ? AND workspace_id = ?",
                    (1 if new_completed else 0, new_title, task_id, workspace_id),
                )
                await db.commit()
        return target.model_copy(update={"completed": new_completed, "title": new_title})

    async def delete_daily_task(self, workspace_id: str, task_id: str) -> bool:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        "DELETE FROM public.daily_tasks WHERE id = %s AND workspace_id = %s",
                        (task_id, workspace_id),
                    )
                    deleted = cur.rowcount > 0
                await conn.commit()
                return deleted
        async with aiosqlite.connect(self._sqlite_path) as db:
            cur = await db.execute(
                "DELETE FROM daily_tasks WHERE id = ? AND workspace_id = ?",
                (task_id, workspace_id),
            )
            await db.commit()
            return cur.rowcount > 0

    # --- Social Drafts (Human-in-the-loop Approval Queue) ---

    async def create_social_draft(
        self,
        workspace_id: str,
        user_id: str,
        platform: str,
        topic: str,
        content: str,
    ) -> SocialDraftRecord:
        draft_id = str(uuid.uuid4())
        now = _utc_now()
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.social_drafts (id, workspace_id, user_id, platform, topic, content, status)
                        VALUES (%s, %s, %s, %s, %s, %s, 'pending_approval')
                        """,
                        (draft_id, workspace_id, user_id, platform, topic, content),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    """
                    INSERT INTO social_drafts (id, workspace_id, user_id, platform, topic, content, status, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'pending_approval', ?, ?)
                    """,
                    (draft_id, workspace_id, user_id, platform, topic, content, now, now),
                )
                await db.commit()
        return SocialDraftRecord(
            id=draft_id,
            platform=platform,  # type: ignore[arg-type]
            topic=topic,
            content=content,
            status="pending_approval",
            created_at=now,
            updated_at=now,
        )

    async def list_social_drafts(self, workspace_id: str) -> list[SocialDraftRecord]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id::text, platform, topic, content, status, created_at::text, updated_at::text
                        FROM public.social_drafts
                        WHERE workspace_id = %s
                        ORDER BY updated_at DESC
                        """,
                        (workspace_id,),
                    )
                    return [SocialDraftRecord(**r) for r in await cur.fetchall()]
        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                """
                SELECT id, platform, topic, content, status, created_at, updated_at
                FROM social_drafts
                WHERE workspace_id = ?
                ORDER BY updated_at DESC
                """,
                (workspace_id,),
            ) as cursor:
                rows = await cursor.fetchall()
                return [SocialDraftRecord(**dict(r)) for r in rows]

    async def update_social_draft_status(
        self,
        workspace_id: str,
        draft_id: str,
        status: str,
    ) -> Optional[SocialDraftRecord]:
        drafts = await self.list_social_drafts(workspace_id)
        target = next((d for d in drafts if d.id == draft_id), None)
        if not target:
            return None
        now = _utc_now()
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        "UPDATE public.social_drafts SET status = %s, updated_at = now() WHERE id = %s AND workspace_id = %s",
                        (status, draft_id, workspace_id),
                    )
                await conn.commit()
        else:
            async with aiosqlite.connect(self._sqlite_path) as db:
                await db.execute(
                    "UPDATE social_drafts SET status = ?, updated_at = ? WHERE id = ? AND workspace_id = ?",
                    (status, now, draft_id, workspace_id),
                )
                await db.commit()
        return target.model_copy(update={"status": status, "updated_at": now})

    async def delete_social_draft(self, workspace_id: str, draft_id: str) -> bool:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        "DELETE FROM public.social_drafts WHERE id = %s AND workspace_id = %s",
                        (draft_id, workspace_id),
                    )
                    deleted = cur.rowcount > 0
                await conn.commit()
                return deleted
        async with aiosqlite.connect(self._sqlite_path) as db:
            cur = await db.execute(
                "DELETE FROM social_drafts WHERE id = ? AND workspace_id = ?",
                (draft_id, workspace_id),
            )
            await db.commit()
            return cur.rowcount > 0

    # --- NEXUS Session & Tool Execution Logs ---

    async def ensure_conversation_session(
        self,
        session_id: str,
        workspace_id: str,
        user_id: str,
        title: str,
        model_name: str,
    ) -> str:
        """Ensure a conversation row exists for a deterministic or UUID session_id."""
        now = _utc_now()
        if self.is_postgres:
            # In Postgres, conversations.id is uuid; store deterministic UUIDv5 if non-UUID
            try:
                uuid.UUID(session_id)
                conv_uuid = session_id
            except ValueError:
                conv_uuid = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"omniai:{session_id}"))
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.conversations (id, workspace_id, user_id, title, module_slug, model_name)
                        VALUES (%s, %s, %s, %s, 'nexus', %s)
                        ON CONFLICT (id) DO NOTHING
                        """,
                        (conv_uuid, workspace_id, user_id, title, model_name),
                    )
                await conn.commit()
            return conv_uuid

        async with aiosqlite.connect(self._sqlite_path) as db:
            await db.execute(
                """
                INSERT OR IGNORE INTO conversations (id, workspace_id, user_id, title, module_slug, model_name, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'nexus', ?, ?, ?)
                """,
                (session_id, workspace_id, user_id, title, model_name, now, now),
            )
            await db.commit()
        return session_id

    async def save_execution_log(
        self,
        session_id: str,
        tool_name: str,
        arguments: dict[str, Any],
        result: Any,
        status: str,
    ) -> None:
        log_id = str(uuid.uuid4())
        now = _utc_now()
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.execution_logs (id, session_id, tool_name, arguments, result, status)
                        VALUES (%s, %s, %s, %s::jsonb, %s, %s)
                        """,
                        (log_id, session_id, tool_name, json.dumps(arguments, default=str), str(result), status),
                    )
                await conn.commit()
            return

        async with aiosqlite.connect(self._sqlite_path) as db:
            await db.execute(
                """
                INSERT INTO execution_logs (id, session_id, tool_name, arguments, result, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (log_id, session_id, tool_name, json.dumps(arguments, default=str), str(result), status, now),
            )
            await db.commit()

    async def list_execution_logs(self, session_id: Optional[str] = None, limit: int = 30) -> list[dict[str, Any]]:
        if self.is_postgres:
            async with await psycopg.AsyncConnection.connect(self.database_url, row_factory=dict_row) as conn:
                async with conn.cursor() as cur:
                    if session_id:
                        await cur.execute(
                            "SELECT id::text, session_id, tool_name, arguments, result, status, created_at::text FROM public.execution_logs WHERE session_id = %s ORDER BY created_at DESC LIMIT %s",
                            (session_id, limit),
                        )
                    else:
                        await cur.execute(
                            "SELECT id::text, session_id, tool_name, arguments, result, status, created_at::text FROM public.execution_logs ORDER BY created_at DESC LIMIT %s",
                            (limit,),
                        )
                    return list(await cur.fetchall())

        async with aiosqlite.connect(self._sqlite_path) as db:
            db.row_factory = aiosqlite.Row
            if session_id:
                cur = await db.execute(
                    "SELECT id, session_id, tool_name, arguments, result, status, created_at FROM execution_logs WHERE session_id = ? ORDER BY created_at DESC LIMIT ?",
                    (session_id, limit),
                )
            else:
                cur = await db.execute(
                    "SELECT id, session_id, tool_name, arguments, result, status, created_at FROM execution_logs ORDER BY created_at DESC LIMIT ?",
                    (limit,),
                )
            rows = await cur.fetchall()
            out = []
            for r in rows:
                d = dict(r)
                d["arguments"] = json.loads(d["arguments"] or "{}")
                out.append(d)
            return out


_repo: Optional[DatabaseRepository] = None


def get_repository() -> DatabaseRepository:
    global _repo
    if _repo is None:
        _repo = DatabaseRepository()
    return _repo
