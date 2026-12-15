import { runEncryptionSelfTest } from "@/lib/e2ee";

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS X/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Unknown OS";
  const app = ua.includes("; wv)") ? "CRYO app" : ua.includes("Edg/") ? "Edge" : ua.includes("Firefox/") ? "Firefox" : ua.includes("Chrome/") ? "Chrome" : ua.includes("Safari/") ? "Safari" : "Browser";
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

    // A reset can clear MongoDB's report while this browser retains a recent
    // same-key result. Always resubmit the result so both views stay in sync.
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
