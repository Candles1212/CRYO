import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
const REASONS = ["spam", "harassment", "impersonation", "inappropriate_profile", "other"];

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = await request.json().catch(() => null);
    const reportedUserId = typeof body?.reportedUserId === "string" ? body.reportedUserId.trim() : "";
    const reason = typeof body?.reason === "string" ? body.reason : "";
    const details = typeof body?.details === "string" ? body.details.trim().slice(0, 500) : "";
    if (!reportedUserId || reportedUserId === user.id || !REASONS.includes(reason)) {
      return NextResponse.json({ error: "Select a valid member and report reason." }, { status: 400 });
    }

    const db = await getDatabase();
    const reporter = await db.collection("users").findOne({ authUserId: user.id, suspended: { $ne: true } });
    const reported = await db.collection("users").findOne({ authUserId: reportedUserId, suspended: { $ne: true } });
    if (!reporter || !reported) return NextResponse.json({ error: "Active member profiles are required." }, { status: 403 });

    const recent = await db.collection("reports").findOne({
      reporterId: user.id,
      reportedUserId,
      createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });
    if (recent) return NextResponse.json({ error: "You have already reported this member recently." }, { status: 429 });

    await db.collection("reports").insertOne({
      reporterId: user.id,
      reportedUserId,
      reason,
      details,
      status: "open",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[CRYO reports] POST failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Could not submit report." }, { status: 503 });
  }
}
