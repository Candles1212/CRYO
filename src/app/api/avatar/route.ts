import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

async function signedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
}

export async function GET(request: Request) {
  const user = await signedIn();
  if (!user) return new NextResponse(null, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || user.id;
  const db = await getDatabase();
  const found = await db.collection("users").findOne({ authUserId: id }, { projection: { photo: 1 } });
  const data = String(found?.photo || "").split(",")[1];
  if (!data) return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(data, "base64"), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=60" } });
}

export async function PUT(request: Request) {
  const user = await signedIn();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const photo = typeof body?.photo === "string" ? body.photo : "";
  if (photo && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > 150000))
    return NextResponse.json({ error: "That photo could not be saved." }, { status: 400 });
  const db = await getDatabase();
  await db.collection("users").updateOne({ authUserId: user.id }, { $set: { photo, updatedAt: new Date() } });
  return NextResponse.json({ ok: true });
}
