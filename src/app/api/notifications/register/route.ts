import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { createClient } from "@/lib/supabase/server";
import { parseSubscription } from "@/lib/push";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = await request.json().catch(() => null);
    const subscription = typeof body?.token === "string" && body.token.length <= 4096 ? parseSubscription(body.token) : null;
    if (!subscription) return NextResponse.json({ error: "This browser's notification service is not supported." }, { status: 400 });

    const db = await getDatabase();
    // One device belongs to the account that last signed in on it.
    await db.collection("push_subscriptions").updateOne(
      { endpoint: subscription.endpoint },
      { $set: { endpoint: subscription.endpoint, subscription, userId: user.id, updatedAt: new Date() } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save this device. Please try again." }, { status: 500 });
  }
}
