import { NextResponse } from "next/server";
import { Binary, ObjectId } from "mongodb";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

const ADMIN_EMAIL = "ahmedcottage@gmail.com";
const MAX_BYTES = 4 * 1024 * 1024; // Vercel request bodies are capped at about 4.5 MB
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function context() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  const db = await getDatabase();
  const me = await db.collection("users").findOne({ authUserId: user.id, suspended: { $ne: true } });
  if (!me) return null;
  return { db, id: user.id, admin: user.email?.trim().toLowerCase() === ADMIN_EMAIL };
}

/** Upload a file that the sender's device has already encrypted: POST ?to=<id>&kind=file|voice */
export async function POST(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const params = new URL(request.url).searchParams;
    const to = params.get("to") || "";
    const kind = params.get("kind") === "voice" ? "voice" : "file";
    if (!to || to === ctx.id) return fail("Select a valid member.", 400);
    if (!(await ctx.db.collection("users").findOne({ authUserId: to, suspended: { $ne: true } }))) return fail("Member not found.", 404);
    if (await ctx.db.collection("blocked_users").findOne({ $or: [{ ownerId: ctx.id, blockedUserId: to }, { ownerId: to, blockedUserId: ctx.id }] })) return fail("One of these accounts has blocked the other.", 403);
    const settings = await ctx.db.collection("app_settings").findOne({ _id: "media" as never });
    if (settings?.[kind] === false) return fail("The admin has turned this off.", 403);
    if (Number(request.headers.get("content-length") || 0) > MAX_BYTES) return fail("File must be under 4 MB.", 413);
    const data = Buffer.from(await request.arrayBuffer());
    if (!data.length || data.length > MAX_BYTES) return fail("File must be under 4 MB.", 413);
    const retention = await ctx.db.collection("app_settings").findOne({ _id: "messageRetention" as never });
    const seconds = Number(retention?.durationSeconds || 0);
    const col = ctx.db.collection("media");
    if (seconds > 0) await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    const result = await col.insertOne({
      senderId: ctx.id, recipientId: to, participants: [ctx.id, to], kind,
      data: new Binary(data), createdAt: new Date(),
      ...(seconds > 0 ? { expiresAt: new Date(Date.now() + seconds * 1000) } : {}),
    });
    return NextResponse.json({ id: String(result.insertedId) });
  } catch {
    return fail("Upload failed. Please try again.", 503);
  }
}

/** Download the encrypted bytes. Only the two people in the chat can fetch them. */
export async function GET(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!ObjectId.isValid(id)) return fail("Invalid file.", 400);
    const file = await ctx.db.collection("media").findOne({ _id: new ObjectId(id), participants: ctx.id });
    if (!file) return fail("File not found.", 404);
    return new NextResponse(new Uint8Array((file.data as Binary).buffer), {
      headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store" },
    });
  } catch {
    return fail("Download failed. Please try again.", 503);
  }
}

/** Admin switch: { "file": boolean, "voice": boolean } */
export async function PUT(request: Request) {
  try {
    const ctx = await context();
    if (!ctx?.admin) return fail("Admin access required.", 403);
    const body = await request.json().catch(() => null);
    if (typeof body?.file !== "boolean" || typeof body?.voice !== "boolean") return fail("Send file and voice as true or false.", 400);
    await ctx.db.collection("app_settings").updateOne(
      { _id: "media" as never },
      { $set: { file: body.file, voice: body.voice, updatedAt: new Date() } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch {
    return fail("Could not save the setting.", 503);
  }
}
