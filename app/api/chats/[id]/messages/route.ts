import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { createMessage, getChat, listMessages, toPublicMessage } from "@/lib/db";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    const { id } = await context.params;

    if (!getChat(user.id, id)) {
      return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    }

    return NextResponse.json({ messages: listMessages(user.id, id).map(toPublicMessage) });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    const { id } = await context.params;
    const body = await req.json();

    if (!getChat(user.id, id)) {
      return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    }

    const text = typeof body.text === "string" ? body.text : "";
    const sender = body.sender === "bot" ? "bot" : body.sender === "user" ? "user" : null;

    if (!sender) return NextResponse.json({ error: "Invalid sender." }, { status: 400 });
    if (!text.trim()) return NextResponse.json({ error: "Message text is required." }, { status: 400 });

    const message = createMessage(user.id, id, {
      text,
      sender,
    });

    if (!message) return NextResponse.json({ error: "Failed to save message." }, { status: 500 });

    return NextResponse.json({ message: toPublicMessage(message) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
