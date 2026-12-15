import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
const ADMIN_EMAIL = "ahmedcottage@gmail.com";
const isAdminUser = (email?: string | null) => (email || "").trim().toLowerCase() === ADMIN_EMAIL;

async function authenticated() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email) return null;
  return data.user;
}

function logDatabaseError(context: string, error: unknown) {
  const err = error as { name?: string; code?: string | number; message?: string };
  // Never log connection strings, credentials, tokens, or full error objects.
  console.error("[CRYO database]", {
    context,
    name: err?.name || "UnknownError",
    code: err?.code || "NO_CODE",
    message: (err?.message || "Unknown database error").slice(0, 240),
  });
}

export async function GET() {
  try {
    const user = await authenticated();
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const db = await getDatabase();
    const role = isAdminUser(user.email) ? "admin" : "member";
    const fallbackUsername = String(user.user_metadata?.username || user.email!.split("@")[0]).toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || "member";
    // Another member may already own this default name (e.g. same email prefix on another domain).
    const taken = await db.collection("users").findOne({ usernameLower: fallbackUsername, authUserId: { $ne: user.id } });
    const newUsername = taken ? `${fallbackUsername.slice(0, 13)}_${user.id.slice(0, 6)}` : fallbackUsername;
    await db.collection("users").updateOne(
      { authUserId: user.id },
      { $set: { email: user.email!.toLowerCase(), role, updatedAt: new Date() }, $setOnInsert: { authUserId: user.id, username: newUsername, usernameLower: newUsername, displayName: newUsername, suspended: false, createdAt: new Date() } },
      { upsert: true }
    );
    const profile = await db.collection("users").findOne({ authUserId: user.id }, { projection: { _id: 0, authUserId: 1, username: 1, email: 1, role: 1, avatarDataUrl: 1, suspended: 1 } });
    if (profile && !profile.usernameLower && profile.username) await db.collection("users").updateOne({ authUserId: user.id }, { $set: { usernameLower: String(profile.username).toLowerCase() } });
    if (profile?.suspended) return NextResponse.json({ error: "This account has been suspended by the administrator." }, { status: 403 });
    return NextResponse.json({ profile: { ...profile, role } });
  } catch (error) {
    logDatabaseError("profile GET", error);
    return NextResponse.json({ error: "Your Supabase sign-in succeeded, but CRYO could not reach its MongoDB database. Check the CRYO database connection settings." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await authenticated();
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return NextResponse.json({ error: "Username must be 3–20 characters: letters, numbers or underscore." }, { status: 400 });
    const avatarDataUrl = body?.avatarDataUrl;
    if (avatarDataUrl !== undefined && avatarDataUrl !== null && (typeof avatarDataUrl !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(avatarDataUrl) || avatarDataUrl.length > 450000)) {
      return NextResponse.json({ error: "Profile photo must be a JPG, PNG or WebP image under 300 KB." }, { status: 400 });
    }
    const db = await getDatabase();
    const users = db.collection("users");
    await users.createIndex({ usernameLower: 1 }, { unique: true });
    const role = isAdminUser(user.email) ? "admin" : "member";
    try {
      await users.updateOne(
        { authUserId: user.id },
        { $set: { username, usernameLower: username, displayName: username, email: user.email!.toLowerCase(), role, updatedAt: new Date(), ...(avatarDataUrl !== undefined ? { avatarDataUrl: avatarDataUrl || null } : {}) }, $setOnInsert: { authUserId: user.id, suspended: false, createdAt: new Date() } },
        { upsert: true }
      );
    } catch (e) {
      if (e && typeof e === "object" && "code" in e && e.code === 11000) return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
      throw e;
    }
    return NextResponse.json({ ok: true, username, role, avatarDataUrl: avatarDataUrl === undefined ? undefined : avatarDataUrl });
  } catch (error) {
    logDatabaseError("profile POST", error);
    return NextResponse.json({ error: "Could not save your profile because the database connection failed." }, { status: 503 });
  }
}
