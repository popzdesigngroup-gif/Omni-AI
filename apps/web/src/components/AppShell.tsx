"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Cpu,
  Moon,
  Sparkles,
  Sun,
  Monitor,
  Pause,
  Play,
  Search,
} from "lucide-react";
import { api } from "@/lib/api";
import type { PlatformStatus } from "@/lib/types";
import { filterOmniFeatures } from "@/lib/features";
import { AuthDialog } from "./AuthDialog";
import { SlashCommandMenu } from "./SlashCommandMenu";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [status, setStatus] = useState<PlatformStatus | null>(null);
  const [theme, setTheme] = useState<"system" | "light" | "dark">("dark");
  const [motionPaused, setMotionPaused] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const statusDialogRef = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const statusTitleId = useId();
  const searchInputId = useId();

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

  const showSlashMenu = searchOpen && searchQuery.startsWith("//");
  const matches = filterOmniFeatures(searchQuery);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSlashMenu) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (matches.length ? (prev + 1) % matches.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (matches.length ? (prev - 1 + matches.length) % matches.length : 0));
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      const target = matches[activeIndex] ?? matches[0];
      if (target) {
        e.preventDefault();
        setSearchOpen(false);
        setSearchQuery("");
        router.push(target.href);
      }
    } else if (e.key === "Escape") {
      setSearchOpen(false);
    }
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <div className="main-column">
        <header className="topbar">
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <Link href="/" className="brand-mark">
              <span className="brand-badge" aria-hidden="true">
                <Sparkles size={17} />
              </span>
              <span>OmniAI</span>
            </Link>

            {/* Topbar // Command Search Bar */}
            <div className="slash-search-wrap">
              <label htmlFor={searchInputId} className="visually-hidden">
                Search or type // for OmniAI features
              </label>
              <Search size={15} aria-hidden="true" style={{ color: "var(--text-muted)", flexShrink: 0 }} />
              <input
                ref={searchInputRef}
                id={searchInputId}
                type="search"
                className="slash-search-input"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                  setActiveIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder='Type // to open any feature...'
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                className="pill"
                style={{ cursor: "pointer" }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setSearchQuery("//");
                  setSearchOpen(true);
                  setActiveIndex(0);
                  searchInputRef.current?.focus();
                }}
                aria-label="Open // feature switcher"
              >
                //
              </button>

              {showSlashMenu && (
                <SlashCommandMenu
                  query={searchQuery}
                  activeIndex={activeIndex}
                  placement="below"
                  onSelect={(item) => {
                    setSearchQuery("");
                    setSearchOpen(false);
                    router.push(item.href);
                  }}
                />
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              onClick={() => statusDialogRef.current?.showModal()}
              aria-label="Inspect runtime and LLM status"
            >
              <Cpu size={16} aria-hidden="true" />
              <span>
                {status?.ollama.online
                  ? `${(status.ollama.active_provider ?? "llm").toUpperCase()} (${status.ollama.default_chat_model})`
                  : "Demo Fallback"}
              </span>
              <span
                className={`pill ${status?.ollama.online ? "pill-live" : "pill-preview"}`}
              >
                {status?.database.pgvector_enabled ? "pgvector" : "sqlite-dev"}
              </span>
            </button>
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
            <strong>Primary LLM Runtime:</strong>{" "}
            {status?.ollama.online
              ? `Connected (${status.ollama.active_provider ?? "online"})`
              : "Offline (Demo fallback active)"}
            <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>
              Endpoint: <code>{status?.ollama.base_url ?? "http://localhost:3001/v1"}</code>
              <br />
              Active Model: <code>{status?.ollama.default_chat_model ?? "qwen3.8-27b"}</code>
            </div>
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
