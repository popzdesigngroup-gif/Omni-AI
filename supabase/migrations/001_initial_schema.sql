-- OmniAI Initial PostgreSQL + pgvector + Supabase Schema
-- Run in Supabase SQL Editor or via docker-entrypoint-initdb.d

create extension if not exists "pgcrypto";
create extension if not exists "vector";

-- Workspaces / Organizations
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid,
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

-- User Profiles (linked to auth.users in Supabase)
create table if not exists public.profiles (
  id uuid primary key,
  email text unique,
  full_name text,
  role text not null default 'member', -- 'member' | 'admin'
  default_workspace_id uuid references public.workspaces(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Conversations (Stage 1: AI Chat & Multi-Agent threads)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid,
  title text not null default 'New Conversation',
  module_slug text not null default 'chat',
  model_name text not null default 'llama3.2',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system', 'agent')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Documents & Vector Chunks (Stage 2: RAG & Document Intelligence)
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid,
  filename text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  storage_path text,
  chunk_count int not null default 0,
  status text not null default 'ready',
  summary text,
  created_at timestamptz not null default now()
);

create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  chunk_index int not null,
  content text not null,
  embedding vector(768),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_document_chunks_embedding
  on public.document_chunks using hnsw (embedding vector_cosine_ops);

-- Research Reports (Stage 3: AI Research Agent)
create table if not exists public.research_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid,
  topic text not null,
  summary text not null,
  report_markdown text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Multi-Agent Orchestrator Runs (Stage 4: LangGraph Traces)
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid,
  goal text not null,
  status text not null default 'completed',
  plan jsonb not null default '[]'::jsonb,
  trace jsonb not null default '[]'::jsonb,
  final_output text,
  duration_ms int not null default 0,
  created_at timestamptz not null default now()
);

-- Module & Model Configuration (Stage 8: Admin Dashboard)
create table if not exists public.module_configs (
  slug text primary key,
  name text not null,
  stage int not null,
  enabled boolean not null default true,
  default_model text not null default 'llama3.2',
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Audit Logs (Stage 8: Security & Monitoring)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  action text not null,
  resource text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Daily Tasks & Reminders (Daily AI Assistant)
create table if not exists public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid,
  title text not null,
  priority text not null default 'medium',
  due_label text,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

-- Social Media Drafts with Human-in-the-loop Approval Guardrail
create table if not exists public.social_drafts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid,
  platform text not null,
  topic text not null,
  content text not null,
  status text not null default 'pending_approval',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- NEXUS Tool Execution Logs
create table if not exists public.execution_logs (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  tool_name text not null,
  arguments jsonb not null default '{}'::jsonb,
  result text not null default '',
  status text not null,
  created_at timestamptz not null default now()
);

-- Seed default local workspace
insert into public.workspaces (id, name, plan)
values ('00000000-0000-0000-0000-000000000001', 'OmniAI Default Workspace', 'pro')
on conflict (id) do nothing;

-- Create private Supabase Storage bucket for uploaded knowledge files (idempotent)
insert into storage.buckets (id, name, public)
values ('omniai-documents', 'omniai-documents', false)
on conflict (id) do nothing;

-- Vector similarity search helper function
create or replace function public.match_document_chunks(
  query_embedding vector(768),
  match_count int default 5,
  filter_document_id uuid default null
)
returns table (
  id uuid,
  document_id uuid,
  chunk_index int,
  content text,
  metadata jsonb,
  similarity float
)
language sql stable
as $$
  select
    dc.id,
    dc.document_id,
    dc.chunk_index,
    dc.content,
    dc.metadata,
    1 - (dc.embedding <=> query_embedding) as similarity
  from public.document_chunks dc
  where filter_document_id is null or dc.document_id = filter_document_id
  order by dc.embedding <=> query_embedding
  limit match_count;
$$;
