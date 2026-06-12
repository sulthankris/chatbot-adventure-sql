import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { deleteMessage, toPublicMessage, updateMessage } from "@/lib/db";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string; messageId: string }>;
};

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    const { id, messageId } = await context.params;
    const body = await req.json();
    const text = typeof body.text === "string" ? body.text : "";

    if (!text.trim()) {
      return NextResponse.json({ error: "Message text is required." }, { status: 400 });
    }

    const message = updateMessage(user.id, id, messageId, text);
    if (!message) return NextResponse.json({ error: "Message not found." }, { status: 404 });

    return NextResponse.json({ message: toPublicMessage(message) });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    const { id, messageId } = await context.params;
    const changes = deleteMessage(user.id, id, messageId);

    if (!changes) return NextResponse.json({ error: "Message not found." }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
