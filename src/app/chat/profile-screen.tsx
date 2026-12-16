"use client";

import { useEffect, useRef, useState } from "react";
import NotificationSettings from "@/components/notification-settings";
import s from "./chat.module.css";

type Profile = {
  authUserId: string;
  username: string;
  email: string;
  role: string;
  displayName?: string;
  createdAt?: string;
  bio?: string;
};
type Props = {
  profile: Profile | null;
  totalChats: number;
  fingerprint: string;
  deviceVerified: boolean | null;
  cryptoTest: string;
  setCryptoTest: (value: string) => void;
  resetOwnKey: () => void;
  onSignOut: () => void;
};

async function photoData(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not process this image.");
  context.drawImage(image, (image.width-side)/2, (image.height-side)/2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL("image/jpeg", .82);
}

export default function ProfileScreen({ profile, totalChats, fingerprint, deviceVerified, cryptoTest, setCryptoTest, resetOwnKey, onSignOut }: Props) {
  const [editing, setEditing] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [username, setUsername] = useState(profile?.username || "");
  const [notice, setNotice] = useState("");
  const [photoVersion, setPhotoVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const isAdmin = profile?.role === "admin";
  const joined = profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString([], { month: "short", year: "numeric" }) : "—";
  const displayName = profile?.displayName || profile?.username || "CRYO Member";

  useEffect(() => { setUsername(profile?.username || ""); }, [profile?.username]);

  async function saveUsername() {
    setBusy(true); setNotice("Saving profile…");
    try {
      const response = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save profile.");
      setNotice("Profile updated successfully.");
      window.location.reload();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save profile."); }
    finally { setBusy(false); }
  }

  async function uploadPhoto(file?: File) {
    if (!file) return;
    setBusy(true); setNotice("Updating profile photo…");
    try {
      const photo = await photoData(file);
      const response = await fetch("/api/avatar", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photo }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save photo.");
      setPhotoVersion(Date.now()); setNotice("Profile photo updated.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not update photo."); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  }

  async function removePhoto() {
    setBusy(true); setNotice("Removing photo…");
    try {
      const response = await fetch("/api/avatar", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photo: "" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not remove photo.");
      setPhotoVersion(Date.now()); setNotice("Profile photo removed.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not remove photo."); }
    finally { setBusy(false); }
  }

  const avatarUrl = "/api/avatar?v=" + photoVersion;
  return (
    <div className={s.profileRedesign}>
      <div className={s.profileTop}>
        <div><span className={s.profileEyebrow}>CRYO ACCOUNT</span><h2>Profile</h2></div>
        <span className={s.profileGear} aria-hidden="true">⚙</span>
      </div>

      <section className={s.profileHero}>
        <div className={s.profileAvatarWrap}>
          <img className={s.profileAvatar} src={avatarUrl} alt="Profile photo" onError={e => { e.currentTarget.style.display = "none"; }} />
          <span className={s.profileAvatarFallback}>{(displayName[0] || "C").toUpperCase()}</span>
          <button className={s.profileCamera} onClick={() => fileInput.current?.click()} aria-label="Change profile photo">📷</button>
          <input ref={fileInput} hidden type="file" accept="image/*" onChange={e => uploadPhoto(e.target.files?.[0])} />
        </div>
        <div className={s.profileNameBlock}>
          <h3>{displayName} {isAdmin && <span className={s.profileVerified}>✓</span>}</h3>
          <p>@{profile?.username || "member"}</p>
          {isAdmin && <span className={s.adminPill}>♛ Admin</span>}
        </div>
      </section>

      <div className={s.profileBio}>“Chat • Connect • Stay Private” <span>💙</span></div>

      <section className={s.profileStats}>
        <div><span>♟</span><small>Member Since</small><strong>{joined}</strong></div>
        <div><span>●</span><small>Total Chats</small><strong>{totalChats}</strong></div>
        <div><span>⬟</span><small>Account Status</small><strong className={s.activeStatus}>● Active</strong></div>
      </section>

      <section className={s.fingerprintCard}>
        <span className={s.fingerprintIcon}>◎</span>
        <div><strong>Fingerprint Login</strong><small>Biometric unlock for quick access</small><em>Android biometric integration required</em></div>
        <span className={s.disabledSwitch} aria-label="Fingerprint login not enabled"><i /></span>
      </section>

      <section className={s.profileMenu}>
        <button className={s.profileMenuRow} onClick={() => setEditing(!editing)}>
          <span className={s.menuIcon}>✎</span><span><strong>Edit Profile</strong><small>Update your username and photo</small></span><b>›</b>
        </button>
        {editing && <div className={s.profileEditPanel}>
          <label>Username<input value={username} maxLength={20} onChange={e => setUsername(e.target.value)} /></label>
          <div className={s.profileEditActions}><button onClick={() => fileInput.current?.click()} disabled={busy}>Change photo</button><button onClick={removePhoto} disabled={busy}>Remove photo</button><button className={s.profileSave} onClick={saveUsername} disabled={busy}>Save</button></div>
        </div>}
        <div className={s.profileMenuRow}>
          <span className={s.menuIcon}>♧</span><span><strong>Notifications</strong><small>Manage your notification settings</small></span><NotificationSettings />
        </div>
        <button className={s.profileMenuRow} onClick={() => setSecurityOpen(!securityOpen)}>
          <span className={s.menuIcon}>♙</span><span><strong>Privacy &amp; Security</strong><small>Control your privacy and security</small></span><b>{securityOpen ? "⌄" : "›"}</b>
        </button>
        {securityOpen && <div className={s.profileSecurityPanel}>
          <strong>End-to-End Encrypted</strong><small>{isAdmin ? "Your device key fingerprint" : "Device encryption test"}</small>
          <code>{isAdmin ? (fingerprint ? fingerprint.match(/.{1,4}/g)?.join(" ") : "Preparing device identity…") : deviceVerified === null ? "Checking this device…" : deviceVerified ? "✓ Passed" : "Not verified by admin"}</code>
          {isAdmin && <><button onClick={async () => { setCryptoTest("Testing encryption on this device…"); try { const { runEncryptionSelfTest } = await import("@/lib/e2ee"); await runEncryptionSelfTest(); setCryptoTest("Encryption self-test passed on this device."); } catch (error) { setCryptoTest(error instanceof Error ? error.message : "Encryption test failed."); } }}>◇ Verify device encryption</button><button onClick={resetOwnKey}>↻ Reset my encryption key</button></>}
          {cryptoTest && <small role="status">{cryptoTest}</small>}
        </div>}
        <div className={s.profileMenuRow}><span className={s.menuIcon}>⊘</span><span><strong>Blocked Users</strong><small>Blocked-user management is not available yet</small></span><b className={s.comingSoon}>SOON</b></div>
        <div className={s.profileMenuRow}><span className={s.menuIcon}>▤</span><span><strong>Clear My Chats</strong><small>Personal chat-history controls are not available yet</small></span><b className={s.comingSoon}>SOON</b></div>
        <div className={s.profileMenuRow}><span className={s.menuIcon + " " + s.dangerIcon}>⚠</span><span><strong className={s.dangerText}>Delete Account</strong><small>Account deletion is managed by support</small></span><b className={s.comingSoon}>SOON</b></div>
      </section>

      <div className={s.encryptionBanner}><span>♙</span><div><strong>End-to-End Encrypted</strong><small>Your messages are protected with encryption</small></div><b>✓</b></div>
      {isAdmin && <button className={s.adminControlButton} onClick={() => { window.location.href = "/admin"; }}>♛ &nbsp; Admin Control Center <span>›</span></button>}
      <button className={s.signOutButton} onClick={onSignOut}>↗ Sign out of CRYO</button>
      {notice && <p className={s.profileNotice} role="status">{notice}</p>}
      {busy && <p className={s.profileNotice}>Please wait…</p>}
    </div>
  );
}
