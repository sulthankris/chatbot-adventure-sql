import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { createChat, listChats, toPublicChat } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await requireCurrentUser();
    return NextResponse.json({ chats: listChats(user.id).map(toPublicChat) });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireCurrentUser();
    const body = await req.json();

    const characterName = typeof body.characterName === "string" ? body.characterName.trim() : "";
    const scenario = typeof body.scenario === "string" ? body.scenario.trim() : "";
    const language = body.language === "EN" ? "EN" : "ID";

    if (!characterName) {
      return NextResponse.json({ error: "Character name is required." }, { status: 400 });
    }

    if (!scenario) {
      return NextResponse.json({ error: "Scenario is required." }, { status: 400 });
    }

    const chat = createChat(user.id, {
      characterName: characterName.slice(0, 80),
      scenario: scenario.slice(0, 2000),
      language,
    });

    if (!chat) {
      return NextResponse.json({ error: "Failed to create chat." }, { status: 500 });
    }

    return NextResponse.json({ chat: toPublicChat(chat) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
