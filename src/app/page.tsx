"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import NotificationSettings from "@/components/notification-settings";

type Mode = "login" | "signup" | "reset";

export default function Home() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [userEmail, setUserEmail] = useState("");

  useEffect(() => {
    try {
      const supabase = createClient();
      supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email ?? ""));
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        setUserEmail(session?.user?.email ?? "");
      });
      return () => listener.subscription.unsubscribe();
    } catch {
      // Missing environment variables are explained when the user tries to authenticate.
    }
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const supabase = createClient();
      if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { username },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/`,
          },
        });
        if (authError) throw authError;
        if (data.session) {
          setUserEmail(data.user?.email ?? email);
          setNotice("Your account is ready. Welcome to CRYO.");
        } else {
          setNotice("Check your inbox and verify your email before signing in.");
          setMode("login");
        }
      } else if (mode === "reset") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        });
        if (resetError) throw resetError;
        setNotice("If an account exists for this email, a password reset link has been sent.");
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) throw authError;
        setUserEmail(data.user.email ?? email);
        setNotice("Signed in successfully.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally { setBusy(false); }
  }

  async function signOut() {
    try {
      const supabase = createClient();
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
      setUserEmail(""); setNotice("You have signed out.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign out.");
    }
  }

  if (userEmail) {
    return (
      <main className="dashboard">
        <aside className="sidebar">
          <div className="side-brand"><img src="/favicon.svg" alt="CRYO logo" /> CRYO</div>
          <div className="nav-item active">◉ &nbsp; Chats</div>
          <div className="nav-item">♧ &nbsp; Groups</div>
          <div className="nav-item">⌕ &nbsp; Discover</div>
          <div className="nav-item">▯ &nbsp; Calls</div>
          <div className="nav-item">⚙ &nbsp; Settings</div>
          <div className="side-bottom">Connect. Communicate. Stay Private.</div>
        </aside>
        <section className="main">
          <header className="topbar">
            <div><h1>Welcome to CRYO</h1><p className="sub" style={{margin:"6px 0 0"}}>{userEmail}</p></div>
            <div className="avatar">{userEmail.slice(0,1).toUpperCase()}</div>
          </header>
          <div className="welcome">
            <h2>Your space to connect.</h2>
            <p>Your account is authenticated. Private chats, groups, and communities will appear here as those services are connected.</p>
          </div>
          <div className="tiles">
            <div className="tile"><div className="tile-icon">▤</div><strong>Private chats</strong><small>One-to-one conversations with privacy built into the architecture.</small></div>
            <div className="tile"><div className="tile-icon">♧</div><strong>Communities</strong><small>Bring groups and topic-based channels together.</small></div>
            <div className="tile"><div className="tile-icon">⌁</div><strong>Secure by design</strong><small>Client-side encryption will be enabled before message storage is activated.</small></div>
          </div>
          <NotificationSettings />
          <h3 className="section-title">Your conversations</h3>
          <div className="empty">No conversations yet. Messaging is the next development milestone.</div>
          {notice && <p className="message">{notice}</p>}
          {error && <p className="message error">{error}</p>}
          <button className="switch" onClick={signOut}>Sign out</button>
        </section>
      </main>
    );
  }

  const title = mode === "signup" ? "Create your account" : mode === "reset" ? "Reset your password" : "Welcome back";
  const subtitle = mode === "signup" ? "Join CRYO and make your space." : mode === "reset" ? "We'll email you a secure reset link." : "Sign in to continue to CRYO.";

  return (
    <main className="auth-wrap">
      <section className="brand-side">
        <div>
          <img className="brand-logo" src="/favicon.svg" alt="CRYO app icon" />
          <div className="brand-word">CRYO</div>
          <div className="brand-tag">Connect. Communicate. Stay Private.</div>
        </div>
        <p className="brand-note">A simpler place for your conversations and communities.</p>
      </section>
      <section className="auth-side">
        <div className="auth-card">
          <h1>{title}</h1>
          <p className="sub">{subtitle}</p>
          <form onSubmit={submit}>
            {mode === "signup" && <div className="field"><label htmlFor="username">Username</label><input id="username" value={username} onChange={e=>setUsername(e.target.value)} placeholder="Choose a username" minLength={3} required /></div>}
            <div className="field"><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required /></div>
            {mode !== "reset" && <div className="field"><label htmlFor="password">Password</label><input id="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required /></div>}
            <button className="primary" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}</button>
          </form>
          {notice && <div className="message">{notice}</div>}
          {error && <div className="message error">{error}</div>}
          {mode === "login" && <button className="switch" onClick={()=>{setMode("reset");setNotice("");setError("");}}>Forgot password?</button>}
          <button className="switch" onClick={()=>{setMode(mode==="login"?"signup":"login");setNotice("");setError("");}}>
            {mode === "login" ? "New to CRYO? Create an account" : "Back to sign in"}
          </button>
        </div>
      </section>
    </main>
  );
}
