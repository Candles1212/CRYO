import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const q = new URL(request.url).searchParams.get("q")?.trim().toLowerCase() || "";
    if (q.length < 2) return NextResponse.json({ users: [] });
    const db = await getDatabase();
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const users = await db.collection("users").find(
      { usernameLower: { $regex: "^" + safe }, authUserId: { $ne: user.id }, suspended: { $ne: true } },
      { projection: { _id: 0, authUserId: 1, username: 1, displayName: 1 } }
    ).limit(15).toArray();
    return NextResponse.json({ users });
  } catch { return NextResponse.json({ error: "User search is unavailable." }, { status: 500 }); }
}
