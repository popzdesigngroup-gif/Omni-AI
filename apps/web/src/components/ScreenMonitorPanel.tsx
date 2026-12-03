"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Eye, Monitor, MonitorOff, RefreshCw, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import { useAnnouncer } from "./LiveAnnouncer";

interface ScreenMonitorPanelProps {
  onAnalysis?: (analysis: string, modelUsed: string) => void;
  compact?: boolean;
}

export function ScreenMonitorPanel({ onAnalysis, compact = false }: ScreenMonitorPanelProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const questionId = useId();
  const autoId = useId();
  const { announce } = useAnnouncer();

  const [sharing, setSharing] = useState(false);
  const [resolution, setResolution] = useState<string>("");
  const [question, setQuestion] = useState(
    "Analyze what is visible on this screen, highlight any errors, key metrics, or recommended actions."
  );
  const [autoWatch, setAutoWatch] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [modelMeta, setModelMeta] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const stopScreenShare = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setSharing(false);
    setAutoWatch(false);
    setResolution("");
  }, []);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startScreenShare = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError("Screen capture (getDisplayMedia) is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 5, max: 15 } },
        audio: false,
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => stopScreenShare();
      }
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setResolution(`${videoRef.current.videoWidth || 1280}×${videoRef.current.videoHeight || 720}`);
      }
      setSharing(true);
      announce("J.A.R.V.I.S. screen monitor active.");
    } catch (err) {
      setError(err instanceof Error ? `Screen share cancelled or unavailable: ${err.message}` : "Screen share failed.");
    }
  };

  const captureAndAnalyze = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !sharing || video.videoWidth === 0 || analyzing) return;
    setAnalyzing(true);
    setError(null);
    try {
      const maxWidth = 1024;
      const scale = Math.min(1, maxWidth / video.videoWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.floor(video.videoHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable.");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
      setResolution(`${video.videoWidth}×${video.videoHeight}`);

      const res = await api.analyzeScreen({
        image_data_url: dataUrl,
        question: question.trim() || "Describe what is visible on screen.",
      });
      setAnalysis(res.analysis);
      setModelMeta(`${res.model_used} • ${res.provider_status}`);
      onAnalysis?.(res.analysis, res.model_used);
      announce("Screen frame analyzed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Screen analysis failed.");
    } finally {
      setAnalyzing(false);
    }
  }, [sharing, analyzing, question, onAnalysis, announce]);

  useEffect(() => {
    if (!sharing || !autoWatch) return;
    const id = window.setInterval(() => {
      void captureAndAnalyze();
    }, 15000);
    return () => window.clearInterval(id);
  }, [sharing, autoWatch, captureAndAnalyze]);

  return (
    <div style={{ display: "grid", gap: "0.9rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          <span className={`pill ${sharing ? "pill-live" : ""}`}>
            <Monitor size={13} aria-hidden="true" />
            {sharing ? `Screen Feed Live (${resolution || "HD"})` : "Screen Monitor Standby"}
          </span>
          {autoWatch && sharing && (
            <span className="pill pill-preview">
              <Eye size={13} aria-hidden="true" /> Auto-Watch (15s)
            </span>
          )}
        </div>

        <button
          type="button"
          className={`btn ${sharing ? "" : "btn-primary"}`}
          onClick={() => (sharing ? stopScreenShare() : void startScreenShare())}
        >
          {sharing ? <MonitorOff size={15} aria-hidden="true" /> : <Monitor size={15} aria-hidden="true" />}
          <span>{sharing ? "Stop Screen Share" : "Share Screen / Window"}</span>
        </button>
      </div>

      {error && (
        <p role="alert" style={{ color: "var(--accent-amber)", margin: 0, fontSize: "0.88rem" }}>
          {error}
        </p>
      )}

      <div
        style={{
          position: "relative",
          width: "100%",
          minHeight: compact ? "200px" : "270px",
          borderRadius: "0.85rem",
          overflow: "hidden",
          border: "1px solid var(--border)",
          background: "#030712",
          display: "grid",
          placeItems: "center",
        }}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          style={{
            width: "100%",
            maxHeight: compact ? "220px" : "300px",
            objectFit: "contain",
            display: sharing ? "block" : "none",
          }}
        />
        {!sharing && (
          <div style={{ textAlign: "center", padding: "1.25rem", color: "#94a3b8" }}>
            <Monitor size={34} aria-hidden="true" style={{ marginBottom: "0.4rem", color: "#38bdf8" }} />
            <div style={{ fontSize: "0.9rem" }}>
              Share any screen, IDE window, or browser tab so J.A.R.V.I.S. can monitor and analyze it live.
            </div>
          </div>
        )}
      </div>

      <div className="field">
        <label htmlFor={questionId}>What should J.A.R.V.I.S. inspect on screen?</label>
        <input
          id={questionId}
          type="text"
          className="input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.6rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          <input
            id={autoId}
            type="checkbox"
            checked={autoWatch}
            disabled={!sharing}
            onChange={(e) => setAutoWatch(e.target.checked)}
          />
          <label htmlFor={autoId} style={{ fontSize: "0.88rem" }}>
            Auto-analyze every 15s while sharing
          </label>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={!sharing || analyzing}
          onClick={() => void captureAndAnalyze()}
        >
          {analyzing ? <RefreshCw size={15} aria-hidden="true" /> : <Sparkles size={15} aria-hidden="true" />}
          <span>{analyzing ? "Inspecting Frame..." : "Analyze Screen Now"}</span>
        </button>
      </div>

      {analysis && (
        <div className="card-elevated">
          <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginBottom: "0.35rem" }}>
            {modelMeta}
          </div>
          <pre className="prose-pre" style={{ fontSize: "0.9rem" }}>
            {analysis}
          </pre>
        </div>
      )}
    </div>
  );
}
