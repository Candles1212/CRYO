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
    if (!token || token.length > 4096) {
      return NextResponse.json({ error: "A valid notification token is required." }, { status: 400 });
    }

    const db = await getDatabase();
    await db.collection("push_tokens").updateOne(
      { token },
      {
        $set: { userId: user.id, token, platform: "web", updatedAt: new Date() },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save this device. Please try again." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = await request.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!token) return NextResponse.json({ error: "A notification token is required." }, { status: 400 });

    const db = await getDatabase();
    await db.collection("push_tokens").deleteOne({ userId: user.id, token });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not remove this device." }, { status: 500 });
  }
}
