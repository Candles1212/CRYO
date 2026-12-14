import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = await request.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (token.length < 100 || token.length > 4096 || !/^[A-Za-z0-9:_-]+$/.test(token)) {
      return NextResponse.json({ error: "Invalid notification token." }, { status: 400 });
    }

    const db = await getDatabase();
    const member = await db.collection("users").findOne(
      { authUserId: user.id, suspended: { $ne: true } },
      { projection: { _id: 1 } },
    );
    if (!member) return NextResponse.json({ error: "Active member sign-in required." }, { status: 403 });

    await db.collection("fcm_tokens").updateOne(
      { token },
      { $set: { token, userId: user.id, platform: "android", updatedAt: new Date() } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not register this device for notifications." }, { status: 500 });
  }
}
