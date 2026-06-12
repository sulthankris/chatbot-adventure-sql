import { NextResponse } from "next/server";
import { setSessionCookie, toPublicUser, verifyLocalUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { username, password } = await req.json();

    if (typeof username !== "string" || typeof password !== "string") {
      return NextResponse.json({ error: "Username and password are required." }, { status: 400 });
    }

    const user = verifyLocalUser(username, password);
    if (!user) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    }

    await setSessionCookie(user.id);

    return NextResponse.json({ user: toPublicUser(user) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to log in.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
