"use client";
import { useCallback, useEffect, useState } from "react";
import { enablePushNotifications } from "@/lib/notifications";

// Shows one small button only until permission is given.
export default function NotificationSettings() {
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState("");

  const enable = useCallback(async () => {
    try {
      const token = await enablePushNotifications();
      if (!token) return setStatus("Notifications are blocked or not supported.");
      const r = await fetch("/api/notifications/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      if (!r.ok) throw new Error("Could not register this device.");
      setShow(false); setStatus("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not enable notifications.");
    }
  }, []);

  useEffect(() => {
    if (!("Notification" in window)) return;
    if (Notification.permission === "granted") enable();
    else setShow(true);
  }, [enable]);

  return (
    <>
      {show && <button className="small-action" type="button" onClick={enable}>🔔 Turn on notifications</button>}
      {status && <p role="status">{status}</p>}
    </>
  );
}
