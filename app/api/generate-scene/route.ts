import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { getChat, getUserSettings, toPublicChat, updateChat } from "@/lib/db";

export const runtime = "nodejs";

const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

type ImageGenerationResponse = {
  choices?: Array<{
    message?: {
      images?: Array<{
        image_url?: { url?: string };
        imageUrl?: { url?: string };
        url?: string;
      }>;
      image_url?: { url?: string };
    };
  }>;
};

function extractImageUrl(data: unknown) {
  const response = data as ImageGenerationResponse;
  const message = response.choices?.[0]?.message;
  const firstImage = message?.images?.[0];

  return (
    firstImage?.image_url?.url ||
    firstImage?.imageUrl?.url ||
    firstImage?.url ||
    message?.image_url?.url ||
    null
  );
}

export async function POST(req: Request) {
  try {
    const user = await requireCurrentUser();
    const settings = getUserSettings(user.id);
    const { prompt, chatId } = await req.json();

    if (typeof prompt !== "string" || !prompt.trim() || typeof chatId !== "string") {
      return NextResponse.json({ error: "Prompt and chatId are required." }, { status: 400 });
    }

    if (!getChat(user.id, chatId)) {
      return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    }

    if (!settings.openrouter_api_key || !settings.image_model_slug) {
      return NextResponse.json({
        skipped: true,
        reason: "No image model configured.",
      });
    }

    const imagePrompt = `Create a cinematic 16:9 background image for an interactive fiction scene. No text overlays. Environment only unless background figures are unavoidable. Scene: ${prompt.trim()}`;

    const response = await fetch(OPENROUTER_CHAT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.openrouter_api_key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.OPENROUTER_SITE_URL || "http://localhost:3000",
        "X-Title": "Chatbot Adventure SQL",
      },
      body: JSON.stringify({
        model: settings.image_model_slug,
        messages: [{ role: "user", content: imagePrompt }],
        modalities: ["image", "text"],
        image_config: {
          aspect_ratio: "16:9",
          image_size: "1K",
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json(
        { error: `OpenRouter image error (${response.status}): ${errorText}` },
        { status: response.status },
      );
    }

    const data = await response.json();
    const imageUrl = extractImageUrl(data);

    if (!imageUrl) {
      return NextResponse.json({ error: "No image URL returned by the image model." }, { status: 502 });
    }

    const chat = updateChat(user.id, chatId, { sceneImageUrl: imageUrl });
    if (!chat) return NextResponse.json({ error: "Chat not found." }, { status: 404 });

    return NextResponse.json({
      success: true,
      imageUrl,
      chat: toPublicChat(chat),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Image generation failed.";
    const status = message === "Unauthorized" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
