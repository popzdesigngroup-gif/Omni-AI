import { getAccessToken } from "./supabase";
import type {
  AdminOverview,
  ChatMessageRecord,
  ChatResponse,
  CodingAssistResponse,
  ConversationSummary,
  DailyBriefingResponse,
  DailyTaskRecord,
  DocumentQueryResponse,
  DocumentRecord,
  MacStatusResponse,
  ModuleSpec,
  NewsItem,
  OrchestrateResponse,
  PlatformStatus,
  ResearchReportRecord,
  ScreenAnalyzeResponse,
  SocialDraftRecord,
  StudyArtifactResponse,
  WorkspaceFileItem,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return (await res.json()) as T;
}

export const api = {
  getStatus: () => apiFetch<PlatformStatus>("/api/status"),
  listModules: () => apiFetch<ModuleSpec[]>("/api/modules"),
  getModule: (slug: string) => apiFetch<ModuleSpec>(`/api/modules/${slug}`),
  invokeModule: (slug: string, prompt: string, model?: string) =>
    apiFetch<{
      module: string;
      name: string;
      stage: number;
      status: string;
      model_used: string;
      provider_status: string;
      output: string;
    }>(`/api/modules/${slug}/invoke`, {
      method: "POST",
      body: JSON.stringify({ prompt, model }),
    }),

  listConversations: () => apiFetch<ConversationSummary[]>("/api/chat/conversations"),
  getMessages: (conversationId: string) =>
    apiFetch<ChatMessageRecord[]>(`/api/chat/conversations/${conversationId}/messages`),
  sendChat: (payload: {
    conversation_id?: string;
    message: string;
    model?: string;
    mode?: "chat" | "orchestrate" | "rag";
    document_id?: string;
  }) =>
    apiFetch<ChatResponse>("/api/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listDocuments: () => apiFetch<DocumentRecord[]>("/api/documents"),
  uploadDocument: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch<DocumentRecord>("/api/documents/upload", {
      method: "POST",
      body: form,
    });
  },
  queryDocuments: (payload: {
    question: string;
    document_id?: string;
    top_k?: number;
    model?: string;
  }) =>
    apiFetch<DocumentQueryResponse>("/api/documents/query", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  generateStudyArtifact: (documentId: string, artifactType: "summary" | "notes" | "quiz") =>
    apiFetch<StudyArtifactResponse>(`/api/documents/${documentId}/study`, {
      method: "POST",
      body: JSON.stringify({ artifact_type: artifactType }),
    }),
  deleteDocument: (documentId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/documents/${documentId}`, {
      method: "DELETE",
    }),

  listResearch: () => apiFetch<ResearchReportRecord[]>("/api/research"),
  runResearch: (payload: { topic: string; depth?: "quick" | "deep"; max_sources?: number; model?: string }) =>
    apiFetch<ResearchReportRecord>("/api/research", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  orchestrate: (payload: {
    goal: string;
    model?: string;
    include_web_research?: boolean;
    document_id?: string;
  }) =>
    apiFetch<OrchestrateResponse>("/api/orchestrate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listAgentRuns: () => apiFetch<Array<Record<string, unknown>>>("/api/orchestrate/runs"),

  getAdminOverview: () => apiFetch<AdminOverview>("/api/admin/overview"),
  updateModuleConfig: (slug: string, payload: { enabled?: boolean; default_model?: string }) =>
    apiFetch<ModuleSpec>(`/api/admin/modules/${slug}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getNews: (topic = "artificial intelligence", limit = 6) =>
    apiFetch<NewsItem[]>(`/api/daily/news?topic=${encodeURIComponent(topic)}&limit=${limit}`),
  getBriefing: (topic = "artificial intelligence and technology") =>
    apiFetch<DailyBriefingResponse>(`/api/daily/briefing?topic=${encodeURIComponent(topic)}`),
  listTasks: () => apiFetch<DailyTaskRecord[]>("/api/daily/tasks"),
  createTask: (payload: { title: string; priority?: "low" | "medium" | "high"; due_label?: string }) =>
    apiFetch<DailyTaskRecord>("/api/daily/tasks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTask: (taskId: string, payload: { completed?: boolean; title?: string }) =>
    apiFetch<DailyTaskRecord>(`/api/daily/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteTask: (taskId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/daily/tasks/${taskId}`, {
      method: "DELETE",
    }),
  assistCoding: (payload: {
    prompt: string;
    language?: string;
    task_type?: "generate" | "debug" | "refactor" | "test" | "explain";
    code_context?: string;
  }) =>
    apiFetch<CodingAssistResponse>("/api/daily/code", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  analyzeScreen: (payload: { image_data_url: string; question?: string; model?: string }) =>
    apiFetch<ScreenAnalyzeResponse>("/api/daily/screen", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getMacStatus: () => apiFetch<MacStatusResponse>("/api/mac/status"),
  launchMacApp: (payload: { app_name?: string; shortcut_name?: string; url?: string }) =>
    apiFetch<{ executed: boolean; action: string; target: string; stderr?: string }>("/api/mac/app", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createMacReminder: (payload: { title: string; list_name?: string; priority?: "low" | "medium" | "high" }) =>
    apiFetch<{ task: DailyTaskRecord; apple_reminders_synced: boolean; message: string }>("/api/mac/reminder", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listWorkspaceFiles: () =>
    apiFetch<{ workspace_dir: string; files: WorkspaceFileItem[] }>("/api/mac/workspace"),
  analyzeWorkspaceFile: (payload: { relative_path: string; question?: string }) =>
    apiFetch<{ relative_path: string; size_bytes: number; analysis: string; model_used: string; provider_status: string }>(
      "/api/mac/workspace/analyze",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  listSocialDrafts: () => apiFetch<SocialDraftRecord[]>("/api/mac/social"),
  createSocialDraft: (payload: { topic: string; platform: "linkedin" | "x" | "instagram" | "youtube"; tone?: string }) =>
    apiFetch<SocialDraftRecord>("/api/mac/social/draft", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  approveSocialDraft: (draftId: string) =>
    apiFetch<{ draft: SocialDraftRecord; webhook_dispatched: boolean }>(`/api/mac/social/${draftId}/approve`, {
      method: "POST",
    }),
  deleteSocialDraft: (draftId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/mac/social/${draftId}`, {
      method: "DELETE",
    }),
  nexusChat: (payload: { message: string; session_id?: string }) =>
    apiFetch<{
      session_id: string;
      response: string;
      tools_executed: string[];
      model_used: string;
      provider_status: string;
    }>("/api/nexus/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
