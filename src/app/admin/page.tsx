"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Bell, CheckCircle2, ChevronRight, CircleAlert, Database, Fingerprint,
  LayoutDashboard, LockKeyhole, MessageSquare, RefreshCw, Search, ShieldCheck,
  Users, XCircle, Trash2, Sparkles,
} from "lucide-react";

type Member = { authUserId: string; username: string; email?: string; role?: string; suspended?: boolean; createdAt?: string };
type Stats = { totalMembers: number; activeMembers: number; suspendedMembers: number; totalMessages: number; encryptionIdentities: number; membersWithoutEncryption: number; pushDevices: number; openReports: number; totalReports: number };
type ActivityItem = { actor?: string; action?: string; target?: string; details?: string; createdAt?: string };
type Overview = { stats: Stats; services: { mongodb: string; supabase: string; push: string }; recentActivity: ActivityItem[]; generatedAt: string };
type Section = "overview" | "members" | "messages" | "security" | "reports" | "notifications" | "system" | "stitch" | "activity";
type StitchState = { connected?: boolean; projectAccess?: boolean; toolCount?: number; tools?: string[]; projectCount?: number; projects?: Array<{ id?: string; name?: string }>; message?: string; error?: string; checkedAt?: string };
type ReportItem = { id: string; reason: string; details: string; status: string; createdAt?: string; reporter: string; reportedUserId: string; reportedUsername: string };

const nav: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "members", label: "Members", icon: Users },
  { id: "messages", label: "Chat statistics", icon: MessageSquare },
  { id: "security", label: "Security center", icon: ShieldCheck },
  { id: "reports", label: "Reports & moderation", icon: CircleAlert },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "system", label: "System & settings", icon: Database },
  { id: "stitch", label: "Google Stitch", icon: Sparkles },
  { id: "activity", label: "Admin activity", icon: Activity },
];

const number = (value?: number) => (value ?? 0).toLocaleString();
const date = (value?: string) => value ? new Date(value).toLocaleString() : "—";

export default function Admin() {
  const [section, setSection] = useState<Section>("overview");
  const [members, setMembers] = useState<Member[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "suspended">("all");
  const [title, setTitle] = useState("CRYO announcement");
  const [message, setMessage] = useState("");
  const [target, setTarget] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [eraseTarget, setEraseTarget] = useState<Member | null>(null);
  const [eraseConfirmation, setEraseConfirmation] = useState("");
  const [stitchState, setStitchState] = useState<StitchState | null>(null);
  const [stitchBusy, setStitchBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    const [overviewResponse, membersResponse, reportsResponse] = await Promise.all([
      fetch("/api/admin/overview", { cache: "no-store" }),
      fetch("/api/admin/users", { cache: "no-store" }),
      fetch("/api/admin/reports", { cache: "no-store" }),
    ]);
    const [overviewData, membersData, reportsData] = await Promise.all([overviewResponse.json(), membersResponse.json(), reportsResponse.json()]);
    if (!overviewResponse.ok) throw new Error(overviewData.error || "Could not load dashboard.");
    if (!membersResponse.ok) throw new Error(membersData.error || "Could not load members.");
    if (!reportsResponse.ok) throw new Error(reportsData.error || "Could not load reports.");
    setOverview(overviewData);
    setMembers(membersData.users || []);
    setReports(reportsData.reports || []);
  }, []);

  useEffect(() => { load().catch((e) => setError(e instanceof Error ? e.message : "Dashboard loading failed.")); }, [load]);

  const filteredMembers = useMemo(() => members.filter((member) => {
    const query = search.trim().toLowerCase();
    const matches = !query || member.username?.toLowerCase().includes(query) || member.email?.toLowerCase().includes(query);
    const status = filter === "all" || (filter === "suspended" ? member.suspended : !member.suspended);
    return matches && status;
  }), [members, search, filter]);

  async function toggleMember(member: Member) {
    if (member.email?.toLowerCase() === "ahmedcottage@gmail.com") return;
    const action = member.suspended ? "restore" : "suspend";
    if (!window.confirm(`${action === "suspend" ? "Suspend" : "Restore"} @${member.username}?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: member.authUserId, suspended: !member.suspended }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Member update failed.");
      setNotice(`@${member.username} has been ${action}ed.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Member update failed."); }
    finally { setBusy(false); }
  }

  async function eraseMember(member: Member) {
    if (eraseConfirmation.trim().toLowerCase() !== member.username.toLowerCase()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/members/erase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: member.authUserId, confirmation: eraseConfirmation.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Member data erasure failed.");
      setNotice("@" + member.username + " login and all CRYO member data have been erased.");
      setEraseTarget(null); setEraseConfirmation("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Member data erasure failed."); }
    finally { setBusy(false); }
  }
  async function updateReport(report: ReportItem, status: "reviewed" | "dismissed" | "actioned") {
    if (!window.confirm(`Mark report about @${report.reportedUsername} as ${status}?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/reports", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: report.id, status }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Report update failed.");
      setNotice(`Report marked ${status}.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Report update failed."); }
    finally { setBusy(false); }
  }

  async function checkStitch() {
    setStitchBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/stitch", { cache: "no-store" });
      const data = await response.json();
      setStitchState(data);
      if (!response.ok) throw new Error(data.error || "Could not connect to Google Stitch.");
      setNotice(data.projectAccess ? "Google Stitch is connected and project access was verified." : "Stitch MCP responded, but project access needs attention.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google Stitch connection check failed.");
    } finally { setStitchBusy(false); }
  }

  async function sendAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, message, targetUserId: target === "all" ? "" : target }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Announcement failed.");
      setNotice(`Announcement saved. ${data.recipientCount} active member(s) targeted. Push service: ${data.pushConfigured ? "configured" : "not configured"}.`);
      setMessage("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Announcement failed."); }
    finally { setBusy(false); }
  }

  const stats = overview?.stats;
  const titleFor = nav.find((item) => item.id === section)?.label || "Overview";
  const service = (name: string, status?: string) => {
    const ok = status === "connected" || status === "configured";
    return <div className="cryo-service" key={name}><span className={ok ? "cryo-dot good" : "cryo-dot warn"} /> <span>{name}</span><strong>{status || "checking"}</strong></div>;
  };

  return (
    <main className="cryo-admin">
      <aside className="cryo-sidebar">
        <a className="cryo-brand" href="/chat"><img src="/favicon.svg" alt="CRYO" /><span>CRYO <small>CONTROL CENTER</small></span></a>
        <div className="cryo-nav-label">WORKSPACE</div>
        {nav.map((item) => {
          const Icon = item.icon;
          return <button key={item.id} className={section === item.id ? "cryo-nav active" : "cryo-nav"} onClick={() => { setSection(item.id); setError(""); setNotice(""); }}><Icon size={18} /><span>{item.label}</span><ChevronRight size={15} /></button>;
        })}
        <div className="cryo-sidebar-bottom"><span className="cryo-dot good" /> Admin session <small>ahmedcottage@gmail.com</small><a href="/chat">← Back to CRYO chats</a></div>
      </aside>

      <section className="cryo-admin-main">
        <header className="cryo-admin-top">
          <div><span className="cryo-eyebrow">CRYO / ADMIN</span><h1>{titleFor}</h1><p>Manage your messaging platform and monitor service health.</p></div>
          <div className="cryo-top-right"><span className="cryo-admin-pill"><ShieldCheck size={14} /> ADMIN</span><button className="cryo-refresh" onClick={() => load().catch((e) => setError(e.message))} disabled={busy}><RefreshCw size={16} /> Refresh</button></div>
        </header>

        {error && <div className="cryo-alert error"><CircleAlert size={17} />{error}<button onClick={() => setError("")}><XCircle size={16} /></button></div>}
        {notice && <div className="cryo-alert success"><CheckCircle2 size={17} />{notice}<button onClick={() => setNotice("")}><XCircle size={16} /></button></div>}
        {eraseTarget && <div className="cryo-modal-backdrop" role="presentation">
          <section className="cryo-panel cryo-erase-dialog" role="dialog" aria-modal="true" aria-labelledby="erase-title">
            <header><div><h3 id="erase-title">Permanently erase member data?</h3><p>This cannot be undone.</p></div></header>
            <p>Target: <strong>@{eraseTarget.username}</strong></p>
            <ul className="cryo-notes">
              <li>Delete the member&apos;s Supabase login so they can no longer sign in.</li>
              <li>Erase their CRYO profile, messages, reports, public encryption key and push subscriptions.</li>
              <li>Remove announcements targeted to or created by this account.</li>
              <li>Encrypted messages are permanently deleted, not transferred or decrypted.</li>
            </ul>
            <label className="cryo-erase-confirm">Type <strong>{eraseTarget.username}</strong> to confirm
              <input value={eraseConfirmation} onChange={(e) => setEraseConfirmation(e.target.value)} autoComplete="off" />
            </label>
            <div className="cryo-report-actions">
              <button className="cryo-action restore" disabled={busy} onClick={() => { setEraseTarget(null); setEraseConfirmation(""); }}>Cancel</button>
              <button className="cryo-action suspend" disabled={busy || eraseConfirmation.trim().toLowerCase() !== eraseTarget.username.toLowerCase()} onClick={() => eraseMember(eraseTarget)}><Trash2 size={14} /> {busy ? "Erasing…" : "Permanently erase"}</button>
            </div>
            <small>Requires the server-only Supabase service-role setting. If it is missing, no data is deleted.</small>
          </section>
        </div>}

        {!overview ? <div className="cryo-loading"><RefreshCw size={20} /> Loading secure admin data…</div> : <>
          {section === "overview" && <div className="cryo-content">
            <div className="cryo-welcome"><div><span className="cryo-eyebrow">SYSTEM SNAPSHOT</span><h2>Welcome to CRYO Control Center</h2><p>Live counts from your MongoDB database. Private message contents are never shown here.</p></div><div className="cryo-welcome-mark"><LockKeyhole size={30} /></div></div>
            <div className="cryo-stat-grid">
              <Stat icon={<Users />} label="Total members" value={number(stats?.totalMembers)} detail={`${number(stats?.activeMembers)} active`} />
              <Stat icon={<ShieldCheck />} label="Suspended members" value={number(stats?.suspendedMembers)} detail="Account moderation" />
              <Stat icon={<MessageSquare />} label="Stored messages" value={number(stats?.totalMessages)} detail="Encrypted payload records" />
              <Stat icon={<Fingerprint />} label="Encryption identities" value={number(stats?.encryptionIdentities)} detail={`${number(stats?.membersWithoutEncryption)} not enrolled`} />
              <Stat icon={<CircleAlert />} label="Open reports" value={number(stats?.openReports)} detail={`${number(stats?.totalReports)} total reports`} />
            </div>
            <div className="cryo-two-col">
              <Panel title="Service health" subtitle="Current server-side configuration">
                {service("MongoDB", overview.services.mongodb)}
                {service("Supabase Auth", overview.services.supabase)}
                {service("Push notifications", overview.services.push)}
              </Panel>
              <Panel title="Quick actions" subtitle="Common administration tasks">
                <button className="cryo-quick" onClick={() => setSection("members")}><Users size={17} /> Manage members <ChevronRight size={16} /></button>
                <button className="cryo-quick" onClick={() => setSection("notifications")}><Bell size={17} /> Send announcement <ChevronRight size={16} /></button>
                <button className="cryo-quick" onClick={() => setSection("security")}><ShieldCheck size={17} /> Review security <ChevronRight size={16} /></button>
                <button className="cryo-quick" onClick={() => setSection("stitch")}><Sparkles size={17} /> Open Google Stitch <ChevronRight size={16} /></button>
              </Panel>
            </div>
            <Panel title="Recent admin activity" subtitle="Latest recorded administrative actions">
              <ActivityList items={overview.recentActivity.slice(0, 5)} />
              <button className="cryo-link-button" onClick={() => setSection("activity")}>View full activity log →</button>
            </Panel>
          </div>}

          {section === "members" && <div className="cryo-content">
            <div className="cryo-section-intro"><h2>Member management</h2><p>Search accounts and suspend or restore member access. The configured owner account is protected.</p></div>
            <div className="cryo-toolbar"><div className="cryo-search"><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search username or email…" /></div><select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="all">All members</option><option value="active">Active</option><option value="suspended">Suspended</option></select></div>
            <div className="cryo-table-wrap"><table className="cryo-table"><thead><tr><th>Member</th><th>Role</th><th>Joined</th><th>Status</th><th>Action</th></tr></thead><tbody>
              {filteredMembers.map((member) => <tr key={member.authUserId}><td><strong>@{member.username}</strong><small>{member.email || "No email"}</small></td><td>{member.email?.toLowerCase() === "ahmedcottage@gmail.com" ? "Owner admin" : "Member"}</td><td>{date(member.createdAt)}</td><td><span className={member.suspended ? "cryo-status off" : "cryo-status on"}>{member.suspended ? "Suspended" : "Active"}</span></td><td>{member.email?.toLowerCase() === "ahmedcottage@gmail.com" ? <span className="cryo-protected">Protected</span> : <div className="cryo-report-actions"><button disabled={busy} className={member.suspended ? "cryo-action restore" : "cryo-action suspend"} onClick={() => toggleMember(member)}>{member.suspended ? "Restore" : "Suspend"}</button><button disabled={busy} className="cryo-action suspend" onClick={() => { setEraseTarget(member); setEraseConfirmation(""); setError(""); setNotice(""); }} title="Permanently erase this member and all CRYO data"><Trash2 size={14} /> Erase data</button></div>}</td></tr>)}
              {!filteredMembers.length && <tr><td colSpan={5} className="cryo-empty-cell">No matching members found.</td></tr>}
            </tbody></table></div>
            <p className="cryo-footnote">Showing {filteredMembers.length} of {members.length} loaded member records (API limit: 500).</p>
          </div>}

          {section === "messages" && <div className="cryo-content">
            <div className="cryo-section-intro"><h2>Chat statistics</h2><p>Operational metrics only. Admins cannot read encrypted message bodies, replies or private conversations.</p></div>
            <div className="cryo-stat-grid"><Stat icon={<MessageSquare />} label="Message records" value={number(stats?.totalMessages)} detail="All stored message records" /><Stat icon={<Users />} label="Active members" value={number(stats?.activeMembers)} detail="Not suspended" /><Stat icon={<Bell />} label="Push devices" value={number(stats?.pushDevices)} detail="Registered browser subscriptions" /><Stat icon={<Fingerprint />} label="Encryption identities" value={number(stats?.encryptionIdentities)} detail="Public keys only" /></div>
            <Panel title="Privacy boundary" subtitle="What this dashboard can and cannot access"><div className="cryo-privacy"><ShieldCheck size={23} /><div><strong>End-to-end encryption stays intact</strong><p>Message bodies are stored as encrypted payloads. This dashboard only counts records and never exposes ciphertext, decrypted content, private keys or safety-number trust stored on individual devices.</p></div></div></Panel>
          </div>}

          {section === "security" && <div className="cryo-content">
            <div className="cryo-section-intro"><h2>Security center</h2><p>Monitor encryption enrollment and backend authentication/database availability.</p></div>
            <div className="cryo-stat-grid"><Stat icon={<Fingerprint />} label="Registered identities" value={number(stats?.encryptionIdentities)} detail="Public-key records" /><Stat icon={<CircleAlert />} label="Not enrolled" value={number(stats?.membersWithoutEncryption)} detail="Active accounts without a key" /><Stat icon={<ShieldCheck />} label="Suspended accounts" value={number(stats?.suspendedMembers)} detail="Blocked at API profile checks" /><Stat icon={<LockKeyhole />} label="Push subscriptions" value={number(stats?.pushDevices)} detail="Device endpoints stored" /></div>
            <Panel title="Security notes" subtitle="Current system constraints"><ul className="cryo-notes"><li>Public encryption identities are stored server-side; private keys remain on users’ devices.</li><li>Peer fingerprint trust is local to each device and cannot be centrally verified.</li><li>Key recovery, rotation and multi-device synchronization are not yet available.</li><li>Suspended members are blocked by authenticated application APIs.</li></ul></Panel>
          </div>}

          {section === "reports" && <div className="cryo-content">
            <div className="cryo-section-intro"><h2>Reports & moderation</h2><p>Review member-submitted reports. Status changes are recorded in the admin audit log.</p></div>
            <div className="cryo-table-wrap"><table className="cryo-table"><thead><tr><th>Reported member</th><th>Reporter</th><th>Reason</th><th>Details</th><th>Submitted</th><th>Status / action</th></tr></thead><tbody>
              {reports.map((report) => <tr key={report.id}><td><strong>@{report.reportedUsername}</strong></td><td>@{report.reporter}</td><td>{report.reason.replaceAll("_", " ")}</td><td>{report.details || "—"}</td><td>{date(report.createdAt)}</td><td><div className="cryo-report-actions"><span className={report.status === "open" ? "cryo-status off" : "cryo-status on"}>{report.status}</span>{report.status === "open" && <><button className="cryo-action restore" disabled={busy} onClick={() => updateReport(report, "reviewed")}>Reviewed</button><button className="cryo-action" disabled={busy} onClick={() => updateReport(report, "dismissed")}>Dismiss</button><button className="cryo-action suspend" disabled={busy} onClick={() => updateReport(report, "actioned")}>Actioned</button></>}</div></td></tr>)}
              {!reports.length && <tr><td colSpan={6} className="cryo-empty-cell">No member reports have been submitted.</td></tr>}
            </tbody></table></div>
            <p className="cryo-footnote">Latest 100 reports. Use Member Management to suspend or restore an account after review.</p>
          </div>}

          {section === "notifications" && <div className="cryo-content">
            <div className="cryo-section-intro"><h2>Notifications & announcements</h2><p>Send a short announcement to all active members or one selected member.</p></div>
            <div className="cryo-two-col">
              <Panel title="Compose announcement" subtitle="Maximum 60-character title and 180-character message">
                <form className="cryo-form" onSubmit={sendAnnouncement}>
                  <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} required /></label><span className="cryo-counter">{title.length}/60</span>
                  <label>Message<textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={180} rows={4} required placeholder="Write an update for CRYO members…" /></label><span className="cryo-counter">{message.length}/180</span>
                  <label>Recipient<select value={target} onChange={(e) => setTarget(e.target.value)}><option value="all">All active members</option>{members.filter((m) => !m.suspended && m.email?.toLowerCase() !== "ahmedcottage@gmail.com").map((m) => <option key={m.authUserId} value={m.authUserId}>@{m.username}</option>)}</select></label>
                  <button className="cryo-primary" disabled={busy || !title.trim() || !message.trim()}><Bell size={16} /> {busy ? "Sending…" : "Send announcement"}</button>
                </form>
              </Panel>
              <Panel title="Delivery information" subtitle="How announcements work"><div className="cryo-delivery"><Bell size={24} /><strong>Push notification delivery</strong><p>Announcements are saved in the database and push delivery is attempted for registered devices. Delivery depends on browser permission and push service configuration.</p><span className={overview.services.push === "configured" ? "cryo-status on" : "cryo-status off"}>{overview.services.push === "configured" ? "Push configured" : "Push not configured"}</span></div></Panel>
            </div>
          </div>}

          {section === "system" && <div className="cryo-content">
            <div className="cryo-section-intro"><h2>System & settings</h2><p>Configuration checks and service availability. Secrets are never displayed in this dashboard.</p></div>
            <Panel title="Connected services" subtitle="Environment configuration and database reachability">{service("MongoDB", overview.services.mongodb)}{service("Supabase Auth", overview.services.supabase)}{service("Web Push / VAPID", overview.services.push)}</Panel>
            <Panel title="Application configuration" subtitle="Current enforced platform behavior"><div className="cryo-setting-row"><div><strong>Authentication provider</strong><small>Supabase Auth with server-verified user session</small></div><span>Supabase</span></div><div className="cryo-setting-row"><div><strong>Application database</strong><small>MongoDB stores profiles, encrypted messages and metadata</small></div><span>MongoDB</span></div><div className="cryo-setting-row"><div><strong>Admin allowlist</strong><small>Only the configured owner email receives admin access</small></div><span>Owner only</span></div><div className="cryo-setting-row"><div><strong>Message encryption</strong><small>Client-side encryption; admin message reading is unavailable</small></div><span>E2EE</span></div><div className="cryo-setting-row"><div><strong>Calls & groups</strong><small>Not included in this one-to-one messaging app</small></div><span>Disabled</span></div></Panel>
          </div>}

          {section === "stitch" && <div className="cryo-content">
            <div className="cryo-section-intro"><h2>Google Stitch connection</h2><p>Secure, server-side connection to Google Stitch MCP. Your API key is never sent to the browser or shown here.</p></div>
            <Panel title="Stitch MCP" subtitle="Read-only connection check and project discovery">
              <div className="cryo-setting-row"><div><strong>Remote MCP endpoint</strong><small>https://stitch.googleapis.com/mcp</small></div><span>HTTPS</span></div>
              <div className="cryo-setting-row"><div><strong>Credential storage</strong><small>STITCH_API_KEY · Vercel sensitive environment variable</small></div><span>Server only</span></div>
              <div className="cryo-setting-row"><div><strong>Connection status</strong><small>{stitchState?.checkedAt ? `Last checked ${date(stitchState.checkedAt)}` : "Not checked yet"}</small></div><span className={stitchState?.connected ? "cryo-status on" : "cryo-status off"}>{stitchState?.connected ? "MCP reached" : "Not verified"}</span></div>
              <button className="cryo-primary" onClick={checkStitch} disabled={stitchBusy}><Sparkles size={16} /> {stitchBusy ? "Checking Stitch…" : "Test Stitch connection"}</button>
              {stitchState?.error && <div className="cryo-alert error"><CircleAlert size={16} />{stitchState.error}</div>}
              {stitchState?.connected && <>
                <div className="cryo-setting-row"><div><strong>Available tools</strong><small>{stitchState.tools?.slice(0, 12).join(", ") || "No tool names returned"}</small></div><span>{stitchState.toolCount ?? 0} tools</span></div>
                <div className="cryo-setting-row"><div><strong>Project access</strong><small>{stitchState.message || "No additional details."}</small></div><span className={stitchState.projectAccess ? "cryo-status on" : "cryo-status off"}>{stitchState.projectAccess ? "Verified" : "Needs attention"}</span></div>
                {Boolean(stitchState.projects?.length) && <div className="cryo-activity-list">{stitchState.projects?.map((project, index) => <div className="cryo-activity-row" key={project.id || index}><span className="cryo-activity-icon"><Sparkles size={16} /></span><div><strong>{project.name || "Untitled Stitch project"}</strong><small>{project.id || "Project ID unavailable"}</small></div></div>)}</div>}
              </>}
            </Panel>
            <Panel title="Connection boundaries" subtitle="What this integration does">
              <ul className="cryo-notes"><li>Only the configured CRYO owner account can run the connection check.</li><li>The key stays in Vercel and is used only by the server route.</li><li>This first integration discovers available Stitch tools and lists your projects; it does not modify designs.</li><li>ChatGPT custom MCP connections are configured separately and depend on your ChatGPT workspace plan.</li></ul>
            </Panel>
          </div>}

          {section === "activity" && <div className="cryo-content">
            <div className="cryo-section-intro"><h2>Admin activity log</h2><p>Recorded member moderation and announcement actions.</p></div>
            <Panel title="Audit trail" subtitle="Newest actions first"><ActivityList items={overview.recentActivity} /></Panel>
          </div>}
        </>}
        <footer className="cryo-admin-footer"><span>CRYO Control Center</span><span>Last refreshed: {date(overview?.generatedAt)}</span></footer>
      </section>
    </main>
  );
}

function Stat({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return <article className="cryo-stat"><div className="cryo-stat-icon">{icon}</div><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}
function Panel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="cryo-panel"><header><div><h3>{title}</h3><p>{subtitle}</p></div></header>{children}</section>;
}
function ActivityList({ items }: { items: ActivityItem[] }) {
  return items.length ? <div className="cryo-activity-list">{items.map((item, index) => <div className="cryo-activity-row" key={index}><span className="cryo-activity-icon"><Activity size={16} /></span><div><strong>{(item.action || "admin.action").split(".").join(" ")}</strong><small>{item.actor || "Admin"} · {item.target || "—"}{item.details ? ` · ${item.details}` : ""}</small></div><time>{date(item.createdAt)}</time></div>)}</div> : <div className="cryo-empty-cell">No admin actions recorded yet.</div>;
}
