import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { getUserSettings, updateUserSettings } from "@/lib/db";

export const runtime = "nodejs";

function publicSettings(settings: ReturnType<typeof getUserSettings>) {
  return {
    hasOpenRouterApiKey: Boolean(settings.openrouter_api_key),
    textModelSlug: settings.text_model_slug,
    imageModelSlug: settings.image_model_slug || "",
    updatedAt: settings.updated_at,
  };
}

export async function GET() {
  try {
    const user = await requireCurrentUser();
    return NextResponse.json({ settings: publicSettings(getUserSettings(user.id)) });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireCurrentUser();
    const body = await req.json();

    const textModelSlug =
      typeof body.textModelSlug === "string" ? body.textModelSlug.trim() : undefined;
    const imageModelSlug =
      typeof body.imageModelSlug === "string" && body.imageModelSlug.trim()
        ? body.imageModelSlug.trim()
        : body.imageModelSlug === ""
          ? null
          : undefined;

    if (textModelSlug !== undefined && textModelSlug.length > 200) {
      return NextResponse.json({ error: "Text model slug is too long." }, { status: 400 });
    }

    if (imageModelSlug !== undefined && imageModelSlug !== null && imageModelSlug.length > 200) {
      return NextResponse.json({ error: "Image model slug is too long." }, { status: 400 });
    }

    let openrouterApiKey: string | null | undefined;
    if (body.clearApiKey) {
      openrouterApiKey = null;
    } else if (typeof body.openrouterApiKey === "string" && body.openrouterApiKey.trim()) {
      openrouterApiKey = body.openrouterApiKey.trim();
    }

    const settings = updateUserSettings(user.id, {
      openrouterApiKey,
      textModelSlug,
      imageModelSlug,
    });

    return NextResponse.json({ settings: publicSettings(settings) });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
