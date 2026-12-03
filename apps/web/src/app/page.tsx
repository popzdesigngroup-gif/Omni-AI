"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mic, MicOff, Monitor, ScanFace, Send } from "lucide-react";
import { api } from "@/lib/api";
import { filterOmniFeatures } from "@/lib/features";
import type { PlatformStatus } from "@/lib/types";
import { PopzJarvisCore } from "@/components/PopzJarvisCore";
import { FaceVisionPanel } from "@/components/FaceVisionModal";
import { ScreenMonitorPanel } from "@/components/ScreenMonitorPanel";
import { SlashCommandMenu } from "@/components/SlashCommandMenu";
import { useAnnouncer } from "@/components/LiveAnnouncer";
import { useJarvisVoice } from "@/hooks/useJarvisVoice";

export default function CommandCenterPage() {
  const router = useRouter();
  const { announce } = useAnnouncer();
  const inputId = useId();
  const faceDialogRef = useRef<HTMLDialogElement>(null);
  const faceTitleId = useId();
  const screenDialogRef = useRef<HTMLDialogElement>(null);
  const screenTitleId = useId();

  const [status, setStatus] = useState<PlatformStatus | null>(null);
  const [holo, setHolo] = useState(true);
  const [reflex, setReflex] = useState(true);
  const [recognizedOperator, setRecognizedOperator] = useState<string | null>(null);
  const [nexusSessionId, setNexusSessionId] = useState<string>("popz-jarvis-session");

  const [command, setCommand] = useState("");
  const [slashIndex, setSlashIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [speechText, setSpeechText] = useState(
    "POPZ J.A.R.V.I.S. online. Type // in the bar below to jump to any feature, or ask me to fetch news, write code, open Mac apps, or run multi-agent workflows."
  );
  const [viaSource, setViaSource] = useState("via popz_core · ready");

  const voice = useJarvisVoice((transcript) => {
    setCommand(transcript);
  });

  useEffect(() => {
    api.getStatus().then(setStatus).catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (!reflex) {
      root.setAttribute("data-hud-motion", "paused");
    } else {
      root.removeAttribute("data-hud-motion");
    }
  }, [reflex]);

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

  const dispatchCommand = async (rawGoal: string) => {
    const goal = rawGoal.trim();
    if (!goal || running) return;
    const lower = goal.toLowerCase();
    setRunning(true);
    setSpeechText(`Processing directive: "${goal}"...`);
    setViaSource("via popz_jarvis · routing");

    try {
      if (/^open\s+/i.test(lower)) {
        const targetApp = goal.replace(/^open\s+/i, "").trim();
        const launched = await api.launchMacApp({ app_name: targetApp });
        const msg = launched.executed
          ? `Launched ${launched.target} on your Mac, ${recognizedOperator ?? "sir"}.`
          : `Could not launch ${launched.target}: ${launched.stderr || "check macOS Automation permissions"}`;
        setSpeechText(msg);
        setViaSource(`via mac_bridge · ${launched.target}`);
        voice.speak(msg);
      } else if (/\b(news|headline|briefing|morning brief)\b/.test(lower)) {
        const topicMatch = lower
          .replace(/^(fetch|get|show|give me|today'?s|latest)\s+/i, "")
          .replace(/\b(news|headlines|briefing)\b/gi, "")
          .trim();
        const brief = await api.getBriefing(topicMatch || "artificial intelligence and technology");
        const headlinesList = brief.news.slice(0, 4).map((n, i) => `${i + 1}. ${n.title} (${n.source})`).join("\n");
        const output = `${brief.briefing}\n\nHeadlines:\n${headlinesList}`;
        setSpeechText(output);
        setViaSource(`via daily_news · ${brief.model_used}`);
        voice.speak(brief.briefing);
      } else if (/\b(draft|post|tweet|linkedin|instagram|youtube)\b.*\b(post|linkedin|x|twitter|instagram|youtube|thread)\b/i.test(lower)) {
        const platform = lower.includes("linkedin")
          ? "linkedin"
          : lower.includes("instagram")
            ? "instagram"
            : lower.includes("youtube")
              ? "youtube"
              : "x";
        const draft = await api.createSocialDraft({ topic: goal, platform });
        const msg = `Drafted ${draft.platform.toUpperCase()} post (status: ${draft.status}):\n\n${draft.content}`;
        setSpeechText(msg);
        setViaSource("via social_guardrail · pending_approval");
        voice.speak(`Created ${draft.platform} draft awaiting your approval.`);
      } else if (/^(remind me|add task|todo:|task:)/i.test(lower)) {
        const cleanTitle = goal.replace(/^(remind me to|remind me|add task|todo:|task:)\s*/i, "").trim();
        const created = await api.createMacReminder({ title: cleanTitle || goal, priority: "medium" });
        const msg = `${created.message} Task: "${created.task.title}".`;
        setSpeechText(msg);
        setViaSource(created.apple_reminders_synced ? "via apple_reminders · synced" : "via daily_tasks · saved");
        voice.speak(`Logged reminder: ${created.task.title}`);
      } else if (/\b(write|generate|debug|fix|refactor)\b.*\b(code|python|typescript|javascript|sql|function|api|script)\b/.test(lower)) {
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
      } else if (/\b(research|analyze|report|compare|presentation|workflow)\b/i.test(lower)) {
        const res = await api.orchestrate({
          goal,
          include_web_research: true,
        });
        setSpeechText(res.final_output);
        setViaSource(`via ${res.selected_agents.join(" → ")} (${res.duration_ms} ms)`);
        voice.speak(res.final_output);
      } else {
        const res = await api.nexusChat({ message: goal, session_id: nexusSessionId });
        setNexusSessionId(res.session_id);
        setSpeechText(res.response);
        const toolsTag = res.tools_executed.length ? ` • tools: ${res.tools_executed.join(", ")}` : "";
        setViaSource(`via nexus_brain · ${res.model_used}${toolsTag}`);
        voice.speak(res.response);
      }
      setCommand("");
      announce("POPZ J.A.R.V.I.S. directive completed.");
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
    <main id="main-content" className="jarvis-viewport popz-viewport" tabIndex={-1}>
      {/* Compact Right HUD Switches Only (HOLO / REFLEX) */}
      <div className="popz-corner-switches" role="group" aria-label="POPZ HUD switches">
        {recognizedOperator && (
          <span className="jarvis-glass-chip" style={{ color: "#34d399", borderColor: "rgb(52 211 153 / 0.5)" }}>
            <ScanFace size={13} aria-hidden="true" />
            <span>{recognizedOperator}</span>
          </span>
        )}
        <button type="button" className={`jarvis-switch-row ${holo ? "is-on" : ""}`} onClick={() => setHolo((v) => !v)} aria-pressed={holo}>
          <span>HOLO</span>
          <span>{holo ? "on" : "off"}</span>
        </button>
        <button type="button" className={`jarvis-switch-row ${reflex ? "is-on" : ""}`} onClick={() => setReflex((v) => !v)} aria-pressed={reflex}>
          <span>ANIMATION</span>
          <span>{reflex ? "on" : "paused"}</span>
        </button>
      </div>

      {/* Centered POPZ J.A.R.V.I.S. Circle Animation */}
      <PopzJarvisCore
        active={running}
        listening={voice.listening}
        speaking={voice.speaking}
        holoEnabled={holo}
        reflexEnabled={reflex}
        ollamaOnline={ollamaOnline}
        providerLabel={providerLabel}
        modelName={modelName}
        statusLine={viaSource}
        onPulse={() => {
          const diag = `POPZ J.A.R.V.I.S. Core ready (${providerLabel}: ${modelName}). Type // in the command bar below to access all 16 AI tools.`;
          setSpeechText(diag);
          setViaSource("via popz_diagnostics · nominal");
          voice.speak(diag);
        }}
      />

      {/* Bottom-Center Speech Bubble & // Command Dock */}
      <section className="jarvis-bottom-dock-wrap popz-dock-center" aria-label="POPZ J.A.R.V.I.S. Command Dock">
        <div className="jarvis-speech-card scroller" aria-live="polite">
          <pre className="prose-pre">{speechText}</pre>
          <div style={{ marginTop: "0.35rem", fontSize: "0.75rem", color: "#38bdf8", fontFamily: "ui-monospace, monospace" }}>
            — {viaSource}
            {viaSource.includes("pending_approval") && (
              <>
                {" · "}
                <Link href="/modules/social-media" style={{ textDecoration: "underline", color: "#34d399" }}>
                  Review in Social Approval Queue →
                </Link>
              </>
            )}
          </div>
        </div>

        <form className="jarvis-command-dock" style={{ position: "relative" }} onSubmit={handleAskJarvis}>
          {command.startsWith("//") && (
            <SlashCommandMenu
              query={command}
              activeIndex={slashIndex}
              placement="above"
              onSelect={(item) => {
                setCommand("");
                router.push(item.href);
              }}
              onClose={() => setCommand("")}
            />
          )}

          <label htmlFor={inputId} className="visually-hidden">
            Ask POPZ J.A.R.V.I.S. or type // for features
          </label>
          <input
            id={inputId}
            type="text"
            className="jarvis-command-input"
            value={command}
            onChange={(e) => {
              setCommand(e.target.value);
              setSlashIndex(0);
            }}
            onKeyDown={(e) => {
              if (command.startsWith("//")) {
                const matches = filterOmniFeatures(command);
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSlashIndex((prev) => (matches.length ? (prev + 1) % matches.length : 0));
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSlashIndex((prev) => (matches.length ? (prev - 1 + matches.length) % matches.length : 0));
                  return;
                }
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  const target = matches[slashIndex] ?? matches[0];
                  if (target) {
                    e.preventDefault();
                    setCommand("");
                    router.push(target.href);
                    return;
                  }
                }
                if (e.key === "Escape") {
                  setCommand("");
                  return;
                }
              }
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleAskJarvis(e);
              }
            }}
            placeholder='Ask POPZ J.A.R.V.I.S. or type // for all features...'
            autoComplete="off"
          />

          <div className="jarvis-dock-actions">
            <button
              type="button"
              className="jarvis-dock-orb"
              onClick={() => {
                setCommand((prev) => (prev.startsWith("//") ? "" : "//"));
                setSlashIndex(0);
              }}
              aria-label="Show // features menu"
              title="Type // for all features"
              style={{ fontFamily: "ui-monospace, monospace", fontSize: "0.75rem", fontWeight: 700 }}
            >
              //
            </button>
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
            <button
              type="submit"
              className="jarvis-dock-orb is-primary"
              disabled={running}
              aria-label="Send directive to POPZ J.A.R.V.I.S."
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
          POPZ Optical Face Recognition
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
          POPZ Live Screen Monitor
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
