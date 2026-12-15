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
      { $project: { senderId: 1, text: 1, encrypted: 1, deleted: 1, createdAt: 1, peerId: { $cond: [{ $eq: ["$senderId", user.id] }, "$recipientId", "$senderId"] } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: "$peerId", message: { $first: "$$ROOT" } } },
      { $sort: { "message.createdAt": -1 } },
      { $limit: 100 }
    ]).toArray();
    const ids = latest.map(x => x._id);
    const people = await db.collection("users").find({ authUserId: { $in: ids }, suspended: { $ne: true } }, { projection: { _id: 0, authUserId: 1, username: 1, displayName: 1, avatarDataUrl: 1 } }).toArray();
    const byId = new Map(people.map(p => [p.authUserId, p]));
    const saved = await db.collection("contact_names").find({ ownerId: user.id }).toArray();
    const names = new Map(saved.map(n => [n.peerId, n.name]));
    const conversations = latest.flatMap(x => {
      const person = byId.get(x._id);
      if (!person) return [];
      return [{ authUserId: person.authUserId, username: person.username, displayName: person.displayName, avatarDataUrl: person.avatarDataUrl || null, nickname: names.get(person.authUserId), lastMessage: x.message.deleted ? "Message deleted" : x.message.text, encrypted: x.message.deleted ? null : x.message.encrypted, lastMessageAt: x.message.createdAt, lastSenderId: x.message.senderId }];
    });
    return NextResponse.json({ me: user.id, conversations });
  } catch {
    return NextResponse.json({ error: "Could not load your conversations." }, { status: 500 });
  }
}
