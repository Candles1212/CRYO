import { NextResponse } from "next/server";
import { ObjectId, type Db } from "mongodb";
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
  const me = await db.collection("users").findOne({ authUserId: user.id, suspended: { $ne: true } });
  return me ? { id: user.id, name: String(me.username), db } : null;
}

function validEncryptedPayload(input: unknown): boolean {
  if (!input || typeof input !== "object") return false;
  const value = input as Record<string, unknown>;
  if (value.version !== 1 || typeof value.messageId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(value.messageId) ||
      typeof value.nonce !== "string" || value.nonce.length !== 16 ||
      typeof value.ciphertext !== "string" || value.ciphertext.length < 23 || value.ciphertext.length > 24000 ||
      typeof value.senderKeyId !== "string" || value.senderKeyId.length !== 43 ||
      typeof value.recipientKeyId !== "string" || value.recipientKeyId.length !== 43 ||
      !value.envelopes || typeof value.envelopes !== "object") return false;
  return Object.values(value.envelopes as Record<string, unknown>).every((candidate: unknown) => {
    if (!candidate || typeof candidate !== "object") return false;
    const entry = candidate as Record<string, unknown>;
    const ephemeral = entry.ephemeralPublicKey;
    if (!ephemeral || typeof ephemeral !== "object") return false;
    const publicKey = ephemeral as Record<string, unknown>;
    return publicKey.kty === "EC" && publicKey.crv === "P-256" &&
      typeof publicKey.x === "string" && /^[A-Za-z0-9_-]{43}$/.test(publicKey.x) &&
      typeof publicKey.y === "string" && /^[A-Za-z0-9_-]{43}$/.test(publicKey.y) &&
      typeof entry.salt === "string" && entry.salt.length === 22 &&
      typeof entry.nonce === "string" && entry.nonce.length === 16 &&
      typeof entry.wrappedKey === "string" && entry.wrappedKey.length >= 60 && entry.wrappedKey.length <= 128 &&
      typeof entry.recipientKeyId === "string" && entry.recipientKeyId.length === 43;
  });
}

type EncryptedKeyReferences = { senderKeyId: string; recipientKeyId: string; envelopes: Record<string, { recipientKeyId: string }> };

async function validateParticipantsKeys(db: Db, senderId: string, recipientId: string, encrypted: EncryptedKeyReferences) {
  const [senderKey, recipientKey] = await Promise.all([
    db.collection("e2ee_keys").findOne({ userId: senderId }),
    db.collection("e2ee_keys").findOne({ userId: recipientId }),
  ]);
  return Boolean(
    senderKey && recipientKey &&
    senderKey.keyId === encrypted.senderKeyId &&
    recipientKey.keyId === encrypted.recipientKeyId &&
    encrypted.envelopes?.[senderId]?.recipientKeyId === senderKey.keyId &&
    encrypted.envelopes?.[recipientId]?.recipientKeyId === recipientKey.keyId
  );
}

export async function GET(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const peer = new URL(request.url).searchParams.get("with") || "";
    if (!peer || peer === ctx.id) return fail("Select a valid member.", 400);
    const peerProfile = await ctx.db.collection("users").findOne({ authUserId: peer, suspended: { $ne: true } });
    if (!peerProfile) return fail("Member not found.", 404);
    const blocked = await ctx.db.collection("blocked_users").findOne({ $or: [{ ownerId: ctx.id, blockedUserId: peer }, { ownerId: peer, blockedUserId: ctx.id }] });
    if (blocked) return fail("Messaging is unavailable because one of these accounts has blocked the other.", 403);

    const col = ctx.db.collection("messages");
    await col.updateMany(
      { senderId: peer, recipientId: ctx.id, readAt: { $exists: false }, deleted: { $ne: true } },
      { $set: { readAt: new Date() } },
    );
    const list = await col.find({ participants: { $all: [ctx.id, peer] }, hiddenFor: { $ne: ctx.id }, $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }] })
      .sort({ createdAt: -1 }).limit(300).toArray();

    return NextResponse.json({
      me: ctx.id,
      messages: list.reverse().map(m => ({
        id: String(m._id),
        senderId: m.senderId,
        text: m.encrypted ? "" : (m.text || ""),
        encrypted: m.encrypted || null,
        replyTo: m.replyTo || "",
        createdAt: m.createdAt,
        read: Boolean(m.readAt),
        edited: Boolean(m.editedAt),
        deleted: Boolean(m.deleted),
        replyText: m.encrypted ? "" : (m.replyText || ""),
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
    const encrypted = body?.encrypted;
    if (!to || to === ctx.id || !validEncryptedPayload(encrypted)) {
      return fail("A valid encrypted message and recipient are required.", 400);
    }
    if (await ctx.db.collection("blocked_users").findOne({ $or: [{ ownerId: ctx.id, blockedUserId: to }, { ownerId: to, blockedUserId: ctx.id }] })) return fail("Message not sent. One of these accounts has blocked the other.", 403);
    if (!(await ctx.db.collection("users").findOne({ authUserId: to, suspended: { $ne: true } }))) {
      return fail("Member not found.", 404);
    }
    if (!await validateParticipantsKeys(ctx.db, ctx.id, to, encrypted)) {
      return fail("Encryption keys changed or are not registered. Refresh the chat and try again.", 409);
    }

    const col = ctx.db.collection("messages");
    let replyTo = "";
    if (typeof body.replyTo === "string" && ObjectId.isValid(body.replyTo)) {
      const original = await col.findOne({
        _id: new ObjectId(body.replyTo),
        participants: { $all: [ctx.id, to] },
        deleted: { $ne: true },
        $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }],
      });
      if (original) replyTo = String(original._id);
    }
    const now = new Date();
    const retention = await ctx.db.collection("app_settings").findOne({ _id: "messageRetention" as never });
    const retentionSeconds = Number(retention?.durationSeconds || 0);
    const expiresAt = retentionSeconds > 0 ? new Date(now.getTime() + retentionSeconds * 1000) : undefined;
    await col.insertOne({
      senderId: ctx.id,
      recipientId: to,
      participants: [ctx.id, to],
      encrypted,
      replyTo,
      createdAt: now,
      ...(expiresAt ? { expiresAt } : {}),
    });
    await notify(ctx.db, to, { title: "CRYO", body: "New encrypted message", tag: ctx.id }).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[CRYO chat] POST failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Encrypted message could not be sent. Please try again.", 503);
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
    const mine = await col.findOne({ _id, senderId: ctx.id, deleted: { $ne: true } });
    let matched = 0;

    if (body.action === "edit") {
      if (!mine) return fail("Action not allowed.", 403);
      const encrypted = body.encrypted;
      const recipientId = String(mine.recipientId || (mine.participants || []).find((id: string) => id !== ctx.id) || "");
      if (!validEncryptedPayload(encrypted) || !recipientId ||
          !await validateParticipantsKeys(ctx.db, ctx.id, recipientId, encrypted)) {
        return fail("A valid encrypted edit and current encryption keys are required.", 409);
      }
      matched = (await col.updateOne(
        { _id, senderId: ctx.id, deleted: { $ne: true } },
        { $set: { encrypted, editedAt: new Date() }, $unset: { text: "", replyText: "" } },
      )).matchedCount;
    } else if (body.action === "delete") {
      matched = (await col.updateOne(mine ? { _id, senderId: ctx.id, deleted: { $ne: true } } : { _id, participants: ctx.id, deleted: { $ne: true } }, {
        $set: { text: "", replyText: "", encrypted: null, deleted: true },
        $unset: { reactions: "", replyTo: "" },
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

/** Clear this member's own copy of the chat. The other member keeps theirs; once both clear, the messages are erased. */
export async function DELETE(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const peer = new URL(request.url).searchParams.get("with") || "";
    if (!peer || peer === ctx.id) return fail("Select a valid member.", 400);
    const col = ctx.db.collection("messages");
    await col.updateMany({ participants: { $all: [ctx.id, peer] } }, { $addToSet: { hiddenFor: ctx.id } });
    await col.deleteMany({ participants: { $all: [ctx.id, peer] }, hiddenFor: { $all: [ctx.id, peer] } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[CRYO chat] DELETE failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Could not clear the chat. Please try again.", 503);
  }
}
