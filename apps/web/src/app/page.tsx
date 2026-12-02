"use client";

import React, { useEffect, useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, CheckCircle2, Play, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import type { ModuleSpec, OrchestrateResponse } from "@/lib/types";
import { useAnnouncer } from "@/components/LiveAnnouncer";

const SAMPLE_GOAL =
  "Research electric vehicle charging trends in Tamil Nadu, analyze the market and create a presentation outline with chart recommendations.";

export default function CommandCenterPage() {
  const [modules, setModules] = useState<ModuleSpec[]>([]);
  const [goal, setGoal] = useState(SAMPLE_GOAL);
  const [includeWeb, setIncludeWeb] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<OrchestrateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const goalInputId = useId();
  const webCheckId = useId();
  const { announce } = useAnnouncer();

  useEffect(() => {
    api.listModules().then(setModules).catch(() => setModules([]));
  }, []);

  const handleOrchestrate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim()) return;
    setRunning(true);
    setError(null);
    try {
      const res = await api.orchestrate({
        goal: goal.trim(),
        include_web_research: includeWeb,
      });
      setResult(res);
      announce(`Multi-agent workflow completed in ${res.duration_ms} milliseconds.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run orchestrator.");
    } finally {
      setRunning(false);
    }
  };

  const getModuleHref = (slug: string) => {
    if (slug === "chat") return "/chat";
    if (slug === "documents") return "/documents";
    if (slug === "research") return "/research";
    return `/modules/${slug}`;
  };

  return (
    <>
      <section className="card" aria-labelledby="hero-heading">
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.4rem" }}>
          <span className="pill pill-live">
            <Sparkles size={13} aria-hidden="true" /> Flagship Multi-Agent Ecosystem
          </span>
          <span className="pill">LangGraph + Ollama + pgvector + Supabase</span>
        </div>
        <h1 id="hero-heading" style={{ margin: "0.25rem 0 0.5rem", fontSize: "1.85rem" }}>
          OmniAI Command Center
        </h1>
        <p style={{ margin: 0, color: "var(--text-muted)", maxWidth: "68ch" }}>
          One platform. Multiple AI specialists. Describe any digital task below and let the central
          LangGraph orchestrator plan, delegate to specialist agents, and validate the deliverable.
        </p>

        <form
          onSubmit={handleOrchestrate}
          style={{ marginTop: "1.25rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}
        >
          <div className="field">
            <label htmlFor={goalInputId}>Autonomous Workflow Goal</label>
            <textarea
              id={goalInputId}
              name="goal"
              className="textarea"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleOrchestrate(e);
                }
              }}
              required
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <input
                id={webCheckId}
                type="checkbox"
                checked={includeWeb}
                onChange={(e) => setIncludeWeb(e.target.checked)}
              />
              <label htmlFor={webCheckId} style={{ fontSize: "0.9rem" }}>
                Allow Research Agent to query live web sources
              </label>
            </div>

            <button type="submit" className="btn btn-primary" disabled={running}>
              <Play size={16} aria-hidden="true" />
              <span>{running ? "Orchestrating Agents..." : "Run Multi-Agent Workflow"}</span>
            </button>
          </div>
        </form>

        {error && (
          <p role="alert" style={{ color: "var(--accent-rose)", marginTop: "0.75rem" }}>
            {error}
          </p>
        )}

        {result && (
          <div style={{ marginTop: "1.25rem", display: "grid", gap: "1rem" }}>
            <div className="card-elevated">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  marginBottom: "0.65rem",
                }}
              >
                <strong style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                  <Bot size={16} aria-hidden="true" /> Execution Trace ({result.duration_ms} ms)
                </strong>
                <span className="pill pill-live">
                  <CheckCircle2 size={13} aria-hidden="true" />{" "}
                  {result.validated ? "Validated" : "Completed"}
                </span>
              </div>
              <ol style={{ margin: 0, paddingInlineStart: "1.25rem", display: "grid", gap: "0.45rem" }}>
                {result.trace.map((step, i) => (
                  <li key={i} style={{ fontSize: "0.9rem" }}>
                    <strong>{step.agent}</strong> ({step.role}): {step.summary}{" "}
                    <span style={{ color: "var(--text-muted)" }}>[{step.duration_ms} ms]</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="card-elevated">
              <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Final Deliverable</h2>
              <pre className="prose-pre" style={{ fontSize: "0.92rem" }}>
                {result.final_output}
              </pre>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="modules-heading">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            flexWrap: "wrap",
            gap: "0.5rem",
            marginBottom: "0.85rem",
          }}
        >
          <h2 id="modules-heading" style={{ margin: 0, fontSize: "1.35rem" }}>
            All AI Capabilities ({modules.length})
          </h2>
          <Link href="/admin" style={{ fontSize: "0.9rem", color: "var(--brand)", fontWeight: 600 }}>
            Configure models & governance →
          </Link>
        </div>

        <div className="grid-cards">
          {modules.map((mod) => (
            <article
              key={mod.slug}
              className="card"
              style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "0.85rem" }}
            >
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.4rem",
                    marginBottom: "0.45rem",
                  }}
                >
                  <span className="pill">Stage {mod.stage}</span>
                  <span className={`pill ${mod.status === "live" ? "pill-live" : "pill-preview"}`}>
                    {mod.status === "live" ? "Live" : "Interactive Preview"}
                  </span>
                </div>
                <h3 style={{ margin: "0.25rem 0", fontSize: "1.05rem" }}>{mod.name}</h3>
                <p style={{ margin: "0 0 0.6rem", fontSize: "0.88rem", color: "var(--text-muted)" }}>
                  {mod.tagline}
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                  {mod.technologies.slice(0, 3).map((tech) => (
                    <span key={tech} className="pill" style={{ fontSize: "0.72rem" }}>
                      {tech}
                    </span>
                  ))}
                </div>
              </div>

              <Link href={getModuleHref(mod.slug)} className="btn">
                <span>Open Workspace</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
