import { runEncryptionSelfTest } from "@/lib/e2ee";

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS X/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Unknown OS";
  const app = /; wv\)/.test(ua) ? "CRYO app" : /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${app}`;
}

/** Silently runs the encryption self-test on this device and reports pass/fail to the admin dashboard. */
export async function reportDeviceEncryptionTest(keyId: string): Promise<boolean> {
  try {
    let deviceId = localStorage.getItem("cryo-device-id");
    if (!deviceId) { deviceId = crypto.randomUUID(); localStorage.setItem("cryo-device-id", deviceId); }
    const lastOk = Number(localStorage.getItem("cryo-device-test-ok-at") || 0);
    const sameKey = localStorage.getItem("cryo-device-test-key") === keyId;
    if (sameKey && Date.now() - lastOk < 12 * 60 * 60 * 1000) return true;
    let passed = true;
    let error = "";
    try {
      passed = (await runEncryptionSelfTest()) !== false;
      if (!passed) error = "Self-test returned a failure.";
    } catch (e) {
      passed = false;
      error = e instanceof Error ? e.message : "Self-test failed.";
    }
    const response = await fetch("/api/keys/device-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, passed, label: deviceLabel(), error, keyId }),
    });
    if (response.ok && passed) {
      localStorage.setItem("cryo-device-test-ok-at", String(Date.now()));
      localStorage.setItem("cryo-device-test-key", keyId);
    }
    return passed;
  } catch {
    return false;
  }
}
