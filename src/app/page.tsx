"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup" | "reset";

export default function Home() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const enter = useCallback(async () => {
    const response = await fetch("/api/profile", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load profile.");
    window.location.replace("/chat");
  }, []);

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      try {
        const { data, error: sessionError } = await createClient().auth.getUser();
        if (sessionError) throw sessionError;
        if (data.user) await enter();
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not verify your session.");
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    void checkSession();
    return () => { active = false; };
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
  const title = mode === "signup" ? "Create account" : mode === "reset" ? "Reset password" : "Login";
  const submitLabel = mode === "signup" ? "Create account" : mode === "reset" ? "Send reset link" : "Login";

  if (checkingSession) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-5 px-5" style={{ background: "#080d18" }} role="status" aria-live="polite">
        <img src="/favicon.svg" alt="CRYO" className="h-20 w-20 rounded-2xl" />
        <div className="flex items-center gap-3 text-sm font-medium" style={{ color: "#c5d5e8" }}>
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" aria-hidden="true" />
          <span>Checking session...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-5 py-10" style={{ background: "#080d18" }}>
      <section className="w-full max-w-md rounded-2xl border p-7 sm:p-9" style={{ background: "#101a2b", borderColor: "rgba(148,163,184,.16)" }}>
        <div className="mb-8 flex justify-center">
          <img src="/favicon.svg" alt="CRYO" className="h-14 w-14 rounded-xl" />
        </div>
        <h1 className="mb-6 text-center text-2xl font-semibold text-white">{title}</h1>

        {mode !== "reset" && (
          <div className="mb-6 grid grid-cols-2 gap-2 rounded-xl p-1" style={{ background: "#0b1424" }} role="tablist" aria-label="Account options">
            <button type="button" role="tab" aria-selected={mode === "login"} className="rounded-lg px-3 py-2 text-sm" style={{ background: mode === "login" ? "#18375a" : "transparent", color: "white" }} onClick={() => swap("login")}>Login</button>
            <button type="button" role="tab" aria-selected={mode === "signup"} className="rounded-lg px-3 py-2 text-sm" style={{ background: mode === "signup" ? "#18375a" : "transparent", color: "white" }} onClick={() => swap("signup")}>Sign up</button>
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          {mode === "signup" && (
            <div className="space-y-2">
              <label htmlFor="cryo-username" className="text-sm text-slate-300">Username</label>
              <input id="cryo-username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Username" minLength={3} maxLength={20} autoComplete="username" required className="w-full rounded-xl border px-4 py-3 text-white outline-none" style={{ background: "#0b1424", borderColor: "rgba(148,163,184,.2)" }} />
            </div>
          )}
          <div className="space-y-2">
            <label htmlFor="cryo-email" className="text-sm text-slate-300">Email</label>
            <input id="cryo-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Email" autoComplete="email" required className="w-full rounded-xl border px-4 py-3 text-white outline-none" style={{ background: "#0b1424", borderColor: "rgba(148,163,184,.2)" }} />
          </div>
          {mode !== "reset" && (
            <div className="space-y-2">
              <label htmlFor="cryo-password" className="text-sm text-slate-300">Password</label>
              <input id="cryo-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" minLength={8} autoComplete={mode === "signup" ? "new-password" : "current-password"} required className="w-full rounded-xl border px-4 py-3 text-white outline-none" style={{ background: "#0b1424", borderColor: "rgba(148,163,184,.2)" }} />
            </div>
          )}
          <button className="w-full rounded-xl px-4 py-3 font-semibold text-white disabled:opacity-60" style={{ background: "linear-gradient(100deg,#0878f9,#20bce9)" }} disabled={busy}>
            {busy ? "Please wait…" : submitLabel}
          </button>
        </form>

        {notice && <p className="mt-4 rounded-xl p-3 text-sm" style={{ background: "rgba(49,200,237,.08)", color: "#b9efff" }} role="status">{notice}</p>}
        {error && <p className="mt-4 rounded-xl p-3 text-sm" style={{ background: "rgba(248,113,113,.08)", color: "#fecaca" }} role="alert">{error}</p>}

        {mode === "login" && <button className="mt-5 w-full text-sm text-sky-300" type="button" onClick={() => swap("reset")}>Forgot password?</button>}
        {mode === "reset" && <button className="mt-5 w-full text-sm text-sky-300" type="button" onClick={() => swap("login")}>Back to login</button>}
        {mode === "signup" && <button className="mt-5 w-full text-sm text-sky-300" type="button" onClick={() => swap("login")}>Already have an account? Login</button>}
      </section>
    </main>
  );
}
