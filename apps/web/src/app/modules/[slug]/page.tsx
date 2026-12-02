"use client";

import React, { use, useEffect, useId, useState } from "react";
import { Play, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import type { ModuleSpec } from "@/lib/types";
import { useAnnouncer } from "@/components/LiveAnnouncer";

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

  const promptId = useId();
  const { announce } = useAnnouncer();

  useEffect(() => {
    api
      .getModule(slug)
      .then((data) => {
        setMod(data);
        setPrompt(data.sample_prompts[0] ?? "");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Module not found."));
  }, [slug]);

  const handleInvoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await api.invokeModule(slug, prompt.trim());
      setOutput(res.output);
      setMeta(`Model: ${res.model_used} • Provider: ${res.provider_status}`);
      announce(`${res.name} finished processing.`);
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
              {mod.status === "live" ? "Live Core" : "Interactive Specialist Preview"}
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

      <section className="card" aria-labelledby="invoke-heading">
        <h2 id="invoke-heading" style={{ marginTop: 0, fontSize: "1.15rem" }}>
          Interactive Module Sandbox
        </h2>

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
    </>
  );
}
