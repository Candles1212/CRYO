import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
const ADMIN_EMAIL = "ahmedcottage@gmail.com";

async function adminDatabase() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || user?.email?.trim().toLowerCase() !== ADMIN_EMAIL) return null;
  return getDatabase();
}

export async function GET() {
  try {
    const db = await adminDatabase();
    if (!db) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

    const [totalMembers, suspendedMembers, totalMessages, encryptionIdentities, pushDevices, openReports, totalReports, recentActivity, ping] = await Promise.all([
      db.collection("users").countDocuments({}),
      db.collection("users").countDocuments({ suspended: true }),
      db.collection("messages").countDocuments({}),
      db.collection("e2ee_keys").countDocuments({}),
      db.collection("push_subscriptions").countDocuments({}),
      db.collection("reports").countDocuments({ status: "open" }),
      db.collection("reports").countDocuments({}),
      db.collection("admin_activity").find({}, { projection: { _id: 0, actor: 1, action: 1, target: 1, createdAt: 1, details: 1 } }).sort({ createdAt: -1 }).limit(12).toArray(),
      db.command({ ping: 1 }).then(() => true).catch(() => false),
    ]);

    return NextResponse.json({
      stats: {
        totalMembers,
        activeMembers: Math.max(0, totalMembers - suspendedMembers),
        suspendedMembers,
        totalMessages,
        encryptionIdentities,
        membersWithoutEncryption: Math.max(0, totalMembers - suspendedMembers - encryptionIdentities),
        pushDevices,
        openReports,
        totalReports,
      },
      services: {
        mongodb: ping ? "connected" : "unavailable",
        supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ? "configured" : "missing",
        push: Boolean(process.env.NEXT_PUBLIC_PUSH_PUBLIC_KEY && process.env.PUSH_PRIVATE_KEY) ? "configured" : "not configured",
      },
      recentActivity,
      generatedAt: new Date().toISOString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[CRYO admin overview]", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Could not load admin overview. Check server configuration." }, { status: 503 });
  }
}
