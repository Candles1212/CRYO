import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
import { notify } from "@/lib/push";

export const runtime = "nodejs";
const ADMIN_EMAIL = "ahmedcottage@gmail.com";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || user?.email?.trim().toLowerCase() !== ADMIN_EMAIL) {
      return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const targetUserId = typeof body?.targetUserId === "string" ? body.targetUserId.trim() : "";
    if (!title || title.length > 60 || !message || message.length > 180) {
      return NextResponse.json({ error: "Title (1–60 characters) and message (1–180 characters) are required." }, { status: 400 });
    }

    const db = await getDatabase();
    const recipients = targetUserId
      ? await db.collection("users").find({ authUserId: targetUserId, suspended: { $ne: true } }, { projection: { authUserId: 1 } }).toArray()
      : await db.collection("users").find({ suspended: { $ne: true } }, { projection: { authUserId: 1 } }).toArray();

    if (targetUserId && !recipients.length) {
      return NextResponse.json({ error: "Active member not found." }, { status: 404 });
    }

    const announcement = {
      title,
      message,
      targetUserId: targetUserId || null,
      recipientCount: recipients.length,
      createdBy: user.id,
      createdAt: new Date(),
    };
    await db.collection("announcements").insertOne(announcement);
    await db.collection("admin_activity").insertOne({
      actor: user.email,
      action: targetUserId ? "announcement.sent_to_member" : "announcement.sent_to_all",
      target: targetUserId || "all active members",
      details: title,
      createdAt: new Date(),
    });

    for (let index = 0; index < recipients.length; index += 20) {
      const batch = recipients.slice(index, index + 20);
      await Promise.all(batch.map((recipient) =>
        notify(db, recipient.authUserId, { title, body: message, tag: "cryo-announcement" }).catch(() => undefined)
      ));
    }

    return NextResponse.json({
      ok: true,
      recipientCount: recipients.length,
      pushConfigured: Boolean(process.env.NEXT_PUBLIC_PUSH_PUBLIC_KEY && process.env.PUSH_PRIVATE_KEY),
    });
  } catch (error) {
    console.error("[CRYO admin announcement]", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Announcement could not be sent." }, { status: 503 });
  }
}
