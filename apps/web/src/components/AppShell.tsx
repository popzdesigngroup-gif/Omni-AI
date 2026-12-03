"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Cpu,
  FileText,
  Globe,
  LayoutDashboard,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Monitor,
  Code2,
  BarChart3,
  Image as ImageIcon,
  Video,
  Mic,
  Share2,
  CalendarClock,
  TrendingUp,
  Headphones,
  Pause,
  Play,
  Newspaper,
} from "lucide-react";
import { api } from "@/lib/api";
import type { PlatformStatus } from "@/lib/types";
import { AuthDialog } from "./AuthDialog";

const CORE_NAV = [
  { href: "/", label: "Command Center", icon: LayoutDashboard, badge: "Hub" },
  { href: "/daily", label: "Daily Assistant & News", icon: Newspaper, badge: "Daily" },
  { href: "/chat", label: "AI Chat Assistant", icon: MessageSquare, badge: "S1" },
  { href: "/documents", label: "Document Intelligence", icon: FileText, badge: "S2" },
  { href: "/research", label: "AI Research Agent", icon: Globe, badge: "S3" },
  { href: "/admin", label: "Admin & Governance", icon: ShieldCheck, badge: "S8" },
];

const SPECIALIST_NAV = [
  { slug: "orchestrator", label: "Multi-Agent Orchestrator", icon: Bot, stage: "S4" },
  { slug: "image-studio", label: "AI Image Studio", icon: ImageIcon, stage: "S5" },
  { slug: "video-studio", label: "AI Video Studio", icon: Video, stage: "S5" },
  { slug: "voice-assistant", label: "AI Voice Assistant", icon: Mic, stage: "S5" },
  { slug: "coding-agent", label: "AI Coding Agent", icon: Code2, stage: "S6" },
  { slug: "data-analyst", label: "AI Data Analyst", icon: BarChart3, stage: "S6" },
  { slug: "social-media", label: "AI Social Media", icon: Share2, stage: "S7" },
  { slug: "meeting-assistant", label: "AI Meeting Assistant", icon: CalendarClock, stage: "S7" },
  { slug: "business-intelligence", label: "AI Business Intel", icon: TrendingUp, stage: "S7" },
  { slug: "customer-support", label: "AI Customer Support", icon: Headphones, stage: "S7" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [status, setStatus] = useState<PlatformStatus | null>(null);
  const [theme, setTheme] = useState<"system" | "light" | "dark">("dark");
  const [motionPaused, setMotionPaused] = useState(false);
  const statusDialogRef = useRef<HTMLDialogElement>(null);
  const statusTitleId = useId();

  useEffect(() => {
    api.getStatus().then(setStatus).catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") {
      root.removeAttribute("data-theme");
    } else {
      root.setAttribute("data-theme", theme);
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (motionPaused) {
      root.setAttribute("data-hud-motion", "paused");
    } else {
      root.removeAttribute("data-hud-motion");
    }
  }, [motionPaused]);

  // Progressive fallback for browsers lacking <dialog closedby="any">
  useEffect(() => {
    const dialog = statusDialogRef.current;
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

  const cycleTheme = () => {
    setTheme((prev) => (prev === "system" ? "dark" : prev === "dark" ? "light" : "system"));
  };

  if (pathname === "/") {
    return (
      <>
        <a href="#main-content" className="skip-link visually-hidden">
          Skip to main content
        </a>
        {children}
      </>
    );
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <aside className="sidebar scroller" aria-label="Workspace sidebar">
        <Link href="/" className="brand-mark">
          <span className="brand-badge" aria-hidden="true">
            <Sparkles size={18} />
          </span>
          <span>OmniAI</span>
        </Link>

        <nav aria-label="Primary">
          <p className="nav-group-label">Core Platform</p>
          <ul className="nav-list">
            {CORE_NAV.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="nav-link"
                    aria-current={active ? "page" : undefined}
                  >
                    <span className="nav-link-inner">
                      <Icon size={16} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <span className="pill">{item.badge}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <nav aria-label="Specialist Modules">
          <p className="nav-group-label">Specialist Ecosystem</p>
          <ul className="nav-list">
            {SPECIALIST_NAV.map((item) => {
              const Icon = item.icon;
              const href = `/modules/${item.slug}`;
              const active = pathname === href;
              return (
                <li key={item.slug}>
                  <Link
                    href={href}
                    className="nav-link"
                    aria-current={active ? "page" : undefined}
                  >
                    <span className="nav-link-inner">
                      <Icon size={16} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <span className="pill">{item.stage}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              onClick={() => statusDialogRef.current?.showModal()}
              aria-label="Inspect runtime and Ollama status"
            >
              <Cpu size={16} aria-hidden="true" />
              <span>
                {status?.ollama.online
                  ? `Ollama Online (${status.ollama.default_chat_model})`
                  : "Ollama Demo Fallback"}
              </span>
              <span
                className={`pill ${status?.ollama.online ? "pill-live" : "pill-preview"}`}
              >
                {status?.database.pgvector_enabled ? "pgvector" : "sqlite-dev"}
              </span>
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <AuthDialog supabaseConfigured={Boolean(status?.auth.supabase_configured)} />
            <button
              type="button"
              className="btn"
              onClick={() => setMotionPaused((prev) => !prev)}
            >
              {motionPaused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
              <span>{motionPaused ? "Resume HUD Motion" : "Pause HUD Motion"}</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={cycleTheme}
              aria-label={`Color theme: ${theme}. Click to switch.`}
            >
              {theme === "dark" ? (
                <Moon size={16} aria-hidden="true" />
              ) : theme === "light" ? (
                <Sun size={16} aria-hidden="true" />
              ) : (
                <Monitor size={16} aria-hidden="true" />
              )}
              <span style={{ textTransform: "capitalize" }}>{theme}</span>
            </button>
          </div>
        </header>

        <main id="main-content" className="page-content" tabIndex={-1}>
          {children}
        </main>
      </div>

      <dialog
        ref={statusDialogRef}
        className="omni-dialog"
        aria-labelledby={statusTitleId}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <h1 id={statusTitleId} style={{ marginTop: 0, fontSize: "1.25rem" }}>
          OmniAI Runtime Diagnostics
        </h1>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginBottom: "1.25rem" }}>
          <div className="card-elevated">
            <strong>Ollama Inference:</strong>{" "}
            {status?.ollama.online ? "Connected" : "Offline (Demo fallback active)"}
            <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>
              Endpoint: <code>{status?.ollama.base_url ?? "http://localhost:11434"}</code>
              <br />
              Models: {status?.ollama.models.join(", ") || "llama3.2, nomic-embed-text"}
            </div>
            {status?.ollama.hint && (
              <p style={{ fontSize: "0.85rem", marginBottom: 0 }}>
                Setup: <code>{status.ollama.hint}</code>
              </p>
            )}
          </div>
          <div className="card-elevated">
            <strong>Vector & Relational Store:</strong>{" "}
            {status?.database.backend ?? "Checking..."}
            <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>
              Switch to PostgreSQL + pgvector anytime by starting <code>docker compose up -d db</code>{" "}
              and setting <code>DATABASE_URL</code> in <code>apps/api/.env</code>.
            </div>
          </div>
        </div>
        <form method="dialog" style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="submit" className="btn btn-primary" autoFocus>
            Close
          </button>
        </form>
      </dialog>
    </div>
  );
}
