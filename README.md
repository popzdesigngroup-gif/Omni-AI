# OmniAI — All-in-One Autonomous AI Platform

**One platform. Multiple AI specialists. One intelligent ecosystem.**

OmniAI unifies 12 specialized AI capabilities inside a single workspace powered by a central **LangGraph Multi-Agent Orchestrator**, **FastAPI**, **Next.js**, **PostgreSQL + pgvector**, **Supabase Auth & Storage**, and local/open-source models via **Ollama**.

## Architecture Overview

```text
omniai/
├── apps/
│   ├── web/                  # Next.js (App Router, TypeScript, Modern CSS) Command Center
│   └── api/                  # Python FastAPI + LangGraph + Ollama + RAG + Research Backend
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql  # PostgreSQL + pgvector tables, HNSW index, RLS, Storage
├── docker-compose.yml        # Local PostgreSQL 16 + pgvector container
└── .env.example              # Environment template (Supabase, Postgres, Ollama)
```

## Implemented Stages & Roadmap Coverage

| Stage | Scope | Status in This Repo |
|---|---|---|
| **Stage 1** | Core AI Platform & Chat Assistant (`/chat`) | Live (Ollama chat, conversation history, model switching) |
| **Stage 2** | RAG & Document Intelligence (`/documents`) | Live (PDF/TXT/MD upload, chunking, vector search, citations, study notes & quiz generation) |
| **Stage 3** | AI Research Agent & Web Search (`/research`) | Live (Multi-step search, source extraction, structured report) |
| **Stage 4** | Multi-Agent Orchestration & Memory (`/`, `/api/orchestrate`) | Live Core (LangGraph Planner → Specialist Agents → Validator trace) |
| **Stage 5–7** | Image, Video, Voice, Coding, Data Analyst, Social, Meetings, BI, Support (`/modules/[slug]`) | Interactive module workspaces & API stubs ready for model/tool plugins |
| **Stage 8** | Admin, Model Routing, Usage & Audit Logs (`/admin`) | Live Dashboard & Config API |

## Quick Start

### 1. Supabase & PostgreSQL + pgvector Setup

1. Open your Supabase project's **SQL Editor** and run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) (creates all tables, `vector(768)` HNSW index, and the `omniai-documents` storage bucket).
2. Configure local environment files (already gitignored):
   - `apps/api/.env`: Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`, and optionally `DATABASE_URL` (your Supabase Postgres URI or local `docker compose up -d db`).
   - `apps/web/.env.local`: Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

### GitHub Actions CI/CD

- **CI (`.github/workflows/ci.yml`)**: Automatically runs `uv run pytest -v`, `npm run typecheck`, `npm run build`, and validates `docker-compose.yml` + Supabase SQL migrations on every push/PR to `main`.
- **CD (`.github/workflows/cd.yml`)**: Automatically applies `supabase/migrations/001_initial_schema.sql` when `SUPABASE_DB_URL` is set in GitHub Repository Secrets, and deploys `apps/web` to Vercel when `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` secrets are configured.

### 2. Install & Start Local Open-Source Models (Ollama)

```bash
# Install Ollama from https://ollama.com/download (macOS: brew install ollama)
ollama serve
ollama pull llama3.2
ollama pull nomic-embed-text
```

### 3. Start the FastAPI Backend (`apps/api`)

```bash
cd apps/api
cp .env.example .env
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

Run backend tests:
```bash
cd apps/api
uv run pytest
```

### 4. Start the Next.js Command Center (`apps/web`)

```bash
cd apps/web
cp .env.example .env.local
npm install
npm run dev
```

Open **http://localhost:3000** in your browser.
