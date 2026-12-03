"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  Code2,
  FileText,
  Globe,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Newspaper,
  Pause,
  Play,
  ScanFace,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api } from "@/lib/api";
import { buildOmniGraph, type GraphNode, type NodeCategory } from "@/lib/graphData";
import type {
  ConversationSummary,
  DocumentRecord,
  ModuleSpec,
  PlatformStatus,
  ResearchReportRecord,
} from "@/lib/types";
import { JarvisGraph } from "@/components/JarvisGraph";
import { JarvisHudPanel } from "@/components/JarvisHudPanel";
import { FaceVisionPanel } from "@/components/FaceVisionModal";
import { ScreenMonitorPanel } from "@/components/ScreenMonitorPanel";
import { useAnnouncer } from "@/components/LiveAnnouncer";
import { useJarvisVoice } from "@/hooks/useJarvisVoice";

const INITIAL_CATEGORIES: Record<NodeCategory, boolean> = {
  Router: true,
  Concepts: true,
  Suites: true,
  Skills: true,
  Tools: true,
  Notes: true,
  Files: true,
};

export default function CommandCenterPage() {
  const router = useRouter();
  const { announce } = useAnnouncer();
  const inputId = useId();
  const faceDialogRef = useRef<HTMLDialogElement>(null);
  const faceTitleId = useId();
  const screenDialogRef = useRef<HTMLDialogElement>(null);
  const screenTitleId = useId();

  const [status, setStatus] = useState<PlatformStatus | null>(null);
  const [modules, setModules] = useState<ModuleSpec[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [reports, setReports] = useState<ResearchReportRecord[]>([]);

  const [enabledCategories, setEnabledCategories] =
    useState<Record<NodeCategory, boolean>>(INITIAL_CATEGORIES);
  const [eyes, setEyes] = useState(true);
  const [holo, setHolo] = useState(true);
  const [focus, setFocus] = useState(false);
  const [reflex, setReflex] = useState(true);
  const [motionPaused, setMotionPaused] = useState(false);

  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [recognizedOperator, setRecognizedOperator] = useState<string | null>(null);
  const [command, setCommand] = useState("");
  const [running, setRunning] = useState(false);
  const [speechText, setSpeechText] = useState(
    "All systems nominal, sir. Neural graph online across 13 specialist subsystems, Ollama local inference, live news briefing, coding assistant, voice agent, and optical face ID."
  );
  const [viaSource, setViaSource] = useState("via langgraph · omniai_core");

  const voice = useJarvisVoice((transcript) => {
    setCommand(transcript);
  });

  useEffect(() => {
    Promise.allSettled([
      api.getStatus(),
      api.listModules(),
      api.listDocuments(),
      api.listConversations(),
      api.listResearch(),
    ]).then(([st, mods, docs, convs, reps]) => {
      if (st.status === "fulfilled") setStatus(st.value);
      if (mods.status === "fulfilled") setModules(mods.value);
      if (docs.status === "fulfilled") setDocuments(docs.value);
      if (convs.status === "fulfilled") setConversations(convs.value);
      if (reps.status === "fulfilled") setReports(reps.value);
    });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (motionPaused) {
      root.setAttribute("data-hud-motion", "paused");
    } else {
      root.removeAttribute("data-hud-motion");
    }
  }, [motionPaused]);

  // Progressive fallback for <dialog closedby="any">
  useEffect(() => {
    const dialogs = [faceDialogRef.current, screenDialogRef.current].filter(
      (d): d is HTMLDialogElement => Boolean(d)
    );
    if (dialogs.length === 0 || "closedBy" in HTMLDialogElement.prototype) return;
    const cleanups = dialogs.map((dialog) => {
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
    });
    return () => cleanups.forEach((fn) => fn());
  }, []);

  const { nodes, edges } = useMemo(
    () => buildOmniGraph({ modules, documents, conversations, reports }),
    [modules, documents, conversations, reports]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<NodeCategory, number> = {
      Router: 0,
      Concepts: 0,
      Suites: 0,
      Skills: 0,
      Tools: 0,
      Notes: 0,
      Files: 0,
    };
    for (const n of nodes) counts[n.category] += 1;
    return counts;
  }, [nodes]);

  const toggleCategory = (cat: NodeCategory) => {
    setEnabledCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleSelectNode = (node: GraphNode | null) => {
    setSelectedNode(node);
    if (node) {
      setSpeechText(
        `${node.label} (${node.category})${node.subtitle ? ` — ${node.subtitle}` : ""}. Double-click the node or use the dock to open its workspace.`
      );
      setViaSource(`via neural_graph · ${node.id}`);
    }
  };

  const handleOpenNode = (node: GraphNode) => {
    if (node.href && node.href !== "/") {
      router.push(node.href);
    }
  };

  const dispatchCommand = async (rawGoal: string) => {
    const goal = rawGoal.trim();
    if (!goal || running) return;
    const lower = goal.toLowerCase();
    setRunning(true);
    setSpeechText(`Processing directive: "${goal}"...`);
    setViaSource("via j.a.r.v.i.s · routing");

    try {
      // 0. Native macOS App Launch intent ("open vscode", "open safari", "open notes")
      if (/^open\s+/i.test(lower)) {
        const targetApp = goal.replace(/^open\s+/i, "").trim();
        const launched = await api.launchMacApp({ app_name: targetApp });
        const msg = launched.executed
          ? `Launched ${launched.target} on your Mac, ${recognizedOperator ?? "sir"}.`
          : `Could not launch ${launched.target}: ${launched.stderr || "check macOS Automation permissions"}`;
        setSpeechText(msg);
        setViaSource(`via mac_bridge · ${launched.target}`);
        voice.speak(msg);
      }
      // 1. Live News / Morning Briefing intent
      else if (/\b(news|headline|briefing|morning brief)\b/.test(lower)) {
        const topicMatch = lower.replace(/^(fetch|get|show|give me|today'?s|latest)\s+/i, "").replace(/\b(news|headlines|briefing)\b/gi, "").trim();
        const brief = await api.getBriefing(topicMatch || "artificial intelligence and technology");
        const headlinesList = brief.news.slice(0, 4).map((n, i) => `${i + 1}. ${n.title} (${n.source})`).join("\n");
        const output = `${brief.briefing}\n\nHeadlines:\n${headlinesList}`;
        setSpeechText(output);
        setViaSource(`via daily_news · ${brief.model_used}`);
        voice.speak(brief.briefing);
      }
      // 2. Social Media Draft with Human Approval Guardrail
      else if (/\b(draft|post|tweet|linkedin|instagram|youtube)\b.*\b(post|linkedin|x|twitter|instagram|youtube|thread)\b/i.test(lower)) {
        const platform = lower.includes("linkedin")
          ? "linkedin"
          : lower.includes("instagram")
            ? "instagram"
            : lower.includes("youtube")
              ? "youtube"
              : "x";
        const draft = await api.createSocialDraft({ topic: goal, platform });
        const msg = `Drafted ${draft.platform.toUpperCase()} post (status: ${draft.status}):\n\n${draft.content}\n\nOpen Social Media Manager to approve before publishing.`;
        setSpeechText(msg);
        setViaSource("via social_guardrail · pending_approval");
        voice.speak(`Created ${draft.platform} draft awaiting your approval.`);
      }
      // 3. Daily Task / Apple Reminder intent
      else if (/^(remind me|add task|todo:|task:)/i.test(lower)) {
        const cleanTitle = goal.replace(/^(remind me to|remind me|add task|todo:|task:)\s*/i, "").trim();
        const created = await api.createMacReminder({ title: cleanTitle || goal, priority: "medium" });
        const msg = `${created.message} Task: "${created.task.title}".`;
        setSpeechText(msg);
        setViaSource(created.apple_reminders_synced ? "via apple_reminders · synced" : "via daily_tasks · saved");
        voice.speak(`Logged reminder: ${created.task.title}`);
      }
      // 3. Coding Assistant intent
      else if (/\b(write|generate|debug|fix|refactor)\b.*\b(code|python|typescript|javascript|sql|function|api|script)\b/.test(lower)) {
        const lang = lower.includes("typescript")
          ? "typescript"
          : lower.includes("sql")
            ? "sql"
            : lower.includes("javascript")
              ? "javascript"
              : "python";
        const codeRes = await api.assistCoding({ prompt: goal, language: lang, task_type: "generate" });
        setSpeechText(codeRes.response);
        setViaSource(`via coding_assistant · ${lang} (${codeRes.syntax_check})`);
        voice.speak(`Generated ${lang} solution.`);
      }
      // 4. Full Multi-Agent LangGraph Orchestrator
      else {
        const res = await api.orchestrate({
          goal,
          include_web_research: true,
        });
        setSpeechText(res.final_output);
        setViaSource(`via ${res.selected_agents.join(" → ")} (${res.duration_ms} ms)`);
        voice.speak(res.final_output);
      }
      setCommand("");
      announce("J.A.R.V.I.S. directive completed.");
    } catch (err) {
      setSpeechText(err instanceof Error ? err.message : "Orchestrator error.");
      setViaSource("via system · error");
    } finally {
      setRunning(false);
    }
  };

  const handleAskJarvis = async (e: React.FormEvent) => {
    e.preventDefault();
    await dispatchCommand(command);
  };

  const modelName = status?.ollama.default_chat_model ?? "qwen3.8-27b";
  const providerLabel = status?.ollama.active_provider ?? "freellmapi";
  const ollamaOnline = Boolean(status?.ollama.online);

  return (
    <main id="main-content" className="jarvis-viewport" tabIndex={-1}>
      {/* Top-Left Compact Navigation Capsule */}
      <nav className="jarvis-top-left-bar" aria-label="Primary Workspace Links">
        <span className="jarvis-glass-chip" style={{ color: "#38bdf8", cursor: "default" }}>
          <Sparkles size={14} aria-hidden="true" />
          <span>OMNIAI // J.A.R.V.I.S.</span>
        </span>
        {recognizedOperator && (
          <span className="jarvis-glass-chip" style={{ color: "#34d399", borderColor: "rgb(52 211 153 / 0.5)" }}>
            <ScanFace size={13} aria-hidden="true" />
            <span>ID: {recognizedOperator}</span>
          </span>
        )}
        <Link href="/daily" className="jarvis-glass-chip">
          <Newspaper size={13} aria-hidden="true" />
          <span>Daily & News</span>
        </Link>
        <Link href="/chat" className="jarvis-glass-chip">
          <MessageSquare size={13} aria-hidden="true" />
          <span>Chat</span>
        </Link>
        <Link href="/documents" className="jarvis-glass-chip">
          <FileText size={13} aria-hidden="true" />
          <span>Docs RAG</span>
        </Link>
        <Link href="/research" className="jarvis-glass-chip">
          <Globe size={13} aria-hidden="true" />
          <span>Research</span>
        </Link>
        <Link href="/modules/coding-agent" className="jarvis-glass-chip">
          <Code2 size={13} aria-hidden="true" />
          <span>Coding</span>
        </Link>
        <Link href="/admin" className="jarvis-glass-chip">
          <ShieldCheck size={13} aria-hidden="true" />
          <span>Admin</span>
        </Link>
        <button
          type="button"
          className="jarvis-glass-chip"
          onClick={() => setMotionPaused((v) => !v)}
        >
          {motionPaused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
          <span>{motionPaused ? "Resume Motion" : "Pause Motion"}</span>
        </button>
      </nav>

      {/* Full-Screen Neural Knowledge Graph */}
      <JarvisGraph
        nodes={nodes}
        edges={edges}
        enabledCategories={enabledCategories}
        showLabels={eyes}
        holoEnabled={holo}
        focusMode={focus}
        reflexEnabled={reflex}
        motionPaused={motionPaused}
        activePulse={running}
        selectedNodeId={selectedNode?.id ?? null}
        onSelectNode={handleSelectNode}
        onOpenNode={handleOpenNode}
      />

      {/* Right-Hand J.A.R.V.I.S. HUD Column */}
      <JarvisHudPanel
        counts={categoryCounts}
        enabledCategories={enabledCategories}
        onToggleCategory={toggleCategory}
        ollamaOnline={ollamaOnline}
        providerLabel={providerLabel}
        modelName={modelName}
        activeToolText={viaSource}
        activePulse={running || voice.listening || voice.speaking}
        eyes={eyes}
        holo={holo}
        focus={focus}
        reflex={reflex}
        onToggleEyes={() => setEyes((v) => !v)}
        onToggleHolo={() => setHolo((v) => !v)}
        onToggleFocus={() => setFocus((v) => !v)}
        onToggleReflex={() => setReflex((v) => !v)}
        onCoreClick={() => {
          setReflex(true);
          const diag = `J.A.R.V.I.S. core diagnostics: ${nodes.length} neural nodes, ${edges.length} synaptic links, ${ollamaOnline ? `Ollama (${modelName}) online` : "demo fallback active"}.`;
          setSpeechText(diag);
          setViaSource("via core_diagnostics · ready");
          voice.speak(diag);
        }}
      />

      {/* Bottom-Center Speech Bubble & Command Dock */}
      <section className="jarvis-bottom-dock-wrap" aria-label="J.A.R.V.I.S. Command Dock">
        <div className="jarvis-speech-card scroller" aria-live="polite">
          <pre className="prose-pre">{speechText}</pre>
          <div style={{ marginTop: "0.35rem", fontSize: "0.75rem", color: "#38bdf8", fontFamily: "ui-monospace, monospace" }}>
            — {viaSource}
            {selectedNode?.href && selectedNode.href !== "/" && (
              <>
                {" · "}
                <Link href={selectedNode.href} style={{ textDecoration: "underline", color: "#34d399" }}>
                  Open {selectedNode.label} →
                </Link>
              </>
            )}
          </div>
        </div>

        <form className="jarvis-command-dock" onSubmit={handleAskJarvis}>
          <label htmlFor={inputId} className="visually-hidden">
            Ask J.A.R.V.I.S.
          </label>
          <input
            id={inputId}
            type="text"
            className="jarvis-command-input"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleAskJarvis(e);
              }
            }}
            placeholder='Ask J.A.R.V.I.S. — "fetch AI news", "write Python code...", or "remind me to..."'
          />

          <div className="jarvis-dock-actions">
            <button
              type="button"
              className={`jarvis-dock-orb ${voice.listening ? "is-primary" : ""}`}
              onClick={voice.toggleListening}
              aria-label={voice.listening ? "Stop voice listening" : "Speak to J.A.R.V.I.S."}
              title={voice.listening ? "Stop Listening" : "Voice Input (Mic)"}
            >
              {voice.listening ? <MicOff size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="jarvis-dock-orb"
              onClick={() => {
                if (voice.speaking) voice.stopSpeaking();
                voice.setVoiceReplyEnabled(!voice.voiceReplyEnabled);
              }}
              aria-label={voice.voiceReplyEnabled ? "Mute J.A.R.V.I.S. voice" : "Enable J.A.R.V.I.S. voice"}
              title={voice.voiceReplyEnabled ? "Voice Reply On" : "Voice Reply Muted"}
            >
              {voice.voiceReplyEnabled ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="jarvis-dock-orb"
              onClick={() => faceDialogRef.current?.showModal()}
              aria-label="Open Optical Face Recognition"
              title="Face Recognition (Optical ID)"
            >
              <ScanFace size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="jarvis-dock-orb"
              onClick={() => screenDialogRef.current?.showModal()}
              aria-label="Open Screen Monitor"
              title="Screen Monitor (Live Capture)"
            >
              <Monitor size={15} aria-hidden="true" />
            </button>
            <Link href="/daily" className="jarvis-dock-orb" aria-label="Daily Hub and News" title="Daily Hub & News">
              <Newspaper size={15} aria-hidden="true" />
            </Link>
            <Link href="/modules/coding-agent" className="jarvis-dock-orb" aria-label="Coding Assistant" title="Coding Assistant">
              <Code2 size={15} aria-hidden="true" />
            </Link>
            <Link href="/modules/orchestrator" className="jarvis-dock-orb" aria-label="Multi-Agent Orchestrator" title="Multi-Agent Orchestrator">
              <Bot size={15} aria-hidden="true" />
            </Link>
            <button
              type="submit"
              className="jarvis-dock-orb is-primary"
              disabled={running}
              aria-label="Send directive to J.A.R.V.I.S."
              title="Send Directive"
            >
              <Send size={15} aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>

      {/* Native Optical Face Recognition Modal */}
      <dialog
        ref={faceDialogRef}
        className="omni-dialog"
        aria-labelledby={faceTitleId}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <h1 id={faceTitleId} style={{ marginTop: 0, fontSize: "1.2rem" }}>
          J.A.R.V.I.S. Optical Face Recognition
        </h1>
        <FaceVisionPanel
          compact
          onRecognized={(name) => {
            setRecognizedOperator(name);
            if (name) {
              setSpeechText(`Optical identity confirmed: welcome back, ${name}.`);
              setViaSource("via vision · face_recognition");
            }
          }}
        />
        <form method="dialog" style={{ display: "flex", justifyContent: "flex-end", marginTop: "1rem" }}>
          <button type="submit" className="btn" autoFocus>
            Close Scanner
          </button>
        </form>
      </dialog>

      {/* Native Screen Monitor Modal */}
      <dialog
        ref={screenDialogRef}
        className="omni-dialog"
        aria-labelledby={screenTitleId}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <h1 id={screenTitleId} style={{ marginTop: 0, fontSize: "1.2rem" }}>
          J.A.R.V.I.S. Live Screen Monitor
        </h1>
        <ScreenMonitorPanel
          compact
          onAnalysis={(text, usedModel) => {
            setSpeechText(text);
            setViaSource(`via screen_monitor · ${usedModel}`);
            voice.speak(text);
          }}
        />
        <form method="dialog" style={{ display: "flex", justifyContent: "flex-end", marginTop: "1rem" }}>
          <button type="submit" className="btn" autoFocus>
            Close Monitor
          </button>
        </form>
      </dialog>
    </main>
  );
}
