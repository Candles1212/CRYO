import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
import { notify } from "@/lib/push";
export const runtime = "nodejs";

const EMOJIS = ["👍", "❤️", "😂", "😮", "😢"];
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function context() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  const db = await getDatabase();
  const me = await db.collection("users").findOne({
    authUserId: user.id,
    suspended: { $ne: true },
  });
  return me ? { id: user.id, name: String(me.username), db } : null;
}

export async function GET(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const peer = new URL(request.url).searchParams.get("with") || "";
    if (!peer || peer === ctx.id) return fail("Select a valid member.", 400);

    const peerProfile = await ctx.db.collection("users").findOne({
      authUserId: peer,
      suspended: { $ne: true },
    });
    if (!peerProfile) return fail("Member not found.", 404);

    const col = ctx.db.collection("messages");
    await col.updateMany(
      { senderId: peer, recipientId: ctx.id, readAt: { $exists: false }, deleted: { $ne: true } },
      { $set: { readAt: new Date() } },
    );
    const list = await col.find({ participants: { $all: [ctx.id, peer] } })
      .sort({ createdAt: -1 }).limit(300).toArray();

    return NextResponse.json({
      me: ctx.id,
      messages: list.reverse().map(m => ({
        id: String(m._id),
        senderId: m.senderId,
        text: m.text,
        createdAt: m.createdAt,
        read: Boolean(m.readAt),
        edited: Boolean(m.editedAt),
        deleted: Boolean(m.deleted),
        replyText: m.replyText || "",
        reactions: Object.values(m.reactions || {}),
      })),
    });
  } catch (error) {
    console.error("[CRYO chat] GET failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Could not load messages. Please try again.", 503);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const body = await request.json().catch(() => null);
    const to = typeof body?.to === "string" ? body.to : "";
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!to || to === ctx.id || !text || text.length > 4000) {
      return fail("Enter a message up to 4,000 characters and select a member.", 400);
    }
    if (!(await ctx.db.collection("users").findOne({ authUserId: to, suspended: { $ne: true } }))) {
      return fail("Member not found.", 404);
    }

    const col = ctx.db.collection("messages");
    let replyText = "";
    if (typeof body.replyTo === "string" && ObjectId.isValid(body.replyTo)) {
      const original = await col.findOne({
        _id: new ObjectId(body.replyTo),
        participants: { $all: [ctx.id, to] },
        deleted: { $ne: true },
      });
      replyText = String(original?.text || "").slice(0, 100);
    }
    await col.insertOne({
      senderId: ctx.id,
      recipientId: to,
      participants: [ctx.id, to],
      text,
      replyText,
      createdAt: new Date(),
    });
    // A push failure must never undo a message already stored in MongoDB.
    await notify(ctx.db, to, { title: `@${ctx.name}`, body: "New message on CRYO", tag: ctx.id }).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[CRYO chat] POST failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Message could not be sent. Please try again.", 503);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== "string" || !ObjectId.isValid(body.id)) return fail("Invalid message.", 400);

    const col = ctx.db.collection("messages");
    const _id = new ObjectId(body.id);
    const mine = { _id, senderId: ctx.id, deleted: { $ne: true } };
    let matched = 0;
    if (body.action === "edit") {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > 4000) return fail("Enter a message up to 4,000 characters.", 400);
      matched = (await col.updateOne(mine, { $set: { text, editedAt: new Date() } })).matchedCount;
    } else if (body.action === "delete") {
      matched = (await col.updateOne(mine, {
        $set: { text: "", replyText: "", deleted: true },
        $unset: { reactions: "" },
      })).matchedCount;
    } else if (body.action === "react" && EMOJIS.includes(body.emoji)) {
      matched = (await col.updateOne(
        { _id, participants: ctx.id, deleted: { $ne: true } },
        { $set: { [`reactions.${ctx.id}`]: body.emoji } },
      )).matchedCount;
    } else {
      return fail("Unsupported message action.", 400);
    }
    return matched ? NextResponse.json({ ok: true }) : fail("Action not allowed.", 403);
  } catch (error) {
    console.error("[CRYO chat] PATCH failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Message action failed. Please try again.", 503);
  }
}
