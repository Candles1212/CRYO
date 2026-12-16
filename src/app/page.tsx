"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Image from "next/image";

type Mode = "login" | "signup" | "reset";
type StartupState = "checking" | "login" | "error" | "blocked";

export default function Home() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [startupState, setStartupState] = useState<StartupState>("checking");
  const [startupError, setStartupError] = useState("");
  const [progress, setProgress] = useState(6);
  const [progressTarget, setProgressTarget] = useState(6);

  const enter = useCallback(async () => {
    const response = await fetch("/api/profile", { cache: "no-store", credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error("Your session has expired. Please log in again.");
    if (response.status === 403) throw new Error(data.error || "This account cannot access CRYO.");
    if (!response.ok) throw new Error(data.error || "Could not verify your CRYO profile.");
    window.location.replace("/chat");
  }, []);

  const verifyStartup = useCallback(async () => {
    setStartupState("checking");
    setStartupError("");
    setProgress(6);
    setProgressTarget(16);

    try {
      const supabase = createClient();
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;

      // No saved session means this is a genuine signed-out visit.
      setProgressTarget(38);
      if (!sessionData.session) {
        setProgressTarget(100);
        setStartupState("login");
        return;
      }

      // Validate the saved session with Supabase before trusting it.
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      setProgressTarget(58);
      if (!userData.user) {
        setProgressTarget(100);
        setStartupState("login");
        return;
      }

      // Read-only verification checks that the MongoDB profile already exists.
      setProgressTarget(78);
      const response = await fetch("/api/profile/verify", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      const data = await response.json().catch(() => ({}));

      if (response.status === 401) {
        setProgressTarget(100);
        setStartupState("login");
        return;
      }
      if (response.status === 404) {
        setProgressTarget(100);
        setStartupState("login");
        return;
      }
      if (response.status === 403) {
        setStartupError(data.error || "This account is not allowed to access CRYO.");
        setStartupState("blocked");
        return;
      }
      if (!response.ok) {
        throw new Error(data.error || "We couldn't verify your CRYO account. Please try again.");
      }

      setProgressTarget(100);
      window.location.replace("/chat");
    } catch (cause) {
      setStartupError(cause instanceof Error ? cause.message : "A connection problem stopped account verification.");
      setStartupState("error");
    }
  }, []);

  useEffect(() => {
    void verifyStartup();
  }, [verifyStartup]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setProgress((current) => {
        if (current >= progressTarget) return current;
        return Math.min(progressTarget, current + Math.max(1, Math.ceil((progressTarget - current) / 9)));
      });
    }, 45);
    return () => window.clearInterval(timer);
  }, [progressTarget]);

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
        const result = await response.json().catch(() => ({}));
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

  if (startupState === "checking") {
    return (
      <main className="min-h-screen flex items-center justify-center overflow-hidden px-6" style={{ background: "radial-gradient(ellipse at 50% 38%, rgba(0,174,220,.16), transparent 43%), radial-gradient(ellipse at 12% 10%, rgba(0,105,255,.13), transparent 38%), #050b16" }}>
        <section className="flex w-full max-w-sm flex-col items-center text-center">
          <div className="relative mb-8 flex h-28 w-28 items-center justify-center">
            <span className="absolute inset-0 rounded-[30px] border border-cyan-300/20 animate-ping" style={{ animationDuration: "2.8s" }} />
            <span className="absolute inset-1 rounded-[27px] border border-sky-400/35" />
            <Image src="/favicon.svg" alt="CRYO" width={80} height={80} priority className="relative h-20 w-20 rounded-2xl shadow-[0_0_48px_rgba(0,190,255,.2)] animate-pulse" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-[.28em] text-white">CRYO</h1>
          <p className="mt-2 text-sm tracking-wide text-slate-400">Connect privately.</p>
          <div className="mt-10 flex items-center gap-3">
            <span className="h-5 w-5 rounded-full border-2 border-sky-300/25 border-t-cyan-300 animate-spin" />
            <span className="text-sm font-medium text-sky-100">Verifying your identity</span>
          </div>
          <p className="mt-3 text-xs text-slate-500">Checking secure session and user data…</p>
          <div className="mt-9 w-full max-w-[260px]">
            <div className="mb-3 flex items-end justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[.2em] text-slate-500">Secure startup</span>
              <span className="text-2xl font-bold tabular-nums text-cyan-200">{progress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full border border-white/5 bg-slate-800/90 shadow-inner">
              <div className="relative h-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-300 to-sky-400 shadow-[0_0_18px_rgba(34,211,238,.55)] transition-[width] duration-150 ease-out" style={{ width: `${progress}%` }}>
                <span className="absolute inset-0 animate-pulse bg-white/25" />
              </div>
            </div>
            <p className="mt-4 text-[11px] tracking-[.18em] text-slate-600">PLEASE WAIT · KEEPING YOUR ACCOUNT SECURE</p>
          </div>
        </section>
      </main>
    );
  }

  if (startupState === "error" || startupState === "blocked") {
    return (
      <main className="min-h-screen flex items-center justify-center px-5 py-10" style={{ background: "radial-gradient(ellipse at 50% 20%, rgba(0,125,220,.12), transparent 45%), #080d18" }}>
        <section className="w-full max-w-md rounded-2xl border p-7 text-center sm:p-9" style={{ background: "#101a2b", borderColor: "rgba(148,163,184,.16)" }}>
          <Image src="/favicon.svg" alt="CRYO" width={64} height={64} priority className="mx-auto mb-6 h-16 w-16 rounded-2xl" />
          <h1 className="text-xl font-semibold text-white">{startupState === "blocked" ? "Account access restricted" : "Connection issue"}</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            {startupState === "blocked" ? startupError : "Your saved session has not been cleared. CRYO couldn't finish checking your account, usually because the connection or database is temporarily unavailable."}
          </p>
          {startupState === "error" && (
            <button type="button" onClick={() => void verifyStartup()} className="mt-7 w-full rounded-xl px-4 py-3 font-semibold text-white" style={{ background: "linear-gradient(100deg,#0878f9,#20bce9)" }}>
              Try again
            </button>
          )}
          {startupState === "blocked" && (
            <button type="button" onClick={async () => { await createClient().auth.signOut(); setStartupState("login"); setStartupError(""); }} className="mt-7 w-full rounded-xl border px-4 py-3 text-sm text-slate-200" style={{ borderColor: "rgba(148,163,184,.24)" }}>
              Sign out
            </button>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-5 py-10" style={{ background: "#080d18" }}>
      <section className="w-full max-w-md rounded-2xl border p-7 sm:p-9" style={{ background: "#101a2b", borderColor: "rgba(148,163,184,.16)" }}>
        <div className="mb-8 flex justify-center">
          <Image src="/favicon.svg" alt="CRYO" width={56} height={56} priority className="h-14 w-14 rounded-xl" />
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
