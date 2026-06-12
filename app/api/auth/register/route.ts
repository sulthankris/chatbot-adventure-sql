import { NextResponse } from "next/server";
import { createLocalUser, setSessionCookie, toPublicUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { username, password } = await req.json();

    if (typeof username !== "string" || typeof password !== "string") {
      return NextResponse.json({ error: "Username and password are required." }, { status: 400 });
    }

    const user = createLocalUser(username, password);
    await setSessionCookie(user.id);

    return NextResponse.json({ user: toPublicUser(user) }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to create account.";
    const status = message.includes("already taken") || message.includes("must") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
