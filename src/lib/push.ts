import webpush, { type PushSubscription } from "web-push";
import type { Db } from "mongodb";

// Only real browser push services, so the server never posts to arbitrary addresses.
const HOSTS = ["fcm.googleapis.com", ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];

export function parseSubscription(raw: string): PushSubscription | null {
  try {
    const sub = JSON.parse(raw);
    const url = new URL(sub.endpoint);
    const known = HOSTS.some(h => (h.startsWith(".") ? url.hostname.endsWith(h) : url.hostname === h));
    if (url.protocol !== "https:" || !known || !sub.keys?.p256dh || !sub.keys?.auth) return null;
    return { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
  } catch { return null; }
}

export async function notify(db: Db, userId: string, payload: { title: string; body: string; tag: string }) {
  const publicKey = process.env.NEXT_PUBLIC_PUSH_PUBLIC_KEY;
  const privateKey = process.env.PUSH_PRIVATE_KEY;
  if (!publicKey || !privateKey) return;
  const col = db.collection("push_subscriptions");
  const subs = await col.find({ userId }).limit(10).toArray();
  // Name the sender so the notification reads like a personal message, not generic spam.
  const sender = await db.collection("users").findOne({ authUserId: payload.tag });
  if (sender) {
    const saved = await db.collection("contact_names").findOne({ ownerId: userId, peerId: payload.tag });
    payload = { ...payload, title: String(saved?.name || "@" + sender.username), body: "Sent you a message on CRYO" };
  }
  await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify(payload), {
        vapidDetails: { subject: "https://cryo-eosin.vercel.app", publicKey, privateKey },
        TTL: 86400, urgency: "high", timeout: 5000,
      });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await col.deleteOne({ _id: s._id });
      else console.error("[CRYO push]", code || "send failed");
    }
  }));
}
