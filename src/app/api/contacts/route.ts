import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

/** Save, change or remove (empty name) your private name for another member. */
export async function PUT(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const peerId = typeof body?.peerId === "string" ? body.peerId : "";
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!peerId || peerId === user.id || name.length > 40) {
      return NextResponse.json({ error: "Name must be 40 characters or fewer." }, { status: 400 });
    }
    const db = await getDatabase();
    const col = db.collection("contact_names");
    const key = { ownerId: user.id, peerId };
    if (!name) await col.deleteOne(key);
    else {
      if (!(await db.collection("users").findOne({ authUserId: peerId }))) {
        return NextResponse.json({ error: "Member not found." }, { status: 404 });
      }
      await col.updateOne(key, { $set: { ...key, name, updatedAt: new Date() } }, { upsert: true });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save the name." }, { status: 503 });
  }
}
