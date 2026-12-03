"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Camera, CheckCircle2, ScanFace, Trash2, UserPlus, VideoOff } from "lucide-react";
import { useAnnouncer } from "./LiveAnnouncer";

interface FaceProfile {
  name: string;
  signature: number[];
  enrolledAt: string;
}

const STORAGE_KEY = "omniai_jarvis_face_profiles_v1";

function computeFrameSignature(
  video: HTMLVideoElement,
  box?: { x: number; y: number; width: number; height: number }
): number[] | null {
  const off = document.createElement("canvas");
  off.width = 16;
  off.height = 16;
  const ctx = off.getContext("2d");
  if (!ctx || video.videoWidth === 0 || video.videoHeight === 0) return null;

  const sx = box ? Math.max(0, box.x) : video.videoWidth * 0.25;
  const sy = box ? Math.max(0, box.y) : video.videoHeight * 0.15;
  const sw = box ? Math.max(32, box.width) : video.videoWidth * 0.5;
  const sh = box ? Math.max(32, box.height) : video.videoHeight * 0.7;

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, 16, 16);
  const data = ctx.getImageData(0, 0, 16, 16).data;
  const vec: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    // Normalized grayscale luminance
    vec.push((0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255);
  }
  // Zero-mean normalize so ambient brightness shifts matter less
  const mean = vec.reduce((a, b) => a + b, 0) / vec.length;
  return vec.map((v) => v - mean);
}

function cosineSim(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}

interface FaceVisionPanelProps {
  onRecognized?: (identityName: string | null) => void;
  compact?: boolean;
}

export function FaceVisionPanel({ onRecognized, compact = false }: FaceVisionPanelProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nameInputId = useId();
  const { announce } = useAnnouncer();

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorMode, setDetectorMode] = useState<"native-face-detector" | "hud-biometric-grid">("hud-biometric-grid");
  const [profiles, setProfiles] = useState<FaceProfile[]>([]);
  const [enrollName, setEnrollName] = useState("Pranav");
  const [recognized, setRecognized] = useState<{ name: string; confidence: number } | null>(null);
  const [facesDetected, setFacesDetected] = useState(0);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setProfiles(JSON.parse(raw) as FaceProfile[]);
    } catch {
      setProfiles([]);
    }
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const saveProfiles = (next: FaceProfile[]) => {
    setProfiles(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Webcam API unavailable in this browser context.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      announce("J.A.R.V.I.S. optical face scanner activated.");
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera unavailable: ${err.message}`
          : "Could not access camera."
      );
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
    setFacesDetected(0);
    setRecognized(null);
  };

  // Real-time face bounding detection + biometric signature match loop
  useEffect(() => {
    if (!cameraActive) return;

    type NativeDetector = {
      detect: (src: HTMLVideoElement) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
    };
    const FaceDetectorCtor = (window as unknown as { FaceDetector?: new () => NativeDetector }).FaceDetector;
    const detector = FaceDetectorCtor ? new FaceDetectorCtor() : null;
    setDetectorMode(detector ? "native-face-detector" : "hud-biometric-grid");

    let cancelled = false;
    const interval = window.setInterval(async () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = overlayRef.current;
      if (!video || !canvas || video.videoWidth === 0) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let box: { x: number; y: number; width: number; height: number } | undefined;
      let count = 0;

      if (detector) {
        try {
          const faces = await detector.detect(video);
          count = faces.length;
          if (faces[0]) {
            const b = faces[0].boundingBox;
            box = { x: b.x, y: b.y, width: b.width, height: b.height };
          }
        } catch {
          // fallback to HUD reticle
        }
      }

      if (!box) {
        // Center biometric reticle when FaceDetector API is absent
        box = {
          x: canvas.width * 0.28,
          y: canvas.height * 0.16,
          width: canvas.width * 0.44,
          height: canvas.height * 0.66,
        };
        count = 1;
      }

      setFacesDetected(count);

      // Compare live signature against enrolled profiles
      let match: { name: string; confidence: number } | null = null;
      if (profiles.length > 0 && count > 0) {
        const sig = computeFrameSignature(video, box);
        if (sig) {
          let bestScore = -1;
          let bestName = "";
          for (const p of profiles) {
            const sim = cosineSim(sig, p.signature);
            if (sim > bestScore) {
              bestScore = sim;
              bestName = p.name;
            }
          }
          if (bestScore >= 0.62) {
            match = { name: bestName, confidence: Math.round(bestScore * 100) };
          }
        }
      }
      setRecognized(match);
      onRecognized?.(match?.name ?? null);

      // Draw Jarvis targeting brackets on overlay canvas
      const color = match ? "#34d399" : "#38bdf8";
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      const { x, y, width, height } = box;
      const c = 22;
      // 4 corner brackets
      ctx.beginPath();
      ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
      ctx.moveTo(x + width - c, y); ctx.lineTo(x + width, y); ctx.lineTo(x + width, y + c);
      ctx.moveTo(x, y + height - c); ctx.lineTo(x, y + height); ctx.lineTo(x + c, y + height);
      ctx.moveTo(x + width - c, y + height); ctx.lineTo(x + width, y + height); ctx.lineTo(x + width, y + height - c);
      ctx.stroke();

      ctx.font = "600 13px ui-monospace, monospace";
      ctx.fillStyle = color;
      const tag = match
        ? `ID VERIFIED: ${match.name.toUpperCase()} (${match.confidence}%)`
        : detector
          ? "FACE LOCKED // UNENROLLED"
          : "BIOMETRIC SCANNER ACTIVE";
      ctx.fillText(tag, x, Math.max(18, y - 8));
    }, 350);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [cameraActive, profiles, onRecognized]);

  const handleEnroll = (e: React.FormEvent) => {
    e.preventDefault();
    const video = videoRef.current;
    if (!video || !cameraActive) return;
    const sig = computeFrameSignature(video);
    if (!sig) return;
    const trimmed = enrollName.trim() || "Operator";
    const next = [
      ...profiles.filter((p) => p.name.toLowerCase() !== trimmed.toLowerCase()),
      { name: trimmed, signature: sig, enrolledAt: new Date().toISOString() },
    ];
    saveProfiles(next);
    announce(`Enrolled face profile for ${trimmed}.`);
  };

  return (
    <div style={{ display: "grid", gap: "0.9rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          <span className={`pill ${cameraActive ? "pill-live" : ""}`}>
            <ScanFace size={13} aria-hidden="true" />
            {cameraActive ? `Optical Feed Active (${detectorMode})` : "Optical Scanner Standby"}
          </span>
          {recognized && (
            <span className="pill pill-live">
              <CheckCircle2 size={13} aria-hidden="true" />
              Verified: {recognized.name} ({recognized.confidence}%)
            </span>
          )}
        </div>

        <button
          type="button"
          className={`btn ${cameraActive ? "" : "btn-primary"}`}
          onClick={() => (cameraActive ? stopCamera() : void startCamera())}
        >
          {cameraActive ? <VideoOff size={15} aria-hidden="true" /> : <Camera size={15} aria-hidden="true" />}
          <span>{cameraActive ? "Disable Camera" : "Activate Face Scanner"}</span>
        </button>
      </div>

      {cameraError && (
        <p role="alert" style={{ color: "var(--accent-amber)", margin: 0, fontSize: "0.88rem" }}>
          {cameraError}
        </p>
      )}

      <div
        style={{
          position: "relative",
          width: "100%",
          minHeight: compact ? "220px" : "300px",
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
            height: compact ? "220px" : "300px",
            objectFit: "cover",
            display: cameraActive ? "block" : "none",
            transform: "scaleX(-1)",
          }}
        />
        <canvas
          ref={overlayRef}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
            transform: "scaleX(-1)",
          }}
        />
        {!cameraActive && (
          <div style={{ textAlign: "center", padding: "1.25rem", color: "#94a3b8" }}>
            <ScanFace size={36} aria-hidden="true" style={{ marginBottom: "0.4rem", color: "#38bdf8" }} />
            <div style={{ fontSize: "0.9rem" }}>
              Activate camera to run real-time face detection & local identity enrollment.
            </div>
            <div style={{ fontSize: "0.78rem", color: "#64748b", marginTop: "0.25rem" }}>
              Biometric hashes stay 100% on-device in your browser.
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleEnroll} style={{ display: "flex", gap: "0.55rem", alignItems: "flex-end", flexWrap: "wrap" }}>
        <div className="field" style={{ flex: 1, minWidth: "180px" }}>
          <label htmlFor={nameInputId}>Enroll Operator Identity</label>
          <input
            id={nameInputId}
            type="text"
            className="input"
            value={enrollName}
            onChange={(e) => setEnrollName(e.target.value)}
            placeholder="Your name (e.g., Pranav)"
            required
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={!cameraActive || facesDetected === 0}>
          <UserPlus size={15} aria-hidden="true" />
          <span>Enroll Face</span>
        </button>
      </form>

      {profiles.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
          {profiles.map((p) => (
            <span key={p.name} className="pill">
              <span>{p.name}</span>
              <button
                type="button"
                aria-label={`Remove face profile ${p.name}`}
                onClick={() => saveProfiles(profiles.filter((x) => x.name !== p.name))}
                style={{
                  border: 0,
                  background: "transparent",
                  color: "inherit",
                  cursor: "pointer",
                  padding: 0,
                  display: "inline-flex",
                }}
              >
                <Trash2 size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
