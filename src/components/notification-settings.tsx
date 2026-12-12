"use client";

import { useState } from "react";
import { enablePushNotifications } from "@/lib/notifications";

export default function NotificationSettings() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function enable() {
    setBusy(true);
    setStatus("");
    try {
      const token = await enablePushNotifications();
      if (!token) {
        setStatus("Notifications were not enabled. Check browser support and permission.");
        return;
      }
      const response = await fetch("/api/notifications/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not register this device.");
      setStatus("This device is registered for CRYO notifications.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not enable notifications.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 18, padding: 16, border: "1px solid #263449", borderRadius: 14, background: "#0d1726" }}>
      <strong>Device notifications</strong>
      <p style={{ color: "#9aabc1", fontSize: 13, margin: "6px 0 12px" }}>
        Enable notifications on this browser. CRYO stores the device token under your signed-in account.
      </p>
      <button className="primary" type="button" onClick={enable} disabled={busy}>
        {busy ? "Enabling…" : "Enable notifications"}
      </button>
      {status && <p role="status" style={{ color: "#b8c8dc", fontSize: 13, marginTop: 10 }}>{status}</p>}
    </div>
  );
}
