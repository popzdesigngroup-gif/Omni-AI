"use client";

import React, { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquarePlus, Send } from "lucide-react";
import { api } from "@/lib/api";
import type { ChatMessageRecord, ConversationSummary } from "@/lib/types";
import { filterOmniFeatures } from "@/lib/features";
import { useAnnouncer } from "@/components/LiveAnnouncer";
import { SlashCommandMenu } from "@/components/SlashCommandMenu";

export default function ChatPage() {
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [input, setInput] = useState("");
  const [slashIndex, setSlashIndex] = useState(0);
  const [mode, setMode] = useState<"chat" | "rag" | "orchestrate">("chat");
  const [model, setModel] = useState("llama3.2");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modeSelectId = useId();
  const modelInputId = useId();
  const promptInputId = useId();
  const { announce } = useAnnouncer();

  useEffect(() => {
    api.listConversations().then(setConversations).catch(() => setConversations([]));
  }, []);

  const loadConversation = async (id: string) => {
    setActiveId(id);
    try {
      const msgs = await api.getMessages(id);
      setMessages(msgs);
    } catch {
      setMessages([]);
    }
  };

  const startNewChat = () => {
    setActiveId(undefined);
    setMessages([]);
    setError(null);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    setSending(true);
    setError(null);
    const optimisticUser: ChatMessageRecord = {
      id: `temp-${Date.now()}`,
      conversation_id: activeId ?? "new",
      role: "user",
      content: text,
      metadata: {},
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setInput("");

    try {
      const res = await api.sendChat({
        conversation_id: activeId,
        message: text,
        model: model.trim() || undefined,
        mode,
      });
      setActiveId(res.conversation_id);
      setMessages((prev) => [...prev.slice(0, -1), { ...optimisticUser, conversation_id: res.conversation_id }, res.reply]);
      const updatedConvs = await api.listConversations();
      setConversations(updatedConvs);
      announce("Assistant response received.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <span className="pill pill-live">Stage 1 — Core AI Platform</span>
          <h1 style={{ margin: "0.35rem 0 0", fontSize: "1.65rem" }}>AI Chat Assistant</h1>
        </div>
        <button type="button" className="btn" onClick={startNewChat}>
          <MessageSquarePlus size={16} aria-hidden="true" />
          <span>New Thread</span>
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 260px) minmax(0, 1fr)", gap: "1rem" }}>
        <section className="card" aria-label="Conversation history">
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Threads</h2>
          {conversations.length === 0 ? (
            <p style={{ fontSize: "0.88rem", color: "var(--text-muted)" }}>
              No conversations yet. Send a message to begin.
            </p>
          ) : (
            <ul className="nav-list">
              {conversations.map((conv) => (
                <li key={conv.id}>
                  <button
                    type="button"
                    className="btn"
                    style={{
                      width: "100%",
                      justifyContent: "flex-start",
                      textAlign: "start",
                      background: conv.id === activeId ? "var(--bg-elevated)" : "transparent",
                    }}
                    onClick={() => void loadConversation(conv.id)}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {conv.title}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" style={{ display: "flex", flexDirection: "column", gap: "1rem", minHeight: "540px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.75rem" }}>
            <div className="field">
              <label htmlFor={modeSelectId}>Execution Mode</label>
              <select
                id={modeSelectId}
                className="select"
                value={mode}
                onChange={(e) => setMode(e.target.value as "chat" | "rag" | "orchestrate")}
              >
                <option value="chat">Standard LLM Chat (Ollama)</option>
                <option value="rag">Document RAG Grounded</option>
                <option value="orchestrate">Multi-Agent Orchestrator</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={modelInputId}>Ollama Model</label>
              <input
                id={modelInputId}
                type="text"
                className="input"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                spellCheck={false}
              />
            </div>
          </div>

          <div
            className="scroller"
            style={{
              flex: 1,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "0.8rem",
              maxHeight: "420px",
              padding: "0.25rem",
            }}
          >
            {messages.length === 0 ? (
              <div className="card-elevated" style={{ color: "var(--text-muted)" }}>
                Ask any question, switch to <strong>Document RAG</strong> to query uploaded PDFs/notes, or use{" "}
                <strong>Multi-Agent Orchestrator</strong> for multi-step workflows.
              </div>
            ) : (
              messages.map((msg) => (
                <article
                  key={msg.id}
                  className={msg.role === "user" ? "card-elevated" : "card"}
                  style={{
                    borderColor: msg.role === "user" ? "var(--brand)" : "var(--border)",
                  }}
                >
                  <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)", marginBottom: "0.3rem" }}>
                    {msg.role === "user" ? "You" : `OmniAI (${msg.metadata?.model ?? model})`}
                  </div>
                  <pre className="prose-pre" style={{ fontSize: "0.93rem" }}>
                    {msg.content}
                  </pre>
                  {msg.metadata?.citations && msg.metadata.citations.length > 0 && (
                    <div style={{ marginTop: "0.6rem", display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                      {msg.metadata.citations.map((c) => (
                        <span key={`${c.document_id}-${c.chunk_index}`} className="pill">
                          Source [{c.index}]: {c.filename} #{c.chunk_index}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}
          </div>

          {error && (
            <p role="alert" style={{ color: "var(--accent-rose)", margin: 0 }}>
              {error}
            </p>
          )}

          <form onSubmit={handleSend} style={{ position: "relative", display: "flex", gap: "0.6rem", alignItems: "flex-end" }}>
            {input.startsWith("//") && (
              <SlashCommandMenu
                query={input}
                activeIndex={slashIndex}
                placement="above"
                onSelect={(item) => {
                  setInput("");
                  router.push(item.href);
                }}
                onClose={() => setInput("")}
              />
            )}
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor={promptInputId}>Message</label>
              <textarea
                id={promptInputId}
                className="textarea"
                style={{ minHeight: "56px" }}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setSlashIndex(0);
                }}
                onKeyDown={(e) => {
                  if (input.startsWith("//")) {
                    const matches = filterOmniFeatures(input);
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
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      const target = matches[slashIndex] ?? matches[0];
                      if (target) {
                        e.preventDefault();
                        setInput("");
                        router.push(target.href);
                        return;
                      }
                    }
                    if (e.key === "Escape") {
                      setInput("");
                      return;
                    }
                  }
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSend(e);
                  }
                }}
                placeholder='Ask OmniAI anything or type // for all features... (Enter to send)'
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={sending}>
              <Send size={16} aria-hidden="true" />
              <span>{sending ? "Sending..." : "Send"}</span>
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
