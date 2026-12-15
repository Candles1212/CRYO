import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

/** Admin only: forget a member's public key so their browser can register a new one. */
export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || (user?.email || "").trim().toLowerCase() !== "ahmedcottage@gmail.com") {
      return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    }
    const userId = new URL(request.url).searchParams.get("userId");
    if (!userId) return NextResponse.json({ error: "Member is required." }, { status: 400 });
    const db = await getDatabase();
    const result = await db.collection("e2ee_keys").deleteOne({ userId });
    await db.collection("e2ee_device_tests").deleteMany({ userId });
    await db.collection("admin_activity").insertOne({ actor: user!.email, action: "member.key_reset", target: userId, createdAt: new Date() });
    return NextResponse.json({ removed: result.deletedCount });
  } catch {
    return NextResponse.json({ error: "Could not reset the key." }, { status: 503 });
  }
}
