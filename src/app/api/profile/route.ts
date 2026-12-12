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

export async function GET() {
  try {
    const user = await authenticated();
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const db = await getDatabase();
    const role = isAdminUser(user.email) ? "admin" : "member";
    const fallbackUsername = String(user.user_metadata?.username || user.email!.split("@")[0]).toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || "member";
    await db.collection("users").updateOne(
      { authUserId: user.id },
      { $set: { email: user.email!.toLowerCase(), role, updatedAt: new Date() }, $setOnInsert: { authUserId: user.id, username: fallbackUsername, usernameLower: fallbackUsername, displayName: fallbackUsername, suspended: false, createdAt: new Date() } },
      { upsert: true }
    );
    const profile = await db.collection("users").findOne({ authUserId: user.id }, { projection: { _id: 0, authUserId: 0 } });
    if (profile && !profile.usernameLower && profile.username) await db.collection("users").updateOne({ authUserId: user.id }, { $set: { usernameLower: String(profile.username).toLowerCase() } });
    if (profile?.suspended) return NextResponse.json({ error: "This account has been suspended by the administrator." }, { status: 403 });
    return NextResponse.json({ profile: { ...profile, role } });
  } catch {
    return NextResponse.json({ error: "Could not load your profile. Check the database connection." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await authenticated();
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return NextResponse.json({ error: "Username must be 3–20 characters: letters, numbers or underscore." }, { status: 400 });
    const db = await getDatabase();
    const users = db.collection("users");
    await users.createIndex({ usernameLower: 1 }, { unique: true });
    const role = user.email!.toLowerCase() === ADMIN_EMAIL ? "admin" : "member";
    try {
      await users.updateOne(
        { authUserId: user.id },
        { $set: { username, usernameLower: username, displayName: username, email: user.email!.toLowerCase(), role, updatedAt: new Date() }, $setOnInsert: { authUserId: user.id, suspended: false, createdAt: new Date() } },
        { upsert: true }
      );
    } catch (e) {
      if (e && typeof e === "object" && "code" in e && e.code === 11000) return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
      throw e;
    }
    return NextResponse.json({ ok: true, username, role });
  } catch {
    return NextResponse.json({ error: "Could not save your profile." }, { status: 500 });
  }
}
