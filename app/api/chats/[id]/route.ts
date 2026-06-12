import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { deleteChat, getChat, toPublicChat, updateChat } from "@/lib/db";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    const { id } = await context.params;
    const chat = getChat(user.id, id);

    if (!chat) return NextResponse.json({ error: "Chat not found." }, { status: 404 });

    return NextResponse.json({ chat: toPublicChat(chat) });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    const { id } = await context.params;
    const body = await req.json();

    const chat = updateChat(user.id, id, {
      pendingGeneration:
        typeof body.pendingGeneration === "boolean" ? body.pendingGeneration : undefined,
      sceneImageUrl:
        typeof body.sceneImageUrl === "string" || body.sceneImageUrl === null
          ? body.sceneImageUrl
          : undefined,
    });

    if (!chat) return NextResponse.json({ error: "Chat not found." }, { status: 404 });

    return NextResponse.json({ chat: toPublicChat(chat) });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    const { id } = await context.params;
    const changes = deleteChat(user.id, id);

    if (!changes) return NextResponse.json({ error: "Chat not found." }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
