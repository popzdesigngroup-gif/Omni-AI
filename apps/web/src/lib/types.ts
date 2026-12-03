export type ModuleStatus = "live" | "preview" | "roadmap";

export interface ModuleSpec {
  slug: string;
  name: string;
  stage: number;
  status: ModuleStatus;
  category: string;
  tagline: string;
  description: string;
  technologies: string[];
  sample_prompts: string[];
  default_model: string;
  enabled: boolean;
}

export interface PlatformStatus {
  app: string;
  version: string;
  database: {
    backend: string;
    pgvector_enabled: boolean;
  };
  auth: {
    mode: string;
    supabase_configured: boolean;
    jwks_configured?: boolean;
    storage_configured?: boolean;
  };
  ollama: {
    online: boolean;
    active_provider?: string;
    base_url: string;
    models: string[];
    default_chat_model: string;
    default_embed_model: string;
    error?: string;
    hint?: string;
  };
  demo_fallback: boolean;
}

export interface ConversationSummary {
  id: string;
  title: string;
  module_slug: string;
  model_name: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRecord {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system" | "agent";
  content: string;
  metadata: {
    model?: string;
    provider_status?: string;
    citations?: Citation[];
    agent_trace?: AgentStepTrace[];
  };
  created_at: string;
}

export interface ChatResponse {
  conversation_id: string;
  title: string;
  reply: ChatMessageRecord;
  model_used: string;
  provider_status: string;
  citations: Citation[];
  agent_trace: AgentStepTrace[];
}

export interface DocumentRecord {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  chunk_count: number;
  status: string;
  summary: string | null;
  storage_path: string | null;
  created_at: string;
}

export interface Citation {
  index: number;
  document_id: string;
  filename: string;
  chunk_index: number;
  similarity: number;
  excerpt: string;
}

export interface DocumentQueryResponse {
  answer: string;
  citations: Citation[];
  model_used: string;
  provider_status: string;
}

export interface StudyArtifactResponse {
  document_id: string;
  artifact_type: "summary" | "notes" | "quiz";
  content: string;
  model_used: string;
  provider_status: string;
}

export interface ResearchSource {
  title: string;
  url: string;
  snippet: string;
  domain: string;
}

export interface ResearchReportRecord {
  id: string;
  topic: string;
  summary: string;
  report_markdown: string;
  sources: ResearchSource[];
  created_at: string;
}

export interface AgentStepTrace {
  agent: string;
  role: string;
  status: "completed" | "skipped" | "warning";
  summary: string;
  duration_ms: number;
  artifacts?: Record<string, unknown>;
}

export interface OrchestrateResponse {
  run_id: string;
  goal: string;
  plan: string[];
  selected_agents: string[];
  trace: AgentStepTrace[];
  final_output: string;
  validated: boolean;
  duration_ms: number;
}

export interface AdminOverview {
  metrics: {
    conversations: number;
    messages: number;
    documents: number;
    research_reports: number;
    agent_runs: number;
  };
  audit_logs: Array<{
    id: string;
    user_id: string | null;
    action: string;
    resource: string;
    details: Record<string, unknown>;
    created_at: string;
  }>;
  modules: ModuleSpec[];
  workspace_id: string;
  auth_provider: string;
}


export interface DailyTaskRecord {
  id: string;
  title: string;
  priority: "low" | "medium" | "high";
  due_label: string | null;
  completed: boolean;
  created_at: string;
}

export interface NewsItem {
  title: string;
  url: string;
  source: string;
  published_at: string;
  summary: string;
}

export interface DailyBriefingResponse {
  briefing: string;
  news: NewsItem[];
  pending_tasks: number;
  documents_count: number;
  model_used: string;
  provider_status: string;
}

export interface CodingAssistResponse {
  language: string;
  task_type: string;
  response: string;
  syntax_check: string;
  model_used: string;
  provider_status: string;
}


export interface ScreenAnalyzeResponse {
  analysis: string;
  model_used: string;
  provider_status: string;
}


export interface MacStatusResponse {
  platform: string;
  is_macos: boolean;
  workspace_dir: string;
  workspace_file_count: number;
  allowed_apps: string[];
  mcp_tools: Array<{
    name: string;
    description: string;
    parameters: Record<string, string>;
  }>;
  n8n_webhook_configured: boolean;
}

export interface WorkspaceFileItem {
  relative_path: string;
  size_bytes: number;
  suffix: string;
}

export interface SocialDraftRecord {
  id: string;
  platform: "linkedin" | "x" | "instagram" | "youtube";
  topic: string;
  content: string;
  status: "pending_approval" | "approved" | "published" | "discarded";
  created_at: string;
  updated_at: string;
}
