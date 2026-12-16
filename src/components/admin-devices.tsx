"use client";
import { useCallback, useEffect, useState } from "react";
import { resetMyEncryptionKey } from "@/components/key-reset";

type Member = { authUserId: string; username: string; email?: string; role?: string; suspended?: boolean };
type Device = { userId: string; username: string; deviceId: string; label: string; passed: boolean; detail: string; testedAt?: string };

const OWNER = "ahmedcottage@gmail.com";
const when = (value?: string) => value ? new Date(value).toLocaleString() : "—";

/** Admin dashboard section: which members' devices passed the end-to-end encryption test, plus key reset. */
export default function AdminDevices({ members }: { members: Member[] }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [note, setNote] = useState("Loading…");
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/keys/device-test", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load device tests.");
    setDevices(data.devices || []);
    setNote("");
  }, []);

  useEffect(() => { load().catch((e) => setNote(e instanceof Error ? e.message : "Could not load device tests.")); }, [load]);

  async function resetMember(member: Member) {
    if (armed !== member.authUserId) { setArmed(member.authUserId); setNote(`Tap "Confirm reset" to reset the key for @${member.username}. Their older messages may stay unreadable.`); return; }
    setArmed("");
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/keys?userId=${encodeURIComponent(member.authUserId)}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not reset the key.");
      setNote(`Key reset for @${member.username}. Ask them to reopen CRYO; their device will test again.`);
      await load();
    } catch (e) { setNote(e instanceof Error ? e.message : "Could not reset the key."); }
    finally { setBusy(false); }
  }

  async function resetOwn(member: Member) {
    if (armed !== member.authUserId) { setArmed(member.authUserId); setNote('Tap "Confirm reset" to reset your own key. Older messages will not be readable on this device, and your other devices will need a reset too.'); return; }
    setArmed("");
    setBusy(true);
    try {
      await resetMyEncryptionKey(member.authUserId);
      setNote("Your key was reset on this device. Reopen CRYO chats to test again.");
      await load();
    } catch (e) { setNote(e instanceof Error ? e.message : "Could not reset your key."); }
    finally { setBusy(false); }
  }

  const active = members.filter((m) => !m.suspended);
  const passed = devices.filter((d) => d.passed).length;
  const failed = devices.length - passed;
  const untested = active.filter((m) => !devices.some((d) => d.userId === m.authUserId)).length;

  return (
    <div className="cryo-content">
      <div className="cryo-section-intro"><h2>Device encryption</h2><p>Each device tests its own end-to-end encryption in the background. Only pass or fail is reported, never keys or messages.</p></div>
      <div className="cryo-stat-grid">
        <article className="cryo-stat"><span>Devices passed</span><strong>{passed}</strong><small>End-to-end test OK</small></article>
        <article className="cryo-stat"><span>Devices failed</span><strong>{failed}</strong><small>Needs attention</small></article>
        <article className="cryo-stat"><span>Not tested yet</span><strong>{untested}</strong><small>Members with no report</small></article>
      </div>
      {note && <p className="cryo-footnote">{note}</p>}
      <div className="cryo-table-wrap"><table className="cryo-table"><thead><tr><th>Member</th><th>Device</th><th>Test</th><th>Last tested</th><th>Key</th></tr></thead><tbody>
        {active.map((member) => {
          const own = member.email?.toLowerCase() === OWNER;
          const rows = devices.filter((d) => d.userId === member.authUserId);
          const action = own
            ? <button className="cryo-action suspend" disabled={busy} onClick={() => resetOwn(member)}>{armed === member.authUserId ? "Confirm reset" : "Reset my key"}</button>
            : <button className="cryo-action suspend" disabled={busy} onClick={() => resetMember(member)}>{armed === member.authUserId ? "Confirm reset" : "Reset key"}</button>;
          if (!rows.length) return <tr key={member.authUserId}><td><strong>@{member.username}</strong></td><td>—</td><td><span className="cryo-status off">Not tested yet</span></td><td>—</td><td>{action}</td></tr>;
          return rows.map((d, i) => <tr key={member.authUserId + d.deviceId}><td>{i === 0 ? <strong>@{member.username}</strong> : ""}</td><td>{d.label}<small>{d.deviceId}</small></td><td><span className={d.passed ? "cryo-status on" : "cryo-status off"}>{d.passed ? "Passed" : "Failed"}</span>{d.detail && <small>{d.detail}</small>}</td><td>{when(d.testedAt)}</td><td>{i === 0 ? action : ""}</td></tr>);
        })}
        {!active.length && <tr><td colSpan={5} className="cryo-empty-cell">No active members.</td></tr>}
      </tbody></table></div>
      <p className="cryo-footnote">Devices test on every chat open (at most every 12 hours per key). A key reset clears that member&apos;s old results.</p>
    </div>
  );
}
