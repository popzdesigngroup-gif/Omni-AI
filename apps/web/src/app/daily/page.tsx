"use client";

import React, { useEffect, useId, useState } from "react";
import { CheckSquare, Code2, ExternalLink, FolderOpen, Laptop, Newspaper, Plus, RefreshCw, Sparkles, Square, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { CodingAssistResponse, DailyBriefingResponse, DailyTaskRecord, MacStatusResponse, NewsItem, WorkspaceFileItem } from "@/lib/types";
import { useAnnouncer } from "@/components/LiveAnnouncer";
import { SpotlightCard } from "@/components/SpotlightCard";
import { ScreenMonitorPanel } from "@/components/ScreenMonitorPanel";

const NEWS_TOPICS = ["artificial intelligence", "software engineering", "world technology", "india startups"];

export default function DailyHubPage() {
  const { announce } = useAnnouncer();
  const topicId = useId();
  const taskInputId = useId();
  const priorityId = useId();
  const codePromptId = useId();
  const langId = useId();

  const [topic, setTopic] = useState("artificial intelligence");
  const [news, setNews] = useState<NewsItem[]>([]);
  const [briefing, setBriefing] = useState<DailyBriefingResponse | null>(null);
  const [loadingNews, setLoadingNews] = useState(false);

  const [tasks, setTasks] = useState<DailyTaskRecord[]>([]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState<"low" | "medium" | "high">("medium");

  const [codePrompt, setCodePrompt] = useState("Write an async Python rate limiter class using token buckets.");
  const [language, setLanguage] = useState("python");
  const [codeResult, setCodeResult] = useState<CodingAssistResponse | null>(null);
  const [runningCode, setRunningCode] = useState(false);

  const [macStatus, setMacStatus] = useState<MacStatusResponse | null>(null);
  const [wsFiles, setWsFiles] = useState<WorkspaceFileItem[]>([]);
  const [wsAnalysis, setWsAnalysis] = useState<string | null>(null);
  const [macFeedback, setMacFeedback] = useState<string | null>(null);

  const loadDailyData = async (selectedTopic: string) => {
    setLoadingNews(true);
    try {
      const [n, t, ms, ws] = await Promise.all([
        api.getNews(selectedTopic, 6),
        api.listTasks(),
        api.getMacStatus(),
        api.listWorkspaceFiles(),
      ]);
      setNews(n);
      setTasks(t);
      setMacStatus(ms);
      setWsFiles(ws.files);
    } finally {
      setLoadingNews(false);
    }
  };

  useEffect(() => {
    void loadDailyData("artificial intelligence");
  }, []);

  const handleFetchNews = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadDailyData(topic);
    announce(`Fetched live headlines for ${topic}.`);
  };

  const handleGenerateBriefing = async () => {
    setLoadingNews(true);
    try {
      const res = await api.getBriefing(topic);
      setBriefing(res);
      setNews(res.news);
      announce("J.A.R.V.I.S. daily briefing ready.");
    } finally {
      setLoadingNews(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const res = await api.createMacReminder({ title: taskTitle.trim(), priority: taskPriority });
    setTasks((prev) => [res.task, ...prev]);
    setMacFeedback(res.message);
    setTaskTitle("");
    announce("Task added.");
  };

  const handleLaunchApp = async (appName: string) => {
    const res = await api.launchMacApp({ app_name: appName });
    setMacFeedback(res.executed ? `Launched ${res.target}.` : `Launch note: ${res.stderr || "unsupported"}`);
  };

  const handleAnalyzeWorkspaceFile = async (relativePath: string) => {
    const res = await api.analyzeWorkspaceFile({ relative_path: relativePath });
    setWsAnalysis(res.analysis);
    announce(`Analyzed ${relativePath}.`);
  };

  const handleToggleTask = async (task: DailyTaskRecord) => {
    const updated = await api.updateTask(task.id, { completed: !task.completed });
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleDeleteTask = async (taskId: string) => {
    await api.deleteTask(taskId);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codePrompt.trim() || runningCode) return;
    setRunningCode(true);
    try {
      const res = await api.assistCoding({
        prompt: codePrompt.trim(),
        language,
        task_type: "generate",
      });
      setCodeResult(res);
      announce("Coding assistant output ready.");
    } finally {
      setRunningCode(false);
    }
  };

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <span className="pill pill-live">J.A.R.V.I.S. Daily Intelligence</span>
          <h1 style={{ margin: "0.35rem 0 0", fontSize: "1.65rem" }}>Daily Assistant Hub</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void handleGenerateBriefing()} disabled={loadingNews}>
          <Sparkles size={16} aria-hidden="true" />
          <span>{loadingNews ? "Compiling..." : "Generate Morning Briefing"}</span>
        </button>
      </div>

      {briefing && (
        <SpotlightCard as="section" aria-label="Executive morning briefing">
          <h2 style={{ marginTop: 0, fontSize: "1.15rem" }}>Morning Briefing ({briefing.model_used})</h2>
          <pre className="prose-pre" style={{ fontSize: "0.92rem" }}>
            {briefing.briefing}
          </pre>
        </SpotlightCard>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "1rem" }}>
        {/* Live News Fetcher */}
        <SpotlightCard as="section" aria-labelledby="news-heading">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
            <Newspaper size={18} aria-hidden="true" />
            <h2 id="news-heading" style={{ margin: 0, fontSize: "1.15rem" }}>Live News Feed</h2>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginBottom: "0.75rem" }}>
            {NEWS_TOPICS.map((t) => (
              <button
                key={t}
                type="button"
                className="btn"
                style={{ minHeight: "32px", fontSize: "0.78rem", padding: "0.25rem 0.65rem" }}
                onClick={() => {
                  setTopic(t);
                  void loadDailyData(t);
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <form onSubmit={handleFetchNews} style={{ display: "flex", gap: "0.5rem", marginBottom: "0.9rem" }}>
            <label htmlFor={topicId} className="visually-hidden">News topic</label>
            <input
              id={topicId}
              type="text"
              className="input"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Search news topic..."
            />
            <button type="submit" className="btn" disabled={loadingNews}>
              <RefreshCw size={15} aria-hidden="true" />
              <span>Fetch</span>
            </button>
          </form>

          <div style={{ display: "grid", gap: "0.55rem", maxHeight: "360px", overflowY: "auto" }} className="scroller">
            {news.map((item, idx) => (
              <a
                key={`${item.url}-${idx}`}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="card-elevated"
                style={{ display: "block" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                  <strong style={{ fontSize: "0.9rem" }}>{item.title}</strong>
                  <ExternalLink size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                </div>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>
                  {item.summary || item.source}
                </div>
              </a>
            ))}
          </div>
        </SpotlightCard>

        {/* Daily Tasks & Reminders */}
        <SpotlightCard as="section" aria-labelledby="tasks-heading">
          <h2 id="tasks-heading" style={{ marginTop: 0, fontSize: "1.15rem" }}>
            Daily Tasks & Reminders ({tasks.filter((t) => !t.completed).length} pending)
          </h2>

          <form onSubmit={handleAddTask} style={{ display: "flex", gap: "0.5rem", marginBottom: "0.9rem", flexWrap: "wrap" }}>
            <label htmlFor={taskInputId} className="visually-hidden">Task title</label>
            <input
              id={taskInputId}
              type="text"
              className="input"
              style={{ flex: 1, minWidth: "180px" }}
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Remind me to..."
              required
            />
            <label htmlFor={priorityId} className="visually-hidden">Priority</label>
            <select
              id={priorityId}
              className="select"
              style={{ width: "120px" }}
              value={taskPriority}
              onChange={(e) => setTaskPriority(e.target.value as "low" | "medium" | "high")}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} aria-hidden="true" />
              <span>Add</span>
            </button>
          </form>

          <ul className="nav-list" style={{ gap: "0.5rem", maxHeight: "360px", overflowY: "auto" }}>
            {tasks.length === 0 ? (
              <li style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                No tasks yet. Add a daily reminder above.
              </li>
            ) : (
              tasks.map((task) => (
                <li
                  key={task.id}
                  className="card-elevated"
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}
                >
                  <button
                    type="button"
                    className="btn"
                    style={{ border: 0, background: "transparent", padding: 0, justifyContent: "flex-start", flex: 1 }}
                    onClick={() => void handleToggleTask(task)}
                  >
                    {task.completed ? <CheckSquare size={17} aria-hidden="true" /> : <Square size={17} aria-hidden="true" />}
                    <span style={{ textDecoration: task.completed ? "line-through" : "none", opacity: task.completed ? 0.6 : 1 }}>
                      {task.title}
                    </span>
                  </button>
                  <span className="pill">{task.priority}</span>
                  <button
                    type="button"
                    className="btn"
                    aria-label={`Delete task ${task.title}`}
                    onClick={() => void handleDeleteTask(task.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </SpotlightCard>
      </div>

      {/* Quick Coding Assistant */}
      <SpotlightCard as="section" aria-labelledby="quick-code-heading">
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
          <Code2 size={18} aria-hidden="true" />
          <h2 id="quick-code-heading" style={{ margin: 0, fontSize: "1.15rem" }}>Quick Coding Assistant</h2>
        </div>

        <form onSubmit={handleCodeSubmit} style={{ display: "grid", gap: "0.75rem" }}>
          <div style={{ display: "grid", gridTemplateColumns: "160px minmax(0, 1fr)", gap: "0.75rem" }}>
            <div className="field">
              <label htmlFor={langId}>Language</label>
              <select id={langId} className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="python">Python</option>
                <option value="typescript">TypeScript</option>
                <option value="sql">SQL (PostgreSQL)</option>
                <option value="bash">Bash / CLI</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={codePromptId}>Coding Task</label>
              <input
                id={codePromptId}
                type="text"
                className="input"
                value={codePrompt}
                onChange={(e) => setCodePrompt(e.target.value)}
                required
              />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="btn btn-primary" disabled={runningCode}>
              {runningCode ? "Generating Code..." : "Generate & Verify Code"}
            </button>
          </div>
        </form>

        {codeResult && (
          <div className="card-elevated" style={{ marginTop: "0.9rem" }}>
            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
              <span className="pill">{codeResult.language}</span>
              <span className="pill pill-live">{codeResult.syntax_check}</span>
              <span className="pill">{codeResult.model_used}</span>
            </div>
            <pre className="prose-pre" style={{ fontSize: "0.9rem" }}>
              {codeResult.response}
            </pre>
          </div>
        )}
      </SpotlightCard>

      <SpotlightCard as="section" aria-labelledby="screen-monitor-heading">
        <h2 id="screen-monitor-heading" style={{ marginTop: 0, fontSize: "1.15rem" }}>
          Live Screen Monitor
        </h2>
        <ScreenMonitorPanel />
      </SpotlightCard>

      <SpotlightCard as="section" aria-labelledby="mac-bridge-heading">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Laptop size={18} aria-hidden="true" />
            <h2 id="mac-bridge-heading" style={{ margin: 0, fontSize: "1.15rem" }}>
              macOS OS Bridge & Sandboxed Workspace
            </h2>
          </div>
          {macStatus && <span className="pill pill-live">{macStatus.platform} • {macStatus.mcp_tools.length} MCP Tools</span>}
        </div>

        <p style={{ margin: "0 0 0.75rem", fontSize: "0.88rem", color: "var(--text-muted)" }}>
          Launch allowlisted Mac apps safely or inspect CSV/PDF/code inside <code>{macStatus?.workspace_dir ?? "~/JarvisWorkspace"}</code>.
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginBottom: "0.85rem" }}>
          {["Visual Studio Code", "Slack", "Safari", "Notes", "Reminders", "Finder", "Terminal"].map((app) => (
            <button key={app} type="button" className="btn" onClick={() => void handleLaunchApp(app)}>
              Open {app}
            </button>
          ))}
        </div>

        {macFeedback && (
          <div className="card-elevated" style={{ marginBottom: "0.85rem", fontSize: "0.88rem" }}>
            {macFeedback}
          </div>
        )}

        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", marginBottom: "0.45rem", fontWeight: 600, fontSize: "0.9rem" }}>
            <FolderOpen size={15} aria-hidden="true" />
            <span>Sandboxed Workspace Files ({wsFiles.length})</span>
          </div>
          {wsFiles.length === 0 ? (
            <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", margin: 0 }}>
              Drop any CSV, PDF, Markdown, or Python file into <code>{macStatus?.workspace_dir ?? "~/JarvisWorkspace"}</code> to analyze it here.
            </p>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
              {wsFiles.map((f) => (
                <button
                  key={f.relative_path}
                  type="button"
                  className="btn"
                  onClick={() => void handleAnalyzeWorkspaceFile(f.relative_path)}
                >
                  Analyze {f.relative_path}
                </button>
              ))}
            </div>
          )}
        </div>

        {wsAnalysis && (
          <div className="card-elevated" style={{ marginTop: "0.85rem" }}>
            <pre className="prose-pre" style={{ fontSize: "0.9rem" }}>{wsAnalysis}</pre>
          </div>
        )}
      </SpotlightCard>
    </>
  );
}
