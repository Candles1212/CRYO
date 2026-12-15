import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

const ADMIN_EMAIL = "ahmedcottage@gmail.com";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function session() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  const db = await getDatabase();
  const profile = await db.collection("users").findOne({ authUserId: user.id, suspended: { $ne: true } });
  if (!profile) return null;
  return { user, db, isAdmin: (user.email || "").trim().toLowerCase() === ADMIN_EMAIL };
}

/** A member's own device reports pass/fail only; reports must match its currently registered public key. */
export async function POST(request: Request) {
  try {
    const ctx = await session();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const body = await request.json().catch(() => null);
    const deviceId = typeof body?.deviceId === "string" ? body.deviceId : "";
    const keyId = typeof body?.keyId === "string" ? body.keyId : "";
    if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceId) || typeof body?.passed !== "boolean" || !/^[A-Za-z0-9_-]{43}$/.test(keyId)) {
      return fail("Invalid device report.", 400);
    }
    const currentKey = await ctx.db.collection("e2ee_keys").findOne(
      { userId: ctx.user.id },
      { projection: { _id: 0, keyId: 1 } },
    );
    if (!currentKey || currentKey.keyId !== keyId) return fail("Device test does not match the current encryption key.", 409);

    const label = typeof body.label === "string" ? body.label.slice(0, 80) : "Unknown device";
    const detail = body.passed ? "" : (typeof body.error === "string" ? body.error.slice(0, 120) : "");
    const tests = ctx.db.collection("e2ee_device_tests");
    await tests.createIndex({ userId: 1, deviceId: 1 }, { unique: true });
    await tests.updateOne(
      { userId: ctx.user.id, deviceId },
      { $set: { passed: body.passed, label, detail, keyId, testedAt: new Date() }, $setOnInsert: { firstSeenAt: new Date() } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch {
    return fail("Could not save the device test.", 503);
  }
}

/** Admin only: every reported device test, with member usernames. */
export async function GET() {
  try {
    const ctx = await session();
    if (!ctx) return fail("Active member sign-in required.", 403);
    if (!ctx.isAdmin) return fail("Admin access required.", 403);
    const rows = await ctx.db.collection("e2ee_device_tests").find({}, { projection: { _id: 0 } }).sort({ testedAt: -1 }).limit(1000).toArray();
    const ids = Array.from(new Set(rows.map((row) => String(row.userId))));
    const users = await ctx.db.collection("users").find({ authUserId: { $in: ids } }, { projection: { _id: 0, authUserId: 1, username: 1 } }).toArray();
    const names = new Map<string, string>(users.map((u) => [String(u.authUserId), String(u.username)]));
    return NextResponse.json({
      devices: rows.map((row) => ({
        userId: String(row.userId),
        username: names.get(String(row.userId)) || "unknown",
        deviceId: String(row.deviceId).slice(0, 8),
        label: String(row.label || "Unknown device"),
        passed: row.passed === true,
        detail: String(row.detail || ""),
        testedAt: row.testedAt instanceof Date ? row.testedAt.toISOString() : undefined,
      })),
    });
  } catch {
    return fail("Could not load device tests.", 503);
  }
}
