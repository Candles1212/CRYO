import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function member() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const db = await getDatabase();
  const me = await db.collection("users").findOne({ authUserId: data.user.id, suspended: { $ne: true } });
  return me ? { db, id: data.user.id, name: String(me.username) } : null;
}

export async function GET(request: Request) {
  const me = await member();
  if (!me) return fail("Sign in required.", 401);
  const groups = me.db.collection("groups");
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    const list = await groups.find({ members: me.id }).sort({ updatedAt: -1 }).limit(50).toArray();
    return NextResponse.json({ groups: list.map(g => ({ id: String(g._id), name: g.name, count: g.members.length })) });
  }
  const group = ObjectId.isValid(id) ? await groups.findOne({ _id: new ObjectId(id), members: me.id }) : null;
  if (!group) return fail("Group not found.", 404);
  const messages = await me.db.collection("group_messages").find({ groupId: id }).sort({ at: -1 }).limit(100).toArray();
  const people = await me.db.collection("users").find({ authUserId: { $in: group.members } }, { projection: { authUserId: 1, username: 1 } }).toArray();
  const names = new Map(people.map(p => [p.authUserId, p.username]));
  return NextResponse.json({
    members: people.map(p => p.username),
    messages: messages.reverse().map(m => ({ id: String(m._id), text: m.text, mine: m.senderId === me.id, from: names.get(m.senderId) || "Former member" })),
  });
}

export async function POST(request: Request) {
  const me = await member();
  if (!me) return fail("Sign in required.", 401);
  const body = await request.json().catch(() => null);
  const value = typeof body?.value === "string" ? body.value.trim() : "";
  const groups = me.db.collection<{ name: string; members: string[]; updatedAt: Date }>("groups");

  if (body?.action === "create") {
    if (value.length < 2 || value.length > 40) return fail("Group name must be 2–40 characters.");
    const made = await groups.insertOne({ name: value, members: [me.id], updatedAt: new Date() });
    return NextResponse.json({ id: String(made.insertedId) });
  }

  const id = String(body?.id || "");
  const group = ObjectId.isValid(id) ? await groups.findOne({ _id: new ObjectId(id), members: me.id }) : null;
  if (!group) return fail("Group not found.", 404);

  if (body.action === "add") {
    const person = await me.db.collection("users").findOne({ usernameLower: value.replace(/^@/, "").toLowerCase(), suspended: { $ne: true } });
    if (!person) return fail("No member has that username.", 404);
    if (group.members.length >= 100) return fail("This group is full.");
    await groups.updateOne({ _id: group._id }, { $addToSet: { members: String(person.authUserId) } });
  } else if (body.action === "send") {
    if (!value || value.length > 2000) return fail("Write a message of up to 2000 characters.");
    await me.db.collection("group_messages").insertOne({ groupId: id, senderId: me.id, text: value, at: new Date() });
    await groups.updateOne({ _id: group._id }, { $set: { updatedAt: new Date() } });
  } else if (body.action === "leave") {
    await groups.updateOne({ _id: group._id }, { $pull: { members: me.id } });
  } else return fail("Unknown action.");
  return NextResponse.json({ ok: true });
}
