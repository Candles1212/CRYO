import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime = "nodejs";
async function context() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  const db = await getDatabase();
  const profile = await db.collection("users").findOne({ authUserId: user.id });
  if (!profile || profile.suspended) return null;
  return { user, db };
}
export async function GET(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return NextResponse.json({ error: "Active sign-in required." }, { status: 401 });
    const peerId = new URL(request.url).searchParams.get("with") || "";
    if (!peerId || peerId === ctx.user.id) return NextResponse.json({ error: "Select a member." }, { status: 400 });
    const messages = await ctx.db.collection("messages").find(
      { participants: { $all: [ctx.user.id, peerId] } },
      { projection: { _id: 1, senderId: 1, text: 1, createdAt: 1 } }
    ).sort({ createdAt: 1 }).limit(300).toArray();
    return NextResponse.json({ messages: messages.map(m => ({ id: String(m._id), senderId: m.senderId, text: m.text, createdAt: m.createdAt })) });
  } catch { return NextResponse.json({ error: "Could not load messages." }, { status: 500 }); }
}
export async function POST(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return NextResponse.json({ error: "Active sign-in required." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const recipientId = typeof body?.recipientId === "string" ? body.recipientId : "";
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!recipientId || recipientId === ctx.user.id || !text || text.length > 4000) return NextResponse.json({ error: "Enter a message up to 4,000 characters." }, { status: 400 });
    const recipient = await ctx.db.collection("users").findOne({ authUserId: recipientId, suspended: { $ne: true } });
    if (!recipient) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    await ctx.db.collection("messages").insertOne({ senderId: ctx.user.id, recipientId, participants: [ctx.user.id, recipientId], text, createdAt: new Date() });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Message could not be sent." }, { status: 500 }); }
}
