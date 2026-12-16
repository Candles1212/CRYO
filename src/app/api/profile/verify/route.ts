import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user?.id || !data.user.email) {
      return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    }

    const db = await getDatabase();
    const profile = await db.collection("users").findOne(
      { authUserId: data.user.id },
      { projection: { _id: 0, authUserId: 1, username: 1, role: 1, suspended: 1 } }
    );

    // Startup verification is read-only: never silently create a missing account record.
    if (!profile) {
      return NextResponse.json({ error: "No CRYO profile was found for this account. Please log in." }, { status: 404 });
    }

    if (profile.suspended) {
      return NextResponse.json({ error: "This account has been suspended by the administrator." }, { status: 403 });
    }

    return NextResponse.json({ ok: true, profile: { ...profile, role: data.user.email.trim().toLowerCase() === "ahmedcottage@gmail.com" ? "admin" : "member" } });
  } catch (cause) {
    const err = cause as { name?: string; code?: string | number; message?: string };
    console.error("[CRYO startup verification]", {
      name: err?.name || "UnknownError",
      code: err?.code || "NO_CODE",
      message: (err?.message || "Unknown database error").slice(0, 200),
    });
    return NextResponse.json({ error: "CRYO couldn't verify your account because the database is temporarily unavailable." }, { status: 503 });
  }
}
