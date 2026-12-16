import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
const ADMIN_EMAIL = "ahmedcottage@gmail.com";

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || user?.email?.trim().toLowerCase() !== ADMIN_EMAIL) {
      return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    }
    const userId = new URL(request.url).searchParams.get("userId")?.trim() || "";
    if (!userId) return NextResponse.json({ error: "A member ID is required." }, { status: 400 });
    const db = await getDatabase();
    const target = await db.collection("users").findOne({ authUserId: userId });
    if (!target || target.email?.trim().toLowerCase() === ADMIN_EMAIL || target.role === "admin") {
      return NextResponse.json({ error: "Member not found or protected." }, { status: 404 });
    }
    const result = await db.collection("messages").deleteMany({
      $or: [{ participants: userId }, { senderId: userId }, { recipientId: userId }],
    });
    await db.collection("admin_activity").insertOne({
      actor: user.email,
      action: "member.chats.cleared",
      target: userId,
      details: `Deleted ${result.deletedCount} message records for ${String(target.username || target.email || "member")}; account and encryption keys preserved`,
      createdAt: new Date(),
    });
    return NextResponse.json({ ok: true, deletedCount: result.deletedCount });
  } catch (error) {
    console.error("[CRYO admin clear chats]", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Could not clear member chats." }, { status: 503 });
  }
}
