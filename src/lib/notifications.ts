"use client";

const toBytes = (key: string) => {
  const base64 = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
};

// Returns this device's push subscription as a JSON string, or null if not allowed.
export async function enablePushNotifications(): Promise<string | null> {
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  if ((await Notification.requestPermission()) !== "granted") return null;
  const publicKey = process.env.NEXT_PUBLIC_PUSH_PUBLIC_KEY;
  if (!publicKey) throw new Error("Push key is not configured.");
  const key = toBytes(publicKey);

  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    const old = new Uint8Array(subscription.options.applicationServerKey || new ArrayBuffer(0));
    if (old.join() !== key.join()) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  return JSON.stringify(subscription);
}
