import { runEncryptionSelfTest } from "@/lib/e2ee";

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS X/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Unknown OS";
  const app = /; wv\\)/.test(ua) ? "CRYO app" : /Edg\\//.test(ua) ? "Edge" : /Firefox\\//.test(ua) ? "Firefox" : /Chrome\\//.test(ua) ? "Chrome" : /Safari\\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${app}`;
}

/** Runs (or reuses a recent same-key self-test) and always syncs its result to the server. */
export async function reportDeviceEncryptionTest(keyId: string): Promise<boolean> {
  try {
    let deviceId = localStorage.getItem("cryo-device-id");
    if (!deviceId) { deviceId = crypto.randomUUID(); localStorage.setItem("cryo-device-id", deviceId); }
    const lastOk = Number(localStorage.getItem("cryo-device-test-ok-at") || 0);
    const sameKey = localStorage.getItem("cryo-device-test-key") === keyId;
    const cachedSuccess = sameKey && Date.now() - lastOk < 12 * 60 * 60 * 1000;

    let passed = cachedSuccess;
    let error = "";
    if (!cachedSuccess) {
      try {
        passed = (await runEncryptionSelfTest()) !== false;
        if (!passed) error = "Self-test returned a failure.";
      } catch (e) {
        passed = false;
        error = e instanceof Error ? e.message : "Self-test failed.";
      }
    }

    // Do not return early for a cached result: an admin reset may have cleared
    // the server record while this browser still has a valid same-key result.
    const response = await fetch("/api/keys/device-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, passed, label: deviceLabel(), error, keyId }),
    });
    if (!response.ok) return false;
    if (passed) {
      localStorage.setItem("cryo-device-test-ok-at", String(Date.now()));
      localStorage.setItem("cryo-device-test-key", keyId);
    }
    return passed;
  } catch {
    return false;
  }
}
