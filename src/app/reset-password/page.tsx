"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ResetPassword() {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setMessage("Password updated. You can now sign in.");
      setTimeout(() => router.push("/"), 1200);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update password.");
    } finally { setBusy(false); }
  }

  return <main className="auth-wrap"><section className="brand-side"><div><img className="brand-logo" src="/favicon.svg" alt="CRYO" /><div className="brand-word">CRYO</div><div className="brand-tag">Connect. Communicate. Stay Private.</div></div></section><section className="auth-side"><div className="auth-card"><h1>Choose a new password</h1><p className="sub">Use a strong password that you do not use elsewhere.</p><form onSubmit={submit}><div className="field"><label htmlFor="password">New password</label><input id="password" type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} required /></div><button className="primary" disabled={busy}>{busy ? "Updating…" : "Update password"}</button></form>{message && <div className="message">{message}</div>}{error && <div className="message error">{error}</div>}</div></section></main>;
}
