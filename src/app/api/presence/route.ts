import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function context() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  const db = await getDatabase();
  const profile = await db.collection("users").findOne({
    authUserId: user.id,
    suspended: { $ne: true },
  });
  return profile ? { id: user.id, db } : null;
}

export async function GET(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const users = ctx.db.collection("users");
    await users.updateOne({ authUserId: ctx.id }, { $set: { lastSeen: new Date() } });

    const counts = await ctx.db.collection("messages").aggregate([
      { $match: { recipientId: ctx.id, readAt: { $exists: false }, deleted: { $ne: true } } },
      { $group: { _id: "$senderId", n: { $sum: 1 } } },
    ]).toArray();

    const peerId = new URL(request.url).searchParams.get("with");
    const peer = peerId && peerId !== ctx.id
      ? await users.findOne({ authUserId: peerId, suspended: { $ne: true } })
      : null;
    const age = (d?: Date) => d ? Date.now() - new Date(d).getTime() : Infinity;

    return NextResponse.json({
      unread: Object.fromEntries(counts.map(c => [c._id, c.n])),
      online: Boolean(peer && age(peer.lastSeen) < 15000),
      lastSeen: peer?.lastSeen || null,
      typing: Boolean(peer && peer.typingTo === ctx.id && age(peer.typingAt) < 5000),
    });
  } catch (error) {
    console.error("[CRYO presence] GET failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Status unavailable. Please try again.", 503);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const body = await request.json().catch(() => null);
    const peerId = typeof body?.to === "string" ? body.to : "";
    if (!peerId || peerId === ctx.id) return fail("Select a valid member.", 400);

    const peer = await ctx.db.collection("users").findOne({
      authUserId: peerId,
      suspended: { $ne: true },
    });
    if (!peer) return fail("Member not found.", 404);

    await ctx.db.collection("users").updateOne(
      { authUserId: ctx.id, suspended: { $ne: true } },
      { $set: { typingTo: peerId, typingAt: new Date() } },
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[CRYO presence] POST failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Status unavailable. Please try again.", 503);
  }
}
