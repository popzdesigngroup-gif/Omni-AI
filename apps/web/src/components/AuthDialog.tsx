"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { LogIn, LogOut, UserCheck } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { useAnnouncer } from "./LiveAnnouncer";

export function AuthDialog({ supabaseConfigured }: { supabaseConfigured: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const emailId = useId();
  const passwordId = useId();

  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const { announce } = useAnnouncer();

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    client.auth.getSession().then(({ data }) => {
      setUserEmail(data.session?.user?.email ?? null);
    });
    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      setFeedback("Supabase client keys are not configured in this build.");
      return;
    }
    setLoading(true);
    setFeedback(null);
    try {
      if (mode === "signin") {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        announce("Signed in to Supabase.");
        dialogRef.current?.close();
      } else {
        const { error } = await client.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        setFeedback("Check your inbox to confirm your Supabase account, or sign in if confirmation is disabled.");
        announce("Account sign-up submitted.");
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
    setUserEmail(null);
    announce("Signed out of Supabase.");
    dialogRef.current?.close();
  };

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setFeedback(null);
          dialogRef.current?.showModal();
        }}
      >
        {userEmail ? <UserCheck size={16} aria-hidden="true" /> : <LogIn size={16} aria-hidden="true" />}
        <span>{userEmail ? userEmail : supabaseConfigured ? "Supabase Sign In" : "Dev Workspace"}</span>
      </button>

      <dialog
        ref={dialogRef}
        className="omni-dialog"
        aria-labelledby={titleId}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <h1 id={titleId} style={{ marginTop: 0, fontSize: "1.25rem" }}>
          {userEmail ? "Supabase Session" : mode === "signin" ? "Sign In to OmniAI" : "Create OmniAI Account"}
        </h1>

        {userEmail ? (
          <div style={{ display: "grid", gap: "1rem" }}>
            <div className="card-elevated">
              Signed in via Supabase Auth as <strong>{userEmail}</strong>.
              All API calls automatically attach your ES256 JWT.
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
              <button type="button" className="btn" onClick={() => dialogRef.current?.close()}>
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleSignOut()}>
                <LogOut size={16} aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.9rem" }}>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                type="button"
                className={`btn ${mode === "signin" ? "btn-primary" : ""}`}
                onClick={() => setMode("signin")}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`btn ${mode === "signup" ? "btn-primary" : ""}`}
                onClick={() => setMode("signup")}
              >
                Sign Up
              </button>
            </div>

            <div className="field">
              <label htmlFor={emailId}>Email</label>
              <input
                id={emailId}
                name="email"
                type="email"
                autoComplete="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="field">
              <label htmlFor={passwordId}>Password</label>
              <input
                id={passwordId}
                name="password"
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                minLength={6}
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {feedback && (
              <p role="alert" style={{ margin: 0, fontSize: "0.9rem", color: "var(--accent-amber)" }}>
                {feedback}
              </p>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
              <button type="button" className="btn" onClick={() => dialogRef.current?.close()}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? "Authenticating..." : mode === "signin" ? "Sign In" : "Create Account"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
