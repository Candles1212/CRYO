import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

const ADMIN_EMAIL = "ahmedcottage@gmail.com";

export async function POST(request: Request) {
  try {
    // Authenticate the acting admin with the normal cookie-backed session.
    const sessionClient = await createClient();
    const { data: { user: actor }, error: authError } = await sessionClient.auth.getUser();
    if (authError || actor?.email?.trim().toLowerCase() !== ADMIN_EMAIL) {
      return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
    const confirmation = typeof body?.confirmation === "string" ? body.confirmation.trim() : "";
    if (!userId || !confirmation || userId === actor.id) {
      return NextResponse.json({ error: "A valid member and username confirmation are required." }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceRoleKey) {
      return NextResponse.json({
        error: "Permanent account deletion is not enabled. Add SUPABASE_SERVICE_ROLE_KEY to the server environment first. No member data was changed.",
      }, { status: 503 });
    }

    const db = await getDatabase();
    const users = db.collection("users");
    const target = await users.findOne({ authUserId: userId });
    if (!target || target.role === "admin" || target.email?.trim().toLowerCase() === ADMIN_EMAIL) {
      return NextResponse.json({ error: "Member not found or protected." }, { status: 404 });
    }
    const username = String(target.username || "");
    if (!username || confirmation.toLowerCase() !== username.toLowerCase()) {
      return NextResponse.json({ error: "Confirmation does not match the member username." }, { status: 400 });
    }

    // Delete the Supabase Auth identity first. If this fails, keep all MongoDB data intact.
    const adminClient = createSupabaseClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { error: deleteAuthError } = await adminClient.auth.admin.deleteUser(userId);
    if (deleteAuthError) {
      console.error("[CRYO member erasure] Supabase Auth deletion failed:", deleteAuthError.name || "AuthError");
      return NextResponse.json({ error: "Supabase could not delete this login. No MongoDB member data was changed." }, { status: 502 });
    }

    // Erase the member's app data and every encrypted key record. Ciphertext is removed,
    // not decrypted or exposed. Keep only a minimal admin audit event below.
    const results = await Promise.allSettled([
      db.collection("messages").deleteMany({ $or: [{ participants: userId }, { senderId: userId }, { recipientId: userId }] }),
      db.collection("reports").deleteMany({ $or: [{ reporterId: userId }, { reportedUserId: userId }] }),
      db.collection("e2ee_keys").deleteMany({ userId }),
      db.collection("push_subscriptions").deleteMany({ userId }),
      db.collection("announcements").deleteMany({ $or: [{ targetUserId: userId }, { createdBy: userId }] }),
      users.deleteMany({ authUserId: userId }),
    ]);

    const failed = results.filter((result) => result.status === "rejected").length;
    await db.collection("admin_activity").insertOne({
      actor: actor.email,
      action: "member.data_erased",
      target: "deleted member",
      details: failed ? `@${username}; Auth login deleted; ${failed} data cleanup operation(s) need review` : `@ ${username}; login and member data erased`,
      createdAt: new Date(),
    });

    if (failed) {
      console.error("[CRYO member erasure] One or more MongoDB cleanup operations failed.");
      return NextResponse.json({
        ok: false,
        partial: true,
        error: "The login was deleted, but some application data cleanup operations failed. Review the server logs and database before reusing this account.",
      }, { status: 503 });
    }

    return NextResponse.json({ ok: true, erased: true });
  } catch (error) {
    console.error("[CRYO member erasure] Failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Member data erasure could not be completed." }, { status: 503 });
  }
}
