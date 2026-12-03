"use client";

import React, { useEffect, useState } from "react";

interface JarvisCoreProps {
  active: boolean;
  statusLabel: string;
  agentCount: number;
  onPulse?: () => void;
}

export function JarvisCore({ active, statusLabel, agentCount, onPulse }: JarvisCoreProps) {
  const [clock, setClock] = useState<string>("--:--:--");

  useEffect(() => {
    const updateClock = () => {
      setClock(
        new Date().toLocaleTimeString([], {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    };
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="jarvis-core-stage" aria-label="J.A.R.V.I.S. neural core telemetry">
      <div className="jarvis-scanline" aria-hidden="true" />

      <div
        style={{
          width: "100%",
          display: "flex",
          justifyContent: "space-between",
          fontSize: "0.72rem",
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: "var(--text-muted)",
        }}
      >
        <span>SYS // J.A.R.V.I.S.</span>
        <span>{clock}</span>
      </div>

      <button
        type="button"
        className="jarvis-reactor"
        data-active={active ? "true" : "false"}
        onClick={onPulse}
        aria-label={`Jarvis Core status: ${statusLabel}. Activate quick orchestration pulse.`}
      >
        <span className="jarvis-ring jarvis-ring-outer" aria-hidden="true" />
        <span className="jarvis-ring jarvis-ring-mid" aria-hidden="true" />
        <span className="jarvis-ring jarvis-ring-inner" aria-hidden="true" />
        <span className="jarvis-core-orb">
          {active ? "ACTIVE" : "J.A.R.V.I.S"}
        </span>
      </button>

      <div className="jarvis-eq" aria-hidden="true">
        <span className="jarvis-eq-bar" />
        <span className="jarvis-eq-bar" />
        <span className="jarvis-eq-bar" />
        <span className="jarvis-eq-bar" />
        <span className="jarvis-eq-bar" />
      </div>

      <div
        style={{
          width: "100%",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginTop: "0.5rem",
          fontSize: "0.76rem",
          color: "var(--text-muted)",
        }}
      >
        <span>STATE: {statusLabel}</span>
        <span>AGENTS: {agentCount}</span>
      </div>
    </div>
  );
}
