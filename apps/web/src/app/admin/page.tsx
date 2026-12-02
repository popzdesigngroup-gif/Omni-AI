"use client";

import React, { useEffect, useId, useState } from "react";
import { api } from "@/lib/api";
import type { AdminOverview, ModuleSpec } from "@/lib/types";
import { useAnnouncer } from "@/components/LiveAnnouncer";

export default function AdminPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const modulesCaptionId = useId();
  const auditCaptionId = useId();
  const { announce } = useAnnouncer();

  const loadOverview = async () => {
    try {
      const data = await api.getAdminOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin overview.");
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const toggleModule = async (mod: ModuleSpec) => {
    try {
      const updated = await api.updateModuleConfig(mod.slug, { enabled: !mod.enabled });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              modules: prev.modules.map((m) => (m.slug === updated.slug ? updated : m)),
            }
          : prev
      );
      announce(`${updated.name} ${updated.enabled ? "enabled" : "disabled"}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    }
  };

  return (
    <>
      <div>
        <span className="pill pill-live">Stage 8 — Governance & Observability</span>
        <h1 style={{ margin: "0.35rem 0 0", fontSize: "1.65rem" }}>
          Admin Command Center
        </h1>
      </div>

      {error && (
        <p role="alert" style={{ color: "var(--accent-rose)" }}>
          {error}
        </p>
      )}

      {overview && (
        <>
          <section className="grid-metrics" aria-label="Workspace usage metrics">
            <div className="card">
              <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Conversations</div>
              <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>{overview.metrics.conversations}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Messages</div>
              <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>{overview.metrics.messages}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Indexed Documents</div>
              <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>{overview.metrics.documents}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Research Reports</div>
              <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>{overview.metrics.research_reports}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Agent Runs</div>
              <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>{overview.metrics.agent_runs}</div>
            </div>
          </section>

          <section className="card" aria-label="Module routing configuration">
            <div tabIndex={0} role="region" aria-labelledby={modulesCaptionId} className="table-wrapper">
              <table className="omni-table">
                <caption id={modulesCaptionId}>Module Registry & Model Routing</caption>
                <thead>
                  <tr>
                    <th scope="col">Module</th>
                    <th scope="col">Stage</th>
                    <th scope="col">Default Model</th>
                    <th scope="col">Status</th>
                    <th scope="col">Control</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.modules.map((mod) => (
                    <tr key={mod.slug}>
                      <th scope="row">{mod.name}</th>
                      <td data-label="Stage">Stage {mod.stage}</td>
                      <td data-label="Default Model">
                        <code>{mod.default_model}</code>
                      </td>
                      <td data-label="Status">
                        <span className={`pill ${mod.enabled ? "pill-live" : "pill-offline"}`}>
                          {mod.enabled ? "Enabled" : "Disabled"}
                        </span>
                      </td>
                      <td data-label="Control">
                        <button
                          type="button"
                          className="btn"
                          onClick={() => void toggleModule(mod)}
                        >
                          {mod.enabled ? "Disable" : "Enable"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card" aria-label="Security audit log">
            <div tabIndex={0} role="region" aria-labelledby={auditCaptionId} className="table-wrapper">
              <table className="omni-table">
                <caption id={auditCaptionId}>Recent Audit Logs ({overview.audit_logs.length})</caption>
                <thead>
                  <tr>
                    <th scope="col">Action</th>
                    <th scope="col">Resource</th>
                    <th scope="col">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.audit_logs.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ color: "var(--text-muted)" }}>
                        No audit events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    overview.audit_logs.map((log) => (
                      <tr key={log.id}>
                        <th scope="row">{log.action}</th>
                        <td data-label="Resource">
                          <code>{log.resource}</code>
                        </td>
                        <td data-label="Timestamp">{new Date(log.created_at).toLocaleString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
