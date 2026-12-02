"use client";

import React, { useEffect, useId, useState } from "react";
import { BookOpen, Search, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { DocumentQueryResponse, DocumentRecord, StudyArtifactResponse } from "@/lib/types";
import { UploadDialog } from "@/components/UploadDialog";
import { useAnnouncer } from "@/components/LiveAnnouncer";

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [question, setQuestion] = useState("");
  const [queryResult, setQueryResult] = useState<DocumentQueryResponse | null>(null);
  const [studyResult, setStudyResult] = useState<StudyArtifactResponse | null>(null);
  const [loadingQuery, setLoadingQuery] = useState(false);
  const [loadingStudy, setLoadingStudy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const docSelectId = useId();
  const questionInputId = useId();
  const tableCaptionId = useId();
  const { announce } = useAnnouncer();

  const refreshDocs = async () => {
    try {
      const list = await api.listDocuments();
      setDocs(list);
    } catch {
      setDocs([]);
    }
  };

  useEffect(() => {
    void refreshDocs();
  }, []);

  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoadingQuery(true);
    setError(null);
    try {
      const res = await api.queryDocuments({
        question: question.trim(),
        document_id: selectedDocId || undefined,
      });
      setQueryResult(res);
      announce(`Found ${res.citations.length} matching document citations.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed.");
    } finally {
      setLoadingQuery(false);
    }
  };

  const handleStudy = async (docId: string, type: "summary" | "notes" | "quiz") => {
    setLoadingStudy(true);
    setError(null);
    try {
      const res = await api.generateStudyArtifact(docId, type);
      setStudyResult(res);
      announce(`Generated ${type} for selected document.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Artifact generation failed.");
    } finally {
      setLoadingStudy(false);
    }
  };

  const handleDelete = async (docId: string, filename: string) => {
    await api.deleteDocument(docId);
    setDocs((prev) => prev.filter((d) => d.id !== docId));
    if (selectedDocId === docId) setSelectedDocId("");
    announce(`Deleted ${filename}.`);
  };

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <span className="pill pill-live">Stage 2 — RAG & Vector Search</span>
          <h1 style={{ margin: "0.35rem 0 0", fontSize: "1.65rem" }}>Document Intelligence</h1>
        </div>
        <UploadDialog onUploaded={(doc) => setDocs((prev) => [doc, ...prev])} />
      </div>

      <section className="card" aria-label="Indexed knowledge base">
        <div tabIndex={0} role="region" aria-labelledby={tableCaptionId} className="table-wrapper">
          <table className="omni-table">
            <caption id={tableCaptionId}>Uploaded Workspace Documents ({docs.length})</caption>
            <thead>
              <tr>
                <th scope="col">Filename</th>
                <th scope="col">Chunks</th>
                <th scope="col">Size</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {docs.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ color: "var(--text-muted)" }}>
                    No documents uploaded yet. Click &ldquo;Upload Document&rdquo; to ingest a PDF, Markdown, or text file.
                  </td>
                </tr>
              ) : (
                docs.map((doc) => (
                  <tr key={doc.id}>
                    <th scope="row">{doc.filename}</th>
                    <td data-label="Chunks">{doc.chunk_count}</td>
                    <td data-label="Size">{Math.max(1, Math.round(doc.size_bytes / 1024))} KB</td>
                    <td data-label="Status">
                      <span className="pill pill-live">{doc.status}</span>
                    </td>
                    <td data-label="Actions">
                      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn"
                          disabled={loadingStudy}
                          onClick={() => void handleStudy(doc.id, "notes")}
                        >
                          <BookOpen size={14} aria-hidden="true" />
                          <span>Notes</span>
                        </button>
                        <button
                          type="button"
                          className="btn"
                          disabled={loadingStudy}
                          onClick={() => void handleStudy(doc.id, "quiz")}
                        >
                          <span>Quiz</span>
                        </button>
                        <button
                          type="button"
                          className="btn"
                          aria-label={`Delete ${doc.filename}`}
                          onClick={() => void handleDelete(doc.id, doc.filename)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" aria-labelledby="rag-qa-heading">
        <h2 id="rag-qa-heading" style={{ marginTop: 0, fontSize: "1.2rem" }}>
          Semantic RAG Q&A
        </h2>
        <search>
          <form onSubmit={handleQuery} style={{ display: "grid", gap: "0.85rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(200px, 280px) minmax(0, 1fr)", gap: "0.75rem" }}>
              <div className="field">
                <label htmlFor={docSelectId}>Scope Document</label>
                <select
                  id={docSelectId}
                  className="select"
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                >
                  <option value="">All Workspace Documents</option>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.filename}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor={questionInputId}>Ask a question grounded in your documents</label>
                <input
                  id={questionInputId}
                  type="search"
                  className="input"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g., What are the primary action items or policy incentives?"
                  required
                />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="btn btn-primary" disabled={loadingQuery}>
                <Search size={16} aria-hidden="true" />
                <span>{loadingQuery ? "Searching Vectors..." : "Query Knowledge Base"}</span>
              </button>
            </div>
          </form>
        </search>

        {error && (
          <p role="alert" style={{ color: "var(--accent-rose)", marginTop: "0.75rem" }}>
            {error}
          </p>
        )}

        {queryResult && (
          <div style={{ marginTop: "1rem", display: "grid", gap: "0.85rem" }}>
            <div className="card-elevated">
              <pre className="prose-pre">{queryResult.answer}</pre>
            </div>
            {queryResult.citations.length > 0 && (
              <div style={{ display: "grid", gap: "0.5rem" }}>
                <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Retrieved Citations</h3>
                {queryResult.citations.map((c) => (
                  <div key={`${c.document_id}-${c.chunk_index}`} className="card-elevated">
                    <div style={{ fontSize: "0.82rem", fontWeight: 700, marginBottom: "0.25rem" }}>
                      [{c.index}] {c.filename} — Chunk {c.chunk_index} (similarity {c.similarity})
                    </div>
                    <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>{c.excerpt}...</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {studyResult && (
          <div className="card-elevated" style={{ marginTop: "1rem" }}>
            <h3 style={{ marginTop: 0, textTransform: "capitalize" }}>
              Generated Study {studyResult.artifact_type}
            </h3>
            <pre className="prose-pre">{studyResult.content}</pre>
          </div>
        )}
      </section>
    </>
  );
}
