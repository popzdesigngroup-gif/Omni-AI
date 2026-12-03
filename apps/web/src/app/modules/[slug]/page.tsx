"use client";

import React, { use, useEffect, useId, useState } from "react";
import { CheckCircle2, Mic, MicOff, Play, Sparkles, Trash2, Volume2, VolumeX } from "lucide-react";
import { api } from "@/lib/api";
import type { ModuleSpec, SocialDraftRecord } from "@/lib/types";
import { useAnnouncer } from "@/components/LiveAnnouncer";
import { useJarvisVoice } from "@/hooks/useJarvisVoice";
import { FaceVisionPanel } from "@/components/FaceVisionModal";
import { ScreenMonitorPanel } from "@/components/ScreenMonitorPanel";

export default function ModuleWorkspacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const [mod, setMod] = useState<ModuleSpec | null>(null);
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState<string | null>(null);
  const [meta, setMeta] = useState<string>("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Coding Agent state
  const [language, setLanguage] = useState("python");
  const [taskType, setTaskType] = useState<"generate" | "debug" | "refactor" | "test" | "explain">("generate");
  const [codeContext, setCodeContext] = useState("");

  // Face recognition state for voice-assistant studio
  const [recognizedUser, setRecognizedUser] = useState<string | null>(null);

  // Social Media human-approval queue
  const [socialPlatform, setSocialPlatform] = useState<"linkedin" | "x" | "instagram" | "youtube">("linkedin");
  const [socialDrafts, setSocialDrafts] = useState<SocialDraftRecord[]>([]);
  const socialPlatformId = useId();

  const promptId = useId();
  const langId = useId();
  const taskTypeId = useId();
  const codeContextId = useId();
  const { announce } = useAnnouncer();

  const voice = useJarvisVoice((transcript) => {
    setPrompt(transcript);
  });

  useEffect(() => {
    api
      .getModule(slug)
      .then((data) => {
        setMod(data);
        setPrompt(data.sample_prompts[0] ?? "");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Module not found."));
    if (slug === "social-media") {
      api.listSocialDrafts().then(setSocialDrafts).catch(() => setSocialDrafts([]));
    }
  }, [slug]);

  const handleInvoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || running) return;
    setRunning(true);
    setError(null);
    try {
      if (slug === "coding-agent") {
        const res = await api.assistCoding({
          prompt: prompt.trim(),
          language,
          task_type: taskType,
          code_context: codeContext.trim() || undefined,
        });
        setOutput(res.response);
        setMeta(`Model: ${res.model_used} • Language: ${res.language} • Syntax: ${res.syntax_check}`);
      } else if (slug === "social-media") {
        const draft = await api.createSocialDraft({
          topic: prompt.trim(),
          platform: socialPlatform,
        });
        setSocialDrafts((prev) => [draft, ...prev]);
        setOutput(draft.content);
        setMeta(`Platform: ${draft.platform.toUpperCase()} • Status: ${draft.status} (Awaiting human approval)`);
      } else {
        const prefix =
          slug === "voice-assistant" && recognizedUser
            ? `[Verified Operator on Camera: ${recognizedUser}] `
            : "";
        const res = await api.invokeModule(slug, prefix + prompt.trim());
        setOutput(res.output);
        setMeta(`Model: ${res.model_used} • Provider: ${res.provider_status}`);
        if (slug === "voice-assistant") {
          voice.speak(res.output);
        }
      }
      announce(`${mod?.name ?? slug} finished processing.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invocation failed.");
    } finally {
      setRunning(false);
    }
  };

  if (!mod && !error) {
    return (
      <section className="card">
        <p>Loading module workspace...</p>
      </section>
    );
  }

  return (
    <>
      <section className="card">
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.4rem" }}>
          {mod && <span className="pill">Stage {mod.stage} — {mod.category}</span>}
          {mod && (
            <span className={`pill ${mod.status === "live" ? "pill-live" : "pill-preview"}`}>
              {mod.status === "live" ? "Live Core" : "Interactive Specialist Workspace"}
            </span>
          )}
        </div>
        <h1 style={{ margin: "0.25rem 0 0.4rem", fontSize: "1.65rem" }}>
          {mod?.name ?? slug}
        </h1>
        <p style={{ margin: "0 0 0.85rem", color: "var(--text-muted)", maxWidth: "70ch" }}>
          {mod?.description}
        </p>

        {mod && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
            {mod.technologies.map((tech) => (
              <span key={tech} className="pill">
                <Sparkles size={12} aria-hidden="true" /> {tech}
              </span>
            ))}
          </div>
        )}
      </section>

      {slug === "voice-assistant" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "1rem" }}>
          <section className="card" aria-labelledby="face-vision-heading">
            <h2 id="face-vision-heading" style={{ marginTop: 0, fontSize: "1.15rem" }}>
              Optical Face Recognition & Operator Identity
            </h2>
            <FaceVisionPanel onRecognized={setRecognizedUser} />
          </section>
          <section className="card" aria-labelledby="screen-vision-heading">
            <h2 id="screen-vision-heading" style={{ marginTop: 0, fontSize: "1.15rem" }}>
              Live Screen Monitor
            </h2>
            <ScreenMonitorPanel />
          </section>
        </div>
      )}

      <section className="card" aria-labelledby="invoke-heading">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.6rem", marginBottom: "0.75rem" }}>
          <h2 id="invoke-heading" style={{ margin: 0, fontSize: "1.15rem" }}>
            {slug === "coding-agent"
              ? "Coding Assistant Studio"
              : slug === "voice-assistant"
                ? "Live Voice Agent (Speech-to-Text + TTS)"
                : "Interactive Module Sandbox"}
          </h2>

          {slug === "voice-assistant" && (
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn ${voice.listening ? "btn-primary" : ""}`}
                onClick={voice.toggleListening}
              >
                {voice.listening ? <MicOff size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
                <span>{voice.listening ? "Stop Listening" : "Speak Command"}</span>
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (voice.speaking) voice.stopSpeaking();
                  voice.setVoiceReplyEnabled(!voice.voiceReplyEnabled);
                }}
              >
                {voice.voiceReplyEnabled ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
                <span>{voice.voiceReplyEnabled ? "Voice Reply On" : "Voice Reply Muted"}</span>
              </button>
            </div>
          )}
        </div>

        {voice.voiceError && (
          <p role="alert" style={{ color: "var(--accent-amber)", marginTop: 0 }}>
            {voice.voiceError}
          </p>
        )}

        {mod && mod.sample_prompts.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.9rem" }}>
            {mod.sample_prompts.map((sample) => (
              <button
                key={sample}
                type="button"
                className="btn"
                onClick={() => setPrompt(sample)}
              >
                Use sample prompt
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleInvoke} style={{ display: "grid", gap: "0.85rem" }}>
          {slug === "social-media" && (
            <div className="field" style={{ maxWidth: "240px" }}>
              <label htmlFor={socialPlatformId}>Target Platform</label>
              <select
                id={socialPlatformId}
                className="select"
                value={socialPlatform}
                onChange={(e) => setSocialPlatform(e.target.value as typeof socialPlatform)}
              >
                <option value="linkedin">LinkedIn</option>
                <option value="x">X / Twitter</option>
                <option value="instagram">Instagram</option>
                <option value="youtube">YouTube Shorts</option>
              </select>
            </div>
          )}

          {slug === "coding-agent" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.75rem" }}>
              <div className="field">
                <label htmlFor={langId}>Language</label>
                <select id={langId} className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="python">Python</option>
                  <option value="typescript">TypeScript</option>
                  <option value="javascript">JavaScript</option>
                  <option value="sql">PostgreSQL / SQL</option>
                  <option value="go">Go</option>
                  <option value="rust">Rust</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor={taskTypeId}>Mode</label>
                <select
                  id={taskTypeId}
                  className="select"
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as typeof taskType)}
                >
                  <option value="generate">Generate Code</option>
                  <option value="debug">Debug & Fix Errors</option>
                  <option value="refactor">Refactor & Optimize</option>
                  <option value="test">Write Unit Tests</option>
                  <option value="explain">Explain Code</option>
                </select>
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor={promptId}>Task Input</label>
            <textarea
              id={promptId}
              className="textarea"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleInvoke(e);
                }
              }}
              required
            />
          </div>

          {slug === "social-media" && (
            <div className="field" style={{ maxWidth: "240px" }}>
              <label htmlFor={socialPlatformId}>Target Platform</label>
              <select
                id={socialPlatformId}
                className="select"
                value={socialPlatform}
                onChange={(e) => setSocialPlatform(e.target.value as typeof socialPlatform)}
              >
                <option value="linkedin">LinkedIn</option>
                <option value="x">X / Twitter</option>
                <option value="instagram">Instagram</option>
                <option value="youtube">YouTube Shorts</option>
              </select>
            </div>
          )}

          {slug === "coding-agent" && (
            <div className="field">
              <label htmlFor={codeContextId}>Optional Existing Code / Stack Trace</label>
              <textarea
                id={codeContextId}
                className="textarea"
                value={codeContext}
                onChange={(e) => setCodeContext(e.target.value)}
                placeholder="Paste code to debug, refactor, or write tests for..."
              />
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="btn btn-primary" disabled={running || !mod?.enabled}>
              <Play size={16} aria-hidden="true" />
              <span>{running ? "Executing..." : mod?.enabled ? `Run ${mod.name}` : "Disabled by Admin"}</span>
            </button>
          </div>
        </form>

        {error && (
          <p role="alert" style={{ color: "var(--accent-rose)", marginTop: "0.75rem" }}>
            {error}
          </p>
        )}

        {output && (
          <div className="card-elevated" style={{ marginTop: "1rem" }}>
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.5rem" }}>
              {meta}
            </div>
            <pre className="prose-pre" style={{ fontSize: "0.93rem" }}>
              {output}
            </pre>
          </div>
        )}
      </section>

      {slug === "social-media" && (
        <section className="card" aria-labelledby="approval-queue-heading">
          <h2 id="approval-queue-heading" style={{ marginTop: 0, fontSize: "1.15rem" }}>
            Human-in-the-Loop Approval Queue ({socialDrafts.length})
          </h2>
          {socialDrafts.length === 0 ? (
            <p style={{ margin: 0, color: "var(--text-muted)" }}>
              No drafts queued yet. Generate a post above to stage it for approval.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              {socialDrafts.map((d) => (
                <article key={d.id} className="card-elevated" style={{ display: "grid", gap: "0.5rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                    <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                      <span className="pill">{d.platform.toUpperCase()}</span>
                      <span className={`pill ${d.status === "pending_approval" ? "pill-preview" : "pill-live"}`}>
                        {d.status}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "0.4rem" }}>
                      {d.status === "pending_approval" && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={async () => {
                            const res = await api.approveSocialDraft(d.id);
                            if (res.draft) {
                              setSocialDrafts((prev) => prev.map((x) => (x.id === d.id ? res.draft : x)));
                              announce("Social draft approved.");
                            }
                          }}
                        >
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <span>Approve</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn"
                        aria-label={`Discard draft ${d.topic}`}
                        onClick={async () => {
                          await api.deleteSocialDraft(d.id);
                          setSocialDrafts((prev) => prev.filter((x) => x.id !== d.id));
                        }}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <pre className="prose-pre" style={{ fontSize: "0.88rem" }}>{d.content}</pre>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
