"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { api } from "@/lib/api";
import type { DocumentRecord } from "@/lib/types";
import { useAnnouncer } from "./LiveAnnouncer";

interface UploadDialogProps {
  onUploaded: (doc: DocumentRecord) => void;
}

export function UploadDialog({ onUploaded }: UploadDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const fileInputId = useId();
  const hintId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { announce } = useAnnouncer();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF, Markdown, TXT, or CSV file.");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const doc = await api.uploadDocument(file);
      onUploaded(doc);
      announce(`Uploaded and indexed ${doc.filename} into ${doc.chunk_count} chunks.`);
      setFile(null);
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          setError(null);
          dialogRef.current?.showModal();
        }}
      >
        <Upload size={16} aria-hidden="true" />
        <span>Upload Document</span>
      </button>

      <dialog
        ref={dialogRef}
        className="omni-dialog"
        aria-labelledby={titleId}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <h1 id={titleId} style={{ marginTop: 0, fontSize: "1.25rem" }}>
          Ingest Knowledge Document
        </h1>
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div className="field">
            <label htmlFor={fileInputId}>Choose file to chunk & embed</label>
            <span id={hintId} style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
              Supports PDF, Markdown (.md), Plain Text (.txt), and CSV files.
            </span>
            <input
              id={fileInputId}
              name="document"
              type="file"
              accept=".pdf,.md,.txt,.csv,.json"
              aria-describedby={hintId}
              className="input"
              autoFocus
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setError(null);
              }}
            />
          </div>

          {error && (
            <p role="alert" style={{ color: "var(--accent-rose)", margin: 0, fontSize: "0.9rem" }}>
              {error}
            </p>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => dialogRef.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={uploading}>
              {uploading ? "Indexing..." : "Upload & Embed"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
