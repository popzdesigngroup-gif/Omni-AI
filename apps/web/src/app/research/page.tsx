"use client";

import React, { useEffect, useId, useState } from "react";
import { ExternalLink, Globe, Play } from "lucide-react";
import { api } from "@/lib/api";
import type { ResearchReportRecord } from "@/lib/types";
import { useAnnouncer } from "@/components/LiveAnnouncer";

export default function ResearchPage() {
  const [reports, setReports] = useState<ResearchReportRecord[]>([]);
  const [activeReport, setActiveReport] = useState<ResearchReportRecord | null>(null);
  const [topic, setTopic] = useState("");
  const [depth, setDepth] = useState<"quick" | "deep">("quick");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const topicInputId = useId();
  const depthSelectId = useId();
  const { announce } = useAnnouncer();

  useEffect(() => {
    api
      .listResearch()
      .then((list) => {
        setReports(list);
        if (list.length > 0) setActiveReport(list[0]);
      })
      .catch(() => setReports([]));
  }, []);

  const handleResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || running) return;
    setRunning(true);
    setError(null);
    try {
      const report = await api.runResearch({
        topic: topic.trim(),
        depth,
        max_sources: depth === "deep" ? 8 : 5,
      });
      setReports((prev) => [report, ...prev]);
      setActiveReport(report);
      setTopic("");
      announce(`Research report compiled with ${report.sources.length} sources.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Research run failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <div>
        <span className="pill pill-live">Stage 3 — Autonomous Web Discovery</span>
        <h1 style={{ margin: "0.35rem 0 0", fontSize: "1.65rem" }}>AI Research Agent</h1>
      </div>

      <section className="card" aria-labelledby="research-form-heading">
        <h2 id="research-form-heading" style={{ marginTop: 0, fontSize: "1.15rem" }}>
          Launch New Research Mission
        </h2>
        <form onSubmit={handleResearch} style={{ display: "grid", gap: "0.85rem" }}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 180px", gap: "0.75rem" }}>
            <div className="field">
              <label htmlFor={topicInputId}>Research Topic or Question</label>
              <input
                id={topicInputId}
                type="text"
                className="input"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Electric vehicle charging trends in Tamil Nadu 2026"
                required
              />
            </div>
            <div className="field">
              <label htmlFor={depthSelectId}>Depth</label>
              <select
                id={depthSelectId}
                className="select"
                value={depth}
                onChange={(e) => setDepth(e.target.value as "quick" | "deep")}
              >
                <option value="quick">Quick (5 sources)</option>
                <option value="deep">Deep (8 sources)</option>
              </select>
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="btn btn-primary" disabled={running}>
              <Play size={16} aria-hidden="true" />
              <span>{running ? "Researching Web..." : "Generate Research Report"}</span>
            </button>
          </div>
        </form>
        {error && (
          <p role="alert" style={{ color: "var(--accent-rose)", marginTop: "0.75rem" }}>
            {error}
          </p>
        )}
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 280px) minmax(0, 1fr)", gap: "1rem" }}>
        <section className="card" aria-label="Saved research reports">
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Report History</h2>
          {reports.length === 0 ? (
            <p style={{ fontSize: "0.88rem", color: "var(--text-muted)" }}>
              No research reports yet.
            </p>
          ) : (
            <ul className="nav-list">
              {reports.map((rep) => (
                <li key={rep.id}>
                  <button
                    type="button"
                    className="btn"
                    style={{
                      width: "100%",
                      justifyContent: "flex-start",
                      textAlign: "start",
                      background: activeReport?.id === rep.id ? "var(--bg-elevated)" : "transparent",
                    }}
                    onClick={() => setActiveReport(rep)}
                  >
                    <Globe size={15} aria-hidden="true" />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {rep.topic}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-label="Selected research report">
          {!activeReport ? (
            <p style={{ color: "var(--text-muted)", margin: 0 }}>
              Run a research mission to collect live web sources and compile a structured report.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "1rem" }}>
              <div>
                <h2 style={{ margin: "0 0 0.35rem" }}>{activeReport.topic}</h2>
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
                  {activeReport.summary}
                </p>
              </div>

              <div className="card-elevated">
                <pre className="prose-pre" style={{ fontSize: "0.92rem" }}>
                  {activeReport.report_markdown}
                </pre>
              </div>

              <div>
                <h3 style={{ margin: "0 0 0.5rem", fontSize: "1rem" }}>
                  Collected Sources ({activeReport.sources.length})
                </h3>
                <div style={{ display: "grid", gap: "0.5rem" }}>
                  {activeReport.sources.map((src, idx) => (
                    <a
                      key={`${src.url}-${idx}`}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="card-elevated"
                      style={{ display: "block" }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                        <strong>
                          [{idx + 1}] {src.title}
                        </strong>
                        <ExternalLink size={14} aria-hidden="true" />
                      </div>
                      <p style={{ margin: "0.25rem 0 0", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                        {src.snippet || src.url}
                      </p>
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
