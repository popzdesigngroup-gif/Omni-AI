"use client";

import React, { useEffect, useState } from "react";

interface PopzJarvisCoreProps {
  active: boolean;
  listening: boolean;
  speaking: boolean;
  holoEnabled: boolean;
  reflexEnabled: boolean;
  ollamaOnline: boolean;
  providerLabel: string;
  modelName: string;
  statusLine: string;
  onPulse: () => void;
}

export function PopzJarvisCore({
  active,
  listening,
  speaking,
  holoEnabled,
  reflexEnabled,
  ollamaOnline,
  providerLabel,
  modelName,
  statusLine,
  onPulse,
}: PopzJarvisCoreProps) {
  const [visualMode, setVisualMode] = useState<"RING" | "CUBE" | "FACE">("RING");
  const [clock, setClock] = useState("--:--:--");

  useEffect(() => {
    const update = () => {
      setClock(
        new Date().toLocaleTimeString([], {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, []);

  const outerTicks = Array.from({ length: 60 }, (_, i) => i * 6);
  const innerTicks = Array.from({ length: 24 }, (_, i) => i * 15);
  const isEnergized = active || listening || speaking;

  return (
    <div className="popz-stage" data-holo={holoEnabled ? "true" : "false"}>
      {holoEnabled && <div className="popz-holo-grid" aria-hidden="true" />}

      {/* Top telemetry bar */}
      <div className="popz-telemetry-bar">
        <span className={`jarvis-status-pill ${ollamaOnline ? "is-online" : "is-fallback"}`}>
          <span className="jarvis-pulse-dot" />
          {ollamaOnline ? "ONLINE" : "DEMO"}
        </span>
        <span className="jarvis-model-pill">
          ◆ {modelName.toUpperCase()} · {providerLabel.toUpperCase()}
        </span>
        <span className="jarvis-model-pill" style={{ color: "#94a3b8" }}>
          {clock}
        </span>
      </div>

      {/* Centered POPZ Circular Holographic Reactor */}
      <div className="popz-core-wrap">
        {reflexEnabled && (
          <>
            <span className="popz-sonar-ring" aria-hidden="true" />
            <span className="popz-sonar-ring is-delayed" aria-hidden="true" />
          </>
        )}

        <button
          type="button"
          className="popz-reactor-btn"
          data-active={isEnergized ? "true" : "false"}
          onClick={onPulse}
          aria-label="POPZ Jarvis Core. Click for system diagnostics."
        >
          {visualMode === "RING" && (
            <svg viewBox="0 0 320 320" className="popz-svg" aria-hidden="true">
              {/* Outermost degree tick ring */}
              <g className="popz-spin-slow">
                {outerTicks.map((deg) => (
                  <line
                    key={deg}
                    x1="160"
                    y1="10"
                    x2="160"
                    y2={deg % 30 === 0 ? "26" : "18"}
                    stroke={deg % 30 === 0 ? "#38bdf8" : "rgba(56,189,248,0.35)"}
                    strokeWidth={deg % 30 === 0 ? "2.2" : "1.2"}
                    transform={`rotate(${deg} 160 160)`}
                  />
                ))}
              </g>

              {/* Dashed cyan orbital ring */}
              <g className="popz-spin-ccw">
                <circle
                  cx="160"
                  cy="160"
                  r="126"
                  fill="none"
                  stroke="rgba(56,189,248,0.4)"
                  strokeWidth="1.5"
                  strokeDasharray="10 8"
                />
                <circle
                  cx="160"
                  cy="160"
                  r="114"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="4.5"
                  strokeDasharray="120 595"
                  strokeLinecap="round"
                />
                <circle
                  cx="160"
                  cy="160"
                  r="114"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="4.5"
                  strokeDasharray="85 630"
                  strokeDashoffset="-260"
                  strokeLinecap="round"
                />
              </g>

              {/* Inner segmented telemetry ring */}
              <g className="popz-spin-fast">
                {innerTicks.map((deg) => (
                  <line
                    key={deg}
                    x1="160"
                    y1="62"
                    x2="160"
                    y2="71"
                    stroke="rgba(125,211,252,0.55)"
                    strokeWidth="2"
                    transform={`rotate(${deg} 160 160)`}
                  />
                ))}
                <circle
                  cx="160"
                  cy="160"
                  r="82"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.5"
                  strokeDasharray="90 50 40 70"
                />
              </g>

              {/* Inner glowing ring */}
              <circle
                cx="160"
                cy="160"
                r="62"
                fill="rgba(56,189,248,0.08)"
                stroke="rgba(56,189,248,0.65)"
                strokeWidth="1.5"
              />
            </svg>
          )}

          {visualMode === "CUBE" && (
            <svg viewBox="0 0 320 320" className="popz-svg" aria-hidden="true">
              <circle cx="160" cy="160" r="134" fill="none" stroke="rgba(56,189,248,0.24)" strokeWidth="1.5" strokeDasharray="8 8" />
              <g className="popz-spin-slow">
                <polygon
                  points="160,44 260,102 260,218 160,276 60,218 60,102"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.4"
                />
                <polygon
                  points="160,82 227,121 227,199 160,238 93,199 93,121"
                  fill="rgba(56,189,248,0.08)"
                  stroke="#fbbf24"
                  strokeWidth="2"
                />
                <line x1="160" y1="44" x2="160" y2="82" stroke="#38bdf8" strokeWidth="1.5" />
                <line x1="260" y1="102" x2="227" y2="121" stroke="#38bdf8" strokeWidth="1.5" />
                <line x1="260" y1="218" x2="227" y2="199" stroke="#38bdf8" strokeWidth="1.5" />
                <line x1="160" y1="276" x2="160" y2="238" stroke="#38bdf8" strokeWidth="1.5" />
                <line x1="60" y1="218" x2="93" y2="199" stroke="#38bdf8" strokeWidth="1.5" />
                <line x1="60" y1="102" x2="93" y2="121" stroke="#38bdf8" strokeWidth="1.5" />
              </g>
            </svg>
          )}

          {visualMode === "FACE" && (
            <svg viewBox="0 0 320 320" className="popz-svg" aria-hidden="true">
              <circle cx="160" cy="160" r="130" fill="rgba(56,189,248,0.05)" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="10 6" />
              <path
                d="M104 112 L160 82 L216 112 L228 178 L188 234 L160 246 L132 234 L92 178 Z"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.2"
              />
              <circle cx="128" cy="144" r="9" fill="#38bdf8" />
              <circle cx="192" cy="144" r="9" fill="#38bdf8" />
              <path d="M130 198 Q160 214 190 198" fill="none" stroke="#fbbf24" strokeWidth="2.8" strokeLinecap="round" />
              <line x1="160" y1="82" x2="160" y2="246" stroke="rgba(56,189,248,0.3)" strokeWidth="1.2" />
            </svg>
          )}

          <div className="popz-center-badge">
            <span className="popz-brand-text">POPZ</span>
            <span className="popz-sub-text">
              {listening ? "LISTENING" : speaking ? "SPEAKING" : active ? "THINKING" : "J.A.R.V.I.S."}
            </span>
          </div>
        </button>
      </div>

      {/* Mode Switcher + Equalizer */}
      <div className="popz-controls-below">
        <div className="jarvis-mode-tabs" role="tablist" aria-label="POPZ core visual mode">
          {(["RING", "CUBE", "FACE"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={visualMode === m}
              className={`jarvis-mode-tab ${visualMode === m ? "is-selected" : ""}`}
              onClick={() => setVisualMode(m)}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="jarvis-eq" aria-hidden="true" style={{ marginTop: "0.2rem" }}>
          <span className="jarvis-eq-bar" />
          <span className="jarvis-eq-bar" />
          <span className="jarvis-eq-bar" />
          <span className="jarvis-eq-bar" />
          <span className="jarvis-eq-bar" />
        </div>

        <div className="jarvis-tool-line" style={{ maxWidth: "360px" }}>
          • {statusLine}
        </div>
      </div>
    </div>
  );
}
