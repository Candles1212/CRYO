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
    const r = await fetch("/api/profile", { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Could not load profile.");
    window.location.replace("/chat");
  }, []);

  useEffect(() => {
    createClient().auth.getUser()
      .then(async ({ data }) => { if (data.user) await enter(); })
      .catch(e => setError(e.message))
      .finally(() => setBusy(false));
  }, [enter]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const auth = createClient().auth;
      const callback = `${window.location.origin}/auth/callback?next=`;
      if (mode === "signup") {
        const clean = username.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(clean)) throw new Error("Username: 3–20 letters, numbers or underscore.");
        const { data, error } = await auth.signUp({ email, password, options: { data: { username: clean }, emailRedirectTo: callback + "/" } });
        if (error) throw error;
        if (!data.session) { setNotice("Verify your email, then sign in."); setMode("login"); return; }
        const r = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: clean }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Could not create profile.");
        await enter();
      } else if (mode === "reset") {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: callback + "/reset-password" });
        if (error) throw error;
        setNotice("If this account exists, a reset link has been sent.");
      } else {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
        await enter();
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  }

  const swap = (next: Mode) => { setMode(next); setError(""); setNotice(""); };
  const title = mode === "signup" ? "Create your account" : mode === "reset" ? "Reset password" : "Welcome back";

  return (
    <main className="auth-wrap">
      <section className="brand-side"><div><img className="brand-logo" src="/favicon.svg" alt="CRYO logo" /><div className="brand-word">CRYO</div><div className="brand-tag">Connect. Communicate.</div></div></section>
      <section className="auth-side"><div className="auth-card">
        <h1>{title}</h1>
        <form onSubmit={submit}>
          {mode === "signup" && <div className="field"><label>Username</label><input value={username} onChange={e => setUsername(e.target.value)} placeholder="e.g. ahmad_01" minLength={3} maxLength={20} required /></div>}
          <div className="field"><label>Email address</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
          {mode !== "reset" && <div className="field"><label>Password</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} required /></div>}
          <button className="primary" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : mode === "reset" ? "Send reset link" : "Sign in"}</button>
        </form>
        {notice && <p className="message">{notice}</p>}
        {error && <p className="message error">{error}</p>}
        {mode === "login" && <button className="switch" onClick={() => swap("reset")}>Forgot password?</button>}
        <button className="switch" onClick={() => swap(mode === "login" ? "signup" : "login")}>{mode === "login" ? "New to CRYO? Create account" : "Back to sign in"}</button>
      </div></section>
    </main>
  );
}
