import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const db = await getDatabase();
    const activeProfile = await db.collection("users").findOne({
      authUserId: user.id,
      suspended: { $ne: true },
    });
    if (!activeProfile) {
      return NextResponse.json({ error: "Active member profile required." }, { status: 403 });
    }

    const q = new URL(request.url).searchParams.get("q")?.trim().toLowerCase() || "";
    if (q.length < 2) return NextResponse.json({ users: [] });

    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const users = await db.collection("users").find(
      {
        usernameLower: { $regex: "^" + safe },
        authUserId: { $ne: user.id },
        suspended: { $ne: true },
      },
      { projection: { _id: 0, authUserId: 1, username: 1, displayName: 1, avatarDataUrl: 1 } },
    ).limit(15).toArray();

    const saved = await db.collection("contact_names").find({ ownerId: user.id }).toArray();
    const names = new Map(saved.map(n => [n.peerId, n.name]));
    return NextResponse.json({ users: users.map(p => ({ ...p, nickname: names.get(p.authUserId) })) });
  } catch (error) {
    console.error("[CRYO users/search] failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "User search is temporarily unavailable." }, { status: 503 });
  }
}
