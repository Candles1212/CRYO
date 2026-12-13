import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";

export const runtime = "nodejs";
const ADMIN_EMAIL = "ahmedcottage@gmail.com";

async function adminDb() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || user?.email?.trim().toLowerCase() !== ADMIN_EMAIL) return null;
  return { db: await getDatabase(), email: user.email };
}

export async function GET() {
  try {
    const context = await adminDb();
    if (!context) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const reports = await context.db.collection("reports").find({}, {
      projection: { reporterId: 1, reportedUserId: 1, reason: 1, details: 1, status: 1, createdAt: 1, updatedAt: 1 },
    }).sort({ createdAt: -1 }).limit(100).toArray();
    const ids = [...new Set(reports.flatMap((report) => [report.reporterId, report.reportedUserId]).filter(Boolean))];
    const people = await context.db.collection("users").find({ authUserId: { $in: ids } }, {
      projection: { _id: 0, authUserId: 1, username: 1, email: 1 },
    }).toArray();
    const byId = new Map(people.map((person) => [person.authUserId, person]));
    return NextResponse.json({
      reports: reports.map((report) => ({
        id: String(report._id),
        reason: report.reason,
        details: report.details || "",
        status: report.status || "open",
        createdAt: report.createdAt,
        updatedAt: report.updatedAt,
        reporter: byId.get(report.reporterId)?.username || "Deleted member",
        reportedUserId: report.reportedUserId,
        reportedUsername: byId.get(report.reportedUserId)?.username || "Deleted member",
      })),
    });
  } catch (error) {
    console.error("[CRYO admin reports] GET failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Could not load reports." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  try {
    const context = await adminDb();
    if (!context) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id : "";
    const status = typeof body?.status === "string" ? body.status : "";
    if (!ObjectId.isValid(id) || !["reviewed", "dismissed", "actioned"].includes(status)) {
      return NextResponse.json({ error: "Invalid report update." }, { status: 400 });
    }
    const result = await context.db.collection("reports").updateOne(
      { _id: new ObjectId(id) },
      { $set: { status, updatedAt: new Date(), reviewedBy: context.email } },
    );
    if (!result.matchedCount) return NextResponse.json({ error: "Report not found." }, { status: 404 });
    await context.db.collection("admin_activity").insertOne({
      actor: context.email,
      action: "report.status_changed",
      target: id,
      details: status,
      createdAt: new Date(),
    });
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    console.error("[CRYO admin reports] PATCH failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Could not update report." }, { status: 503 });
  }
}
