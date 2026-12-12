import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const db = await getDatabase();
    const profile = await db.collection("users").findOne(
      { authUserId: data.user.id },
      { projection: { _id: 0, authUserId: 0 } }
    );

    return NextResponse.json({ profile });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Profile service unavailable.";
    const unavailable = /MONGODB_URI|ECONN|server selection|ENOTFOUND|timed out/i.test(message);
    return NextResponse.json(
      { error: unavailable ? "Profile storage is not connected yet." : "Could not load profile." },
      { status: unavailable ? 503 : 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = await request.json();
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";

    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
      return NextResponse.json(
        { error: "Username must be 3–24 characters using letters, numbers, or underscores." },
        { status: 400 }
      );
    }
    if (displayName.length > 40) {
      return NextResponse.json({ error: "Display name must be 40 characters or fewer." }, { status: 400 });
    }

    const db = await getDatabase();
    const users = db.collection("users");
    await users.createIndex({ usernameLower: 1 }, { unique: true });
    const now = new Date();

    try {
      await users.updateOne(
        { authUserId: data.user.id },
        {
          $set: {
            username,
            usernameLower: username.toLowerCase(),
            displayName: displayName || username,
            updatedAt: now,
          },
          $setOnInsert: {
            authUserId: data.user.id,
            email: data.user.email ?? null,
            createdAt: now,
          },
        },
        { upsert: true }
      );
    } catch (writeError) {
      if (writeError && typeof writeError === "object" && "code" in writeError && writeError.code === 11000) {
        return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
      }
      throw writeError;
    }

    return NextResponse.json({ success: true, username, displayName: displayName || username });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Profile service unavailable.";
    const unavailable = /MONGODB_URI|ECONN|server selection|ENOTFOUND|timed out/i.test(message);
    return NextResponse.json(
      { error: unavailable ? "Profile storage is not connected yet." : "Could not save profile." },
      { status: unavailable ? 503 : 500 }
    );
  }
}
