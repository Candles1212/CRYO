import webpush, { type PushSubscription } from "web-push";
import type { Db } from "mongodb";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";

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

function getFirebaseMessaging() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const serviceAccount = JSON.parse(raw);
    if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) return null;
    const app = getApps().find(candidate => candidate.name === "cryo-fcm") ||
      initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id }, "cryo-fcm");
    return getMessaging(app);
  } catch (error) {
    console.error("[CRYO FCM] Firebase Admin initialization failed:", error instanceof Error ? error.name : "UnknownError");
    return null;
  }
}

async function sendAndroidNotifications(db: Db, userId: string, payload: { title: string; body: string; tag: string }) {
  const messaging = getFirebaseMessaging();
  if (!messaging) return;
  const collection = db.collection("fcm_tokens");
  const devices = await collection.find({ userId }).limit(10).toArray();
  if (!devices.length) return;

  const response = await messaging.sendEachForMulticast({
    tokens: devices.map(device => String(device.token)),
    notification: { title: payload.title, body: payload.body },
    data: { title: payload.title, body: payload.body, tag: payload.tag },
    android: {
      priority: "high",
      notification: { channelId: "cryo_messages", sound: "default" },
    },
  });

  const invalidTokens = response.responses.flatMap((result, index) => {
    const code = result.error?.code;
    return code === "messaging/registration-token-not-registered" ||
      code === "messaging/invalid-registration-token" ? [devices[index].token] : [];
  });
  if (invalidTokens.length) await collection.deleteMany({ token: { $in: invalidTokens } });
}

export async function notify(db: Db, userId: string, payload: { title: string; body: string; tag: string }) {
  // Keep message previews private: the push contains only generic text, never encrypted content.
  const sender = await db.collection("users").findOne({ authUserId: payload.tag });
  if (sender) {
    const saved = await db.collection("contact_names").findOne({ ownerId: userId, peerId: payload.tag });
    payload = { ...payload, title: String(saved?.name || "@" + sender.username), body: "Sent you a message on CRYO" };
  }

  const tasks: Promise<unknown>[] = [sendAndroidNotifications(db, userId, payload).catch(error => {
    console.error("[CRYO FCM] Send failed:", error instanceof Error ? error.name : "UnknownError");
  })];

  const publicKey = process.env.NEXT_PUBLIC_PUSH_PUBLIC_KEY;
  const privateKey = process.env.PUSH_PRIVATE_KEY;
  if (publicKey && privateKey) {
    const col = db.collection("push_subscriptions");
    const subs = await col.find({ userId }).limit(10).toArray();
    tasks.push(Promise.all(subs.map(async subscription => {
      try {
        await webpush.sendNotification(subscription.subscription, JSON.stringify(payload), {
          vapidDetails: { subject: "https://cryo-eosin.vercel.app", publicKey, privateKey },
          TTL: 86400, urgency: "high", timeout: 5000,
        });
      } catch (error) {
        const code = (error as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await col.deleteOne({ _id: subscription._id });
        else console.error("[CRYO web push]", code || "send failed");
      }
    })));
  }
  await Promise.all(tasks);
}
