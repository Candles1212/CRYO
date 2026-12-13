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
  return { db: await getDatabase(), actor: user!.email! };
}
export async function GET() {
  try {
    const context = await dbForAdmin();
    if (!context) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const users = await context.db.collection("users").find({}, { projection: { _id: 0, authUserId: 1, username: 1, email: 1, role: 1, suspended: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(500).toArray();
    return NextResponse.json({ users });
  } catch { return NextResponse.json({ error: "Could not load members." }, { status: 500 }); }
}
export async function PATCH(request: Request) {
  try {
    const context = await dbForAdmin();
    if (!context) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const body = await request.json().catch(() => null);
    const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
    if (!userId || typeof body?.suspended !== "boolean") return NextResponse.json({ error: "A member ID and valid status are required." }, { status: 400 });
    const users = context.db.collection("users");
    const target = await users.findOne({ authUserId: userId });
    if (!target || isAdminEmail(target.email) || target.role === "admin") return NextResponse.json({ error: "Member not found or protected." }, { status: 404 });
    const suspended = body.suspended;
    const result = await users.updateOne({ authUserId: userId, role: { $ne: "admin" } }, { $set: { suspended, role: "member", updatedAt: new Date() } });
    if (!result.matchedCount) return NextResponse.json({ error: "Member was not updated." }, { status: 409 });
    await context.db.collection("admin_activity").insertOne({
      actor: context.actor,
      action: suspended ? "member.suspended" : "member.restored",
      target: userId,
      details: String(target.username || target.email || "member"),
      createdAt: new Date(),
    });
    return NextResponse.json({ ok: true, suspended });
  } catch { return NextResponse.json({ error: "Could not update member." }, { status: 500 }); }
}
