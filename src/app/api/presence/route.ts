import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime = "nodejs";

async function context() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? { id: user.id, db: await getDatabase() } : null;
}

export async function GET(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const users = ctx.db.collection("users");
    await users.updateOne({ authUserId: ctx.id }, { $set: { lastSeen: new Date() } });
    const counts = await ctx.db.collection("messages").aggregate([
      { $match: { recipientId: ctx.id, readAt: { $exists: false }, deleted: { $ne: true } } },
      { $group: { _id: "$senderId", n: { $sum: 1 } } },
    ]).toArray();
    const peerId = new URL(request.url).searchParams.get("with");
    const peer = peerId ? await users.findOne({ authUserId: peerId }) : null;
    const age = (d?: Date) => (d ? Date.now() - d.getTime() : Infinity);
    return NextResponse.json({
      unread: Object.fromEntries(counts.map(c => [c._id, c.n])),
      online: age(peer?.lastSeen) < 15000,
      lastSeen: peer?.lastSeen || null,
      typing: peer?.typingTo === ctx.id && age(peer?.typingAt) < 5000,
    });
  } catch { return NextResponse.json({ error: "Status unavailable." }, { status: 500 }); }
}

export async function POST(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const body = await request.json().catch(() => null);
    if (typeof body?.to === "string") await ctx.db.collection("users").updateOne({ authUserId: ctx.id }, { $set: { typingTo: body.to, typingAt: new Date() } });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Status unavailable." }, { status: 500 }); }
}
