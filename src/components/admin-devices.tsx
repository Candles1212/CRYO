"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, RefreshCw, ShieldCheck } from "lucide-react";

type Member = { authUserId: string; username: string; email?: string; role?: string; suspended?: boolean };
type Device = { userId: string; username: string; deviceId: string; label: string; passed: boolean; detail: string; testedAt?: string };

const when = (value?: string) => value ? new Date(value).toLocaleString() : "—";

/** Read-only security telemetry. Member key actions remain grouped in Members. */
export default function AdminDevices({ members }: { members: Member[] }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    const response = await fetch("/api/keys/device-test", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load device tests.");
    setDevices(Array.isArray(data.devices) ? data.devices : []);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Could not load device tests."))
      .finally(() => setLoading(false));
  }, [load]);

  const active = members.filter((member) => !member.suspended);
  const passed = devices.filter((device) => device.passed).length;
  const failed = devices.filter((device) => !device.passed).length;
  const testedUsers = new Set(devices.map((device) => device.userId));
  const untested = active.filter((member) => !testedUsers.has(member.authUserId)).length;

  return (
    <div className="cryo-device-health">
      <div className="cryo-device-metrics">
        <div><CheckCircle2 size={16}/><strong>{passed}</strong><span>Passed</span></div>
        <div><CircleAlert size={16}/><strong>{failed}</strong><span>Failed</span></div>
        <div><ShieldCheck size={16}/><strong>{untested}</strong><span>Not reported</span></div>
      </div>
      <div className="cryo-device-toolbar">
        <span>Only pass/fail telemetry is visible to admins.</span>
        <button type="button" className="cryo-refresh" onClick={() => { setLoading(true); load().catch((e) => setError(e instanceof Error ? e.message : "Could not load device tests.")).finally(() => setLoading(false)); }} disabled={loading}><RefreshCw size={14}/> Refresh tests</button>
      </div>
      {error && <p className="cryo-device-error">{error}</p>}
      {loading ? <div className="cryo-device-empty"><RefreshCw size={15}/> Loading device reports…</div> : (
        <div className="cryo-device-table-wrap"><table className="cryo-table cryo-device-table"><thead><tr><th>Member</th><th>Device</th><th>Result</th><th>Last tested</th></tr></thead><tbody>
          {active.flatMap((member) => {
            const rows = devices.filter((device) => device.userId === member.authUserId);
            if (!rows.length) return [<tr key={member.authUserId}><td><strong>@{member.username}</strong></td><td>—</td><td><span className="cryo-status off">Not tested</span></td><td>—</td></tr>];
            return rows.map((device, index) => <tr key={member.authUserId + device.deviceId}><td>{index === 0 ? <strong>@{member.username}</strong> : ""}</td><td>{device.label}<small>Device {device.deviceId}</small></td><td><span className={device.passed ? "cryo-status on" : "cryo-status off"}>{device.passed ? "Passed" : "Failed"}</span>{device.detail && <small>{device.detail}</small>}</td><td>{when(device.testedAt)}</td></tr>);
          })}
          {!active.length && <tr><td colSpan={4} className="cryo-empty-cell">No active members.</td></tr>}
        </tbody></table></div>
      )}
      <p className="cryo-footnote">Device checks run from member devices. Reset-key actions are kept in that member’s row under Members.</p>
    </div>
  );
}
