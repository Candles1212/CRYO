import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime = "nodejs";
const ADMIN_EMAIL = "ahmedcottage@gmail.com";
const isAdminEmail = (email?: string | null) => (email || "").trim().toLowerCase() === ADMIN_EMAIL;
async function dbForAdmin() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !isAdminEmail(user?.email)) return null;
  return getDatabase();
}
export async function GET() {
  try {
    const db = await dbForAdmin();
    if (!db) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const users = await db.collection("users").find({}, { projection: { _id: 0, authUserId: 1, username: 1, email: 1, role: 1, suspended: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(500).toArray();
    return NextResponse.json({ users });
  } catch { return NextResponse.json({ error: "Could not load members." }, { status: 500 }); }
}
export async function PATCH(request: Request) {
  try {
    const db = await dbForAdmin();
    if (!db) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const body = await request.json().catch(() => null);
    const userId = typeof body?.userId === "string" ? body.userId : "";
    if (!userId) return NextResponse.json({ error: "Member ID required." }, { status: 400 });
    const target = await db.collection("users").findOne({ authUserId: userId });
    if (!target || isAdminEmail(target.email)) return NextResponse.json({ error: "Member not found or protected." }, { status: 404 });
    await db.collection("users").updateOne({ authUserId: userId }, { $set: { suspended: body?.suspended === true, role: "member", updatedAt: new Date() } });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Could not update member." }, { status: 500 }); }
}
