import { createHash } from "node:crypto";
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
  const isAdmin = (user.email || "").trim().toLowerCase() === "ahmedcottage@gmail.com";
  return profile ? { userId: user.id, db, isAdmin } : null;
}

function validPublicKey(value: unknown): value is JsonWebKey {
  if (!value || typeof value !== "object") return false;
  const key = value as JsonWebKey;
  return key.kty === "EC" && key.crv === "P-256" &&
    typeof key.x === "string" && /^[A-Za-z0-9_-]{43}$/.test(key.x) &&
    typeof key.y === "string" && /^[A-Za-z0-9_-]{43}$/.test(key.y) &&
    key.d === undefined;
}

function fingerprint(key: JsonWebKey) {
  const canonical = JSON.stringify({ crv: key.crv, kty: key.kty, x: key.x, y: key.y });
  return createHash("sha256").update(canonical).digest("base64url");
}

export async function GET(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const requestedUser = new URL(request.url).searchParams.get("with");
    const userId = requestedUser || ctx.userId;
    if (userId !== ctx.userId) {
      const peer = await ctx.db.collection("users").findOne({ authUserId: userId, suspended: { $ne: true } });
      if (!peer) return fail("Member not found.", 404);
    }
    const stored = await ctx.db.collection("e2ee_keys").findOne(
      { userId },
      { projection: { _id: 0, userId: 1, keyId: 1, publicKey: 1 } },
    );
    if (!stored) return fail("Encryption identity is not registered yet.", 404);
    return NextResponse.json({ identity: stored });
  } catch (error) {
    console.error("[CRYO keys] GET failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Could not retrieve encryption identity.", 503);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await context();
    if (!ctx) return fail("Active member sign-in required.", 403);
    const body = await request.json().catch(() => null);
    if (!validPublicKey(body?.publicKey) || typeof body?.keyId !== "string" || body.keyId.length > 64) {
      return fail("Invalid public encryption key.", 400);
    }
    const expectedId = fingerprint(body.publicKey);
    if (body.keyId !== expectedId) return fail("Encryption key fingerprint does not match.", 400);

    const keys = ctx.db.collection("e2ee_keys");
    await keys.createIndex({ userId: 1 }, { unique: true });
    const existing = await keys.findOne({ userId: ctx.userId });
    if (existing && existing.keyId !== body.keyId && !(body.reset === true && ctx.isAdmin)) {
      return fail("An encryption key is already registered. Ask the CRYO admin to reset it.", 409);
    }
    if (!existing || existing.keyId !== body.keyId) {
      await keys.updateOne({ userId: ctx.userId }, { $set: {
        keyId: body.keyId,
        publicKey: {
          kty: "EC",
          crv: "P-256",
          x: body.publicKey.x,
          y: body.publicKey.y,
          ext: true,
          key_ops: [],
        },
        createdAt: new Date(),
      } }, { upsert: true });
    }
    return NextResponse.json({
      identity: { userId: ctx.userId, keyId: body.keyId, publicKey: body.publicKey },
    });
  } catch (error) {
    console.error("[CRYO keys] POST failed:", error instanceof Error ? error.name : "UnknownError");
    return fail("Could not register encryption identity.", 503);
  }
}
