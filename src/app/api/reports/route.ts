import { NextResponse } from "next/server";

export const runtime = "nodejs";

// Member-to-member reporting is disabled in CRYO.
export async function POST() {
  return NextResponse.json(
    { error: "Member reporting is disabled." },
    { status: 410 },
  );
}
