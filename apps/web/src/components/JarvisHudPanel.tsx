"use client";

import React, { useState } from "react";
import { CATEGORY_META, type NodeCategory } from "@/lib/graphData";

interface JarvisHudPanelProps {
  counts: Record<NodeCategory, number>;
  enabledCategories: Record<NodeCategory, boolean>;
  onToggleCategory: (cat: NodeCategory) => void;
  ollamaOnline: boolean;
  providerLabel?: string;
  modelName: string;
  activeToolText: string;
  activePulse: boolean;
  eyes: boolean;
  holo: boolean;
  focus: boolean;
  reflex: boolean;
  onToggleEyes: () => void;
  onToggleHolo: () => void;
  onToggleFocus: () => void;
  onToggleReflex: () => void;
  onCoreClick: () => void;
}

const ORDERED_CATEGORIES: NodeCategory[] = [
  "Router",
  "Concepts",
  "Suites",
  "Skills",
  "Tools",
  "Notes",
  "Files",
];

export function JarvisHudPanel({
  counts,
  enabledCategories,
  onToggleCategory,
  ollamaOnline,
  providerLabel = "OLLAMA",
  modelName,
  activeToolText,
  activePulse,
  eyes,
  holo,
  focus,
  reflex,
  onToggleEyes,
  onToggleHolo,
  onToggleFocus,
  onToggleReflex,
  onCoreClick,
}: JarvisHudPanelProps) {
  const [visualMode, setVisualMode] = useState<"RING" | "CUBE" | "FACE">("RING");

  const ticks = Array.from({ length: 36 }, (_, i) => i * 10);

  return (
    <aside className="jarvis-right-hud" aria-label="J.A.R.V.I.S. Telemetry and Filters">
      {/* Top-Right FILTER Panel */}
      <section className="jarvis-filter-box" aria-label="Graph category filter">
        <div className="jarvis-panel-kicker">FILTER</div>
        <ul className="jarvis-filter-list">
          {ORDERED_CATEGORIES.map((cat) => {
            const active = enabledCategories[cat];
            const meta = CATEGORY_META[cat];
            return (
              <li key={cat}>
                <button
                  type="button"
                  className={`jarvis-filter-row ${active ? "is-on" : "is-off"}`}
                  onClick={() => onToggleCategory(cat)}
                  aria-pressed={active}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                    <span className="jarvis-dot" style={{ backgroundColor: meta.color }} />
                    <span>{cat}</span>
                  </span>
                  <span className="jarvis-count">{counts[cat] ?? 0}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Center-Right J.A.R.V.I.S. Segmented Core */}
      <div className="jarvis-core-column">
        <button
          type="button"
          className="jarvis-segmented-reactor"
          data-active={activePulse ? "true" : "false"}
          onClick={onCoreClick}
          aria-label="J.A.R.V.I.S. Neural Core. Click to pulse neural orchestrator."
        >
          {visualMode === "RING" && (
            <svg viewBox="0 0 220 220" className="jarvis-svg-core" aria-hidden="true">
              {/* Outer radial tick ring */}
              <g className="jarvis-svg-spin-slow">
                {ticks.map((deg) => (
                  <line
                    key={deg}
                    x1="110"
                    y1="10"
                    x2="110"
                    y2={deg % 30 === 0 ? "22" : "17"}
                    stroke={deg % 30 === 0 ? "#38bdf8" : "rgba(56,189,248,0.42)"}
                    strokeWidth={deg % 30 === 0 ? "2" : "1.2"}
                    transform={`rotate(${deg} 110 110)`}
                  />
                ))}
              </g>
              {/* Amber / Gold orbital arc */}
              <g className="jarvis-svg-spin-ccw">
                <circle
                  cx="110"
                  cy="110"
                  r="78"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="4"
                  strokeDasharray="110 380"
                  strokeLinecap="round"
                />
                <circle
                  cx="110"
                  cy="110"
                  r="78"
                  fill="none"
                  stroke="rgba(56,189,248,0.35)"
                  strokeWidth="1.5"
                  strokeDasharray="6 10"
                />
              </g>
              {/* Inner cyan segments */}
              <g className="jarvis-svg-spin-fast">
                <circle
                  cx="110"
                  cy="110"
                  r="62"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.5"
                  strokeDasharray="70 45 30 60"
                />
                <circle
                  cx="110"
                  cy="110"
                  r="48"
                  fill="none"
                  stroke="rgba(125,211,252,0.45)"
                  strokeWidth="1"
                  strokeDasharray="4 6"
                />
              </g>
            </svg>
          )}

          {visualMode === "CUBE" && (
            <svg viewBox="0 0 220 220" className="jarvis-svg-core" aria-hidden="true">
              <circle cx="110" cy="110" r="88" fill="none" stroke="rgba(56,189,248,0.22)" strokeWidth="1" />
              <g className="jarvis-svg-spin-slow">
                <polygon
                  points="110,36 174,73 174,147 110,184 46,147 46,73"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2"
                />
                <polygon
                  points="110,60 153,85 153,135 110,160 67,135 67,85"
                  fill="rgba(56,189,248,0.08)"
                  stroke="#fbbf24"
                  strokeWidth="1.6"
                />
                <line x1="110" y1="36" x2="110" y2="60" stroke="#38bdf8" strokeWidth="1.2" />
                <line x1="174" y1="73" x2="153" y2="85" stroke="#38bdf8" strokeWidth="1.2" />
                <line x1="174" y1="147" x2="153" y2="135" stroke="#38bdf8" strokeWidth="1.2" />
                <line x1="110" y1="184" x2="110" y2="160" stroke="#38bdf8" strokeWidth="1.2" />
                <line x1="46" y1="147" x2="67" y2="135" stroke="#38bdf8" strokeWidth="1.2" />
                <line x1="46" y1="73" x2="67" y2="85" stroke="#38bdf8" strokeWidth="1.2" />
              </g>
            </svg>
          )}

          {visualMode === "FACE" && (
            <svg viewBox="0 0 220 220" className="jarvis-svg-core" aria-hidden="true">
              <circle cx="110" cy="110" r="86" fill="rgba(56,189,248,0.06)" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="8 6" />
              {/* Neural wireframe mask */}
              <path
                d="M72 78 L110 58 L148 78 L156 122 L130 162 L110 170 L90 162 L64 122 Z"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.8"
              />
              <circle cx="88" cy="100" r="7" fill="#38bdf8" />
              <circle cx="132" cy="100" r="7" fill="#38bdf8" />
              <path d="M90 138 Q110 148 130 138" fill="none" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="110" y1="58" x2="110" y2="170" stroke="rgba(56,189,248,0.35)" strokeWidth="1" />
            </svg>
          )}

          <span className="jarvis-core-title">J.A.R.V.I.S.</span>
        </button>

        {/* Status Badges */}
        <div className="jarvis-status-row">
          <span className={`jarvis-status-pill ${ollamaOnline ? "is-online" : "is-fallback"}`}>
            <span className="jarvis-pulse-dot" />
            {ollamaOnline ? "ONLINE" : "DEMO"}
          </span>
          <span className="jarvis-model-pill">
            ◆ {modelName.toUpperCase()} · {providerLabel.toUpperCase()}
          </span>
        </div>

        {/* Mode Switcher: RING | CUBE | FACE */}
        <div className="jarvis-mode-tabs" role="tablist" aria-label="Reactor visual mode">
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

        <div className="jarvis-tool-line">• {activeToolText}</div>

        {/* 4 HUD Toggles: EYES, HOLO, FOCUS, REFLEX */}
        <div className="jarvis-switch-stack" role="group" aria-label="HUD display switches">
          <button type="button" className={`jarvis-switch-row ${eyes ? "is-on" : ""}`} onClick={onToggleEyes} aria-pressed={eyes}>
            <span>EYES</span>
            <span>{eyes ? "on" : "off"}</span>
          </button>
          <button type="button" className={`jarvis-switch-row ${holo ? "is-on" : ""}`} onClick={onToggleHolo} aria-pressed={holo}>
            <span>HOLO</span>
            <span>{holo ? "on" : "off"}</span>
          </button>
          <button type="button" className={`jarvis-switch-row ${focus ? "is-on" : ""}`} onClick={onToggleFocus} aria-pressed={focus}>
            <span>FOCUS</span>
            <span>{focus ? "on" : "off"}</span>
          </button>
          <button type="button" className={`jarvis-switch-row ${reflex ? "is-on" : ""}`} onClick={onToggleReflex} aria-pressed={reflex}>
            <span>REFLEX</span>
            <span>{reflex ? "active" : "hidden"}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
