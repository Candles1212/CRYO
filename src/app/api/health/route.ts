import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || data.user?.email?.trim().toLowerCase() !== "ahmedcottage@gmail.com") {
    return NextResponse.json({ ok: false, error: "Admin access required." }, { status: 403 });
  }

  try {
    const db = await getDatabase();
    await db.command({ ping: 1 });
    return NextResponse.json({ ok: true, service: "cryo-api", authentication: "supabase", database: "connected" });
  } catch (error) {
    const err = error as { name?: string; code?: string | number; message?: string };
    console.error("[CRYO database health]", {
      name: err?.name || "UnknownError",
      code: err?.code || "NO_CODE",
      message: (err?.message || "Unknown database error").slice(0, 240),
    });
    return NextResponse.json({ ok: false, service: "cryo-api", authentication: "supabase", database: "unavailable", hint: "Check MongoDB Atlas network access and the server-side connection settings." }, { status: 503 });
  }
}
