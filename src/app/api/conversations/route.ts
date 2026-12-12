import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime = "nodejs";
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const db = await getDatabase();
    const profile = await db.collection("users").findOne({ authUserId: user.id, suspended: { $ne: true } });
    if (!profile) return NextResponse.json({ error: "Active member profile required." }, { status: 403 });
    const latest = await db.collection("messages").aggregate([
      { $match: { participants: user.id } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: "$participants", message: { $first: "$$ROOT" } } },
      { $project: { message: 1, peerId: { $arrayElemAt: [{ $filter: { input: "$_id", as: "id", cond: { $ne: ["$$id", user.id] } } }, 0] } } },
      { $match: { peerId: { $type: "string" } } },
      { $sort: { "message.createdAt": -1 } },
      { $limit: 100 }
    ]).toArray();
    const ids = latest.map(x => x.peerId);
    const people = await db.collection("users").find({ authUserId: { $in: ids }, suspended: { $ne: true } }, { projection: { _id: 0, authUserId: 1, username: 1, displayName: 1 } }).toArray();
    const byId = new Map(people.map(p => [p.authUserId, p]));
    const conversations = latest.flatMap(x => {
      const person = byId.get(x.peerId);
      if (!person) return [];
      return [{ authUserId: person.authUserId, username: person.username, displayName: person.displayName, lastMessage: x.message.text, lastMessageAt: x.message.createdAt, lastSenderId: x.message.senderId }];
    });
    return NextResponse.json({ conversations });
  } catch {
    return NextResponse.json({ error: "Could not load your conversations." }, { status: 500 });
  }
}
