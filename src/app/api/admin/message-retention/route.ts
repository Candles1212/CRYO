import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
const ADMIN_EMAIL = "ahmedcottage@gmail.com";

async function adminContext() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || user?.email?.trim().toLowerCase() !== ADMIN_EMAIL) return null;
  return { db: await getDatabase(), actor: user.email };
}

export async function GET() {
  try {
    const ctx = await adminContext();
    if (!ctx) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const setting = await ctx.db.collection("app_settings").findOne({ _id: "messageRetention" as never });
    return NextResponse.json({ durationSeconds: Number(setting?.durationSeconds || 0) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load message retention setting." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const ctx = await adminContext();
    if (!ctx) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const body = await request.json().catch(() => null);
    const durationSeconds = Number(body?.durationSeconds);
    if (!Number.isInteger(durationSeconds) || durationSeconds < 0 || (durationSeconds !== 0 && (durationSeconds < 60 || durationSeconds > 31536000))) {
      return NextResponse.json({ error: "Choose 0 to disable expiry, or a whole number from 60 seconds to 365 days." }, { status: 400 });
    }
    const now = new Date();
    const messages = ctx.db.collection("messages");
    await messages.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "message_expiry_ttl" });
    await ctx.db.collection("app_settings").updateOne(
      { _id: "messageRetention" as never },
      { $set: { durationSeconds, updatedAt: now, updatedBy: ctx.actor } },
      { upsert: true },
    );
    if (durationSeconds > 0) {
      await messages.updateMany({}, [{
        $set: { expiresAt: { $add: [{ $ifNull: ["$createdAt", now] }, durationSeconds * 1000] } },
      }]);
    } else {
      await messages.updateMany({ expiresAt: { $exists: true } }, { $unset: { expiresAt: "" } });
    }
    await ctx.db.collection("admin_activity").insertOne({
      actor: ctx.actor,
      action: durationSeconds > 0 ? "messages.retention.updated" : "messages.retention.disabled",
      target: "all_messages",
      details: durationSeconds > 0 ? `Expiry after ${durationSeconds} seconds; existing and future messages` : "Automatic expiry disabled for all messages",
      createdAt: now,
    });
    return NextResponse.json({ ok: true, durationSeconds });
  } catch (error) {
    console.error("[CRYO message retention]", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Could not update message retention. Check MongoDB availability." }, { status: 503 });
  }
}
