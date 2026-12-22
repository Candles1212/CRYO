import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const db = await getDatabase();
    const s = await db.collection("app_settings").findOne({ _id: "media" as never });
    return NextResponse.json({ file: s?.file !== false, voice: s?.voice !== false });
  } catch {
    return NextResponse.json({ error: "Could not load settings." }, { status: 503 });
  }
}
