"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup" | "reset";

export default function Home() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const enter = useCallback(async () => {
    const response = await fetch("/api/profile", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load profile.");
    window.location.replace("/chat");
  }, []);

  useEffect(() => {
    createClient().auth.getUser()
      .then(async ({ data }) => { if (data.user) await enter(); })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not verify your session."))
      .finally(() => setBusy(false));
  }, [enter]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const auth = createClient().auth;
      const callback = `${window.location.origin}/auth/callback?next=`;
      if (mode === "signup") {
        const clean = username.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(clean)) throw new Error("Username: 3–20 letters, numbers or underscore.");
        const { data, error: authError } = await auth.signUp({
          email, password,
          options: { data: { username: clean }, emailRedirectTo: callback + "/" },
        });
        if (authError) throw authError;
        if (!data.session) {
          setNotice("Verify your email, then sign in.");
          setMode("login");
          return;
        }
        const response = await fetch("/api/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: clean }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not create profile.");
        await enter();
      } else if (mode === "reset") {
        const { error: resetError } = await auth.resetPasswordForEmail(email, {
          redirectTo: callback + "/reset-password",
        });
        if (resetError) throw resetError;
        setNotice("If this account exists, a reset link has been sent.");
      } else {
        const { error: signInError } = await auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
        await enter();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const swap = (next: Mode) => { setMode(next); setError(""); setNotice(""); };
  const title = mode === "signup" ? "Create your account" : mode === "reset" ? "Reset password" : "Welcome back";
  const submitLabel = mode === "signup" ? "Create CRYO account" : mode === "reset" ? "Send reset link" : "Sign in to CRYO";

  return (
    <main className="cryo-auth">
      <section className="cryo-auth-brand">
        <header className="cryo-auth-brand-head">
          <div className="cryo-auth-logo"><img src="/favicon.svg" alt="CRYO logo" /><span>CRYO</span></div>
          <span className="cryo-auth-status">● PRIVATE BY DESIGN</span>
        </header>

        <div className="cryo-auth-copy">
          <h1>Connect. Communicate. Stay Private.</h1>
          <p>A focused messaging space built around private conversations, device-level encryption, and simple controls. Your chats stay yours.</p>
          <div className="cryo-auth-features">
            <article className="cryo-auth-feature">
              <span className="cryo-auth-feature-icon">⌑</span>
              <strong>Device keys</strong>
              <small>Encryption identity is created and kept on your device.</small>
            </article>
            <article className="cryo-auth-feature">
              <span className="cryo-auth-feature-icon">◇</span>
              <strong>Safety numbers</strong>
              <small>Compare peer fingerprints to verify the other device.</small>
            </article>
            <article className="cryo-auth-feature">
              <span className="cryo-auth-feature-icon">♧</span>
              <strong>Private alerts</strong>
              <small>Push alerts avoid exposing message contents.</small>
            </article>
          </div>
        </div>

        <footer className="cryo-auth-foot">
          <span>CRYO · PRIVATE MESSAGING</span>
          <span>SUPABASE AUTH + CLIENT-SIDE E2EE</span>
        </footer>
      </section>

      <section className="cryo-auth-panel">
        <div className="cryo-auth-card">
          <h2>{title}</h2>
          <p className="cryo-auth-lead">
            {mode === "signup" ? "Create your account and start a private conversation." : mode === "reset" ? "Enter your account email and we’ll send a secure reset link." : "Sign in to continue to your encrypted conversations."}
          </p>

          {mode !== "reset" && (
            <div className="cryo-auth-tabs" role="tablist" aria-label="Authentication mode">
              <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => swap("login")}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} onClick={() => swap("signup")}>Create account</button>
            </div>
          )}

          <form onSubmit={submit}>
            {mode === "signup" && (
              <div className="cryo-auth-field">
                <label htmlFor="cryo-username">Username</label>
                <input id="cryo-username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="e.g. ahmad_01" minLength={3} maxLength={20} autoComplete="username" required />
              </div>
            )}
            <div className="cryo-auth-field">
              <label htmlFor="cryo-email">Email address</label>
              <input id="cryo-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
            </div>
            {mode !== "reset" && (
              <div className="cryo-auth-field">
                <label htmlFor="cryo-password">Password</label>
                <input id="cryo-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimum 8 characters" minLength={8} autoComplete={mode === "signup" ? "new-password" : "current-password"} required />
              </div>
            )}
            <button className="cryo-auth-submit" disabled={busy}>
              {busy ? "Please wait…" : submitLabel} <span aria-hidden="true">→</span>
            </button>
          </form>

          {notice && <p className="cryo-auth-notice" role="status">{notice}</p>}
          {error && <p className="cryo-auth-notice cryo-auth-error" role="alert">{error}</p>}

          {mode === "login" && <button className="cryo-auth-link" type="button" onClick={() => swap("reset")}>Forgot password?</button>}
          {mode === "reset" && <button className="cryo-auth-link" type="button" onClick={() => swap("login")}>Back to sign in</button>}
          {mode === "signup" && <button className="cryo-auth-link" type="button" onClick={() => swap("login")}>Already have an account? Sign in</button>}

          <div className="cryo-auth-security"><span aria-hidden="true">◈</span> End-to-end encrypted messaging</div>
        </div>
      </section>
    </main>
  );
}
