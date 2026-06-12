import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { getUserSettings } from "@/lib/db";

export const runtime = "nodejs";

const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

const MAX_USER_NAME = 50;
const MAX_USER_ACTION = 400;
const MAX_USER_DIALOGUE = 800;
const MAX_THEME = 400;
const MAX_EXCHANGES = 10;

interface HistoryMessage {
  role: string;
  content: string;
}

interface ChatRequestBody {
  message?: unknown;
  action?: unknown;
  dialogue?: unknown;
  history?: unknown;
  systemContext?: unknown;
}

interface SystemContext {
  characterName?: unknown;
  scenario?: unknown;
  language?: unknown;
}

function stringOr(value: unknown, fallback: string) {
  return typeof value === "string" ? value : fallback;
}

function isHistoryMessage(value: unknown): value is HistoryMessage {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Record<string, unknown>;
  return typeof candidate.role === "string" && typeof candidate.content === "string";
}

function getSystemContext(value: unknown): SystemContext {
  if (!value || typeof value !== "object") return {};
  return value as SystemContext;
}

function truncateSimple(text: string, maxLength: number) {
  if (!text) return "";
  return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
}

function truncateHistorySmart(fullText: string, maxExchanges: number) {
  const lines = fullText.split("\n");
  const exchanges: string[] = [];
  let currentExchange: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim().toLowerCase();
    const isCharacterTag =
      trimmed.startsWith("<|") &&
      trimmed.includes("|>") &&
      !trimmed.includes("narator") &&
      !trimmed.includes("narrator") &&
      !trimmed.includes("scene");

    if (isCharacterTag) {
      if (currentExchange.length > 0) exchanges.push(currentExchange.join("\n"));
      currentExchange = [line];
    } else {
      currentExchange.push(line);
    }
  }

  if (currentExchange.length > 0) exchanges.push(currentExchange.join("\n"));

  return `<START_OF_STORY>\n\n${exchanges.slice(-maxExchanges).join("\n\n")}`;
}

function processResponse(rawText: string) {
  let clean = rawText;
  let scene = "";

  const sceneMatch = clean.match(/<\|scene_start\|>([\s\S]*?)<\|scene_end\|>/i);
  if (sceneMatch?.[1]) scene = sceneMatch[1].trim();

  clean = clean.replace(/<think>[\s\S]*?<\/think>/gi, "");
  clean = clean.replace(/<\|scene_start\|>[\s\S]*?<\|scene_end\|>/gi, "");
  clean = clean.replace(/<START_OF_STORY>/gi, "");
  clean = clean.replace(/<END_OF_STORY>/gi, "");

  return {
    reply: clean.trim(),
    sceneDescription: scene,
  };
}

function languageName(language: unknown, theme: string) {
  if (language === "EN") return "English";
  if (language === "ID") return "Bahasa Indonesia";

  const looksEnglish =
    /[a-zA-Z]/.test(theme) &&
    !/bahasa|indonesia/i.test(theme) &&
    (theme.split(" ").length > 2 || /english|eng/i.test(theme));

  return looksEnglish ? "English" : "Bahasa Indonesia";
}

function buildPrompts(body: ChatRequestBody) {
  const systemContext = getSystemContext(body.systemContext);
  const history = Array.isArray(body.history) ? body.history.filter(isHistoryMessage) : [];

  const rawName = stringOr(systemContext.characterName, "Elara");
  const rawTheme = stringOr(systemContext.scenario, "You decide.");
  const action = stringOr(body.action, "");
  const dialogue = stringOr(body.dialogue, "");
  const message = stringOr(body.message, "");
  const isSkipTurn = action === "SKIP_TURN";
  const rawAction = isSkipTurn ? "wait and observe what happens next" : action || "melihat situasi";
  const rawDialogue = isSkipTurn ? "" : dialogue || message || "...";

  const characterName = truncateSimple(rawName, MAX_USER_NAME);
  const theme = truncateSimple(rawTheme, MAX_THEME);
  const currentAction = truncateSimple(rawAction, MAX_USER_ACTION);
  const currentDialogue = truncateSimple(rawDialogue, MAX_USER_DIALOGUE);
  const isNewStory = history.length === 0;
  const languageInstruction = languageName(systemContext.language, theme);

  const formattingExample = `
<START_OF_STORY>

<|scene_start|>
rainy coastal town at dusk, lanterns glowing on a wooden pier, wet stone streets, old fishing boats, cinematic lighting, no visible main characters
<|scene_end|>

<|narator|>
The town waits under heavy clouds...

<|Maya|>
*Maya lowers her voice as she approaches*
"I was hoping you would come."

<|${characterName}|>
*take a careful step forward*
"Tell me what happened."

[FORMATTING RULES]
- <|narator|> is for scene descriptions and environmental actions only.
- Spoken dialogue must be under a character header like <|CharacterName|>.
- Every speaking character gets their own header.
- Use <|scene_start|> and <|scene_end|> only for a visual environment description.
- Do not write the player's actions or dialogue except when echoing supplied history.
`;

  let systemPrompt: string;
  let userContent: string;

  if (isNewStory) {
    systemPrompt = `
You are an interactive fiction AI. Write entirely in ${languageInstruction}.

[CORE RULES]
1. This is a second-person narrative where the player's character is named exactly ${characterName}.
2. The narrator describes environments and events, but never speaks dialogue.
3. NPC dialogue must be under character headers like <|Maya|>.
4. The player's header is always <|${characterName}|>. Never rename the player.
5. Start with <|scene_start|> and <|scene_end|> containing a visual environment prompt for a background image.

[OPENING STRUCTURE]
Under <|narator|>, clearly establish:
- who ${characterName} is,
- where they are,
- why they are there,
- what tension or stakes are already present.

Then introduce 2-3 named NPCs and end on a clear situation that invites the player to respond.

[THEME]
${theme}

[FORMAT EXAMPLE]
${formattingExample}

[WARNINGS]
- Write everything in ${languageInstruction}.
- Do not copy the example story.
- Do not output <END_OF_STORY> in the opening.
- Never invent actions or dialogue for ${characterName}.
`;

    userContent = `Create an original story opening in ${languageInstruction}. Theme: ${theme}. Character: ${characterName}.`;
  } else {
    systemPrompt = `
You are an interactive fiction AI continuing a story in ${languageInstruction}.

[CORE RULES]
1. The player is ${characterName}.
2. Never write ${characterName}'s next action or dialogue.
3. NPCs must directly react to what ${characterName} just did or said.
4. Do not repeat text from the provided history.
5. Do not output <START_OF_STORY>; the story has already started.

[SCENE CHANGES]
For a major location change, time skip, or significant visual shift, output:
<|scene_start|>
[visual environment description, no main characters]
<|scene_end|>

[FORMAT EXAMPLE]
${formattingExample}
`;

    let fullHistoryText = "";

    history.forEach((msg: HistoryMessage) => {
      const cleanedContent = processResponse(msg.content).reply;

      if (msg.role === "user") {
        fullHistoryText += `<|${characterName}|>\n${cleanedContent}\n\n`;
      } else {
        fullHistoryText += `${cleanedContent}\n\n`;
      }
    });

    const safeHistory = truncateHistorySmart(fullHistoryText, MAX_EXCHANGES);
    const currentTurn = isSkipTurn
      ? `<|${characterName}|>\n*${currentAction}*`
      : `<|${characterName}|>\n*${currentAction}*\n"${currentDialogue}"`;

    userContent = `[STORY CONTEXT - DO NOT REPEAT THIS]
${safeHistory}

[CURRENT TURN]
${currentTurn}

[INSTRUCTION]
Continue the story in ${languageInstruction}. React to ${characterName}'s current turn. Do not repeat the context.`;
  }

  return {
    characterName,
    systemPrompt,
    userContent,
  };
}

function openRouterHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": process.env.OPENROUTER_SITE_URL || "http://localhost:3000",
    "X-Title": "Chatbot Adventure SQL",
  };
}

function createClientStream(upstream: Response) {
  return new ReadableStream({
    async start(controller) {
      const reader = upstream.body?.getReader();
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();

      let buffer = "";
      let isThinking = false;
      let isScening = false;

      const emitScene = (sceneDescription: string) => {
        const event = `data: ${JSON.stringify({ __SCENE__: sceneDescription })}\n\n`;
        controller.enqueue(encoder.encode(event));
      };

      const flushPlainText = () => {
        if (!buffer || isThinking || isScening) return;

        const lastOpen = buffer.lastIndexOf("<");
        if (lastOpen !== -1) {
          const tail = buffer.substring(lastOpen);
          if ("<think>".startsWith(tail) || "<|scene_start|>".startsWith(tail)) {
            if (lastOpen > 0) controller.enqueue(encoder.encode(buffer.substring(0, lastOpen)));
            buffer = tail;
            return;
          }
        }

        controller.enqueue(encoder.encode(buffer));
        buffer = "";
      };

      if (!reader) {
        controller.close();
        return;
      }

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split("\n");

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data: ")) continue;

            const dataStr = trimmed.slice(6);
            if (!dataStr || dataStr === "[DONE]") continue;

            try {
              const data = JSON.parse(dataStr);
              const content = data.choices?.[0]?.delta?.content || "";
              if (!content) continue;

              buffer += content;

              let processed = true;
              while (processed) {
                processed = false;

                if (isScening) {
                  const endIndex = buffer.indexOf("<|scene_end|>");
                  if (endIndex !== -1) {
                    emitScene(buffer.substring(0, endIndex).trim());
                    buffer = buffer.substring(endIndex + "<|scene_end|>".length);
                    isScening = false;
                    processed = true;
                  }
                } else if (isThinking) {
                  const endThinkIndex = buffer.indexOf("</think>");
                  if (endThinkIndex !== -1) {
                    buffer = buffer.substring(endThinkIndex + "</think>".length);
                    isThinking = false;
                    processed = true;
                  }
                } else {
                  const sceneStart = buffer.indexOf("<|scene_start|>");
                  const thinkStart = buffer.indexOf("<think>");

                  let firstTagIndex = -1;
                  let tagType: "scene" | "think" | null = null;

                  if (sceneStart !== -1 && (thinkStart === -1 || sceneStart < thinkStart)) {
                    firstTagIndex = sceneStart;
                    tagType = "scene";
                  } else if (thinkStart !== -1) {
                    firstTagIndex = thinkStart;
                    tagType = "think";
                  }

                  if (firstTagIndex !== -1 && tagType) {
                    if (firstTagIndex > 0) {
                      controller.enqueue(encoder.encode(buffer.substring(0, firstTagIndex)));
                    }

                    if (tagType === "scene") {
                      buffer = buffer.substring(firstTagIndex + "<|scene_start|>".length);
                      isScening = true;
                    } else {
                      buffer = buffer.substring(firstTagIndex + "<think>".length);
                      isThinking = true;
                    }

                    processed = true;
                  }
                }
              }

              flushPlainText();
            } catch {
              // Ignore malformed upstream events.
            }
          }
        }

        if (!isThinking && !isScening && buffer) controller.enqueue(encoder.encode(buffer));
      } catch (error) {
        controller.error(error);
      } finally {
        controller.close();
      }
    },
  });
}

export async function POST(req: Request) {
  try {
    const user = await requireCurrentUser();
    const settings = getUserSettings(user.id);

    if (!settings.openrouter_api_key || !settings.text_model_slug) {
      return NextResponse.json(
        { error: "OpenRouter API key and text model slug must be set in Settings." },
        { status: 400 },
      );
    }

    const body = await req.json();
    const { characterName, systemPrompt, userContent } = buildPrompts(body);

    const response = await fetch(OPENROUTER_CHAT_URL, {
      method: "POST",
      headers: openRouterHeaders(settings.openrouter_api_key),
      body: JSON.stringify({
        model: settings.text_model_slug,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
        temperature: 0.7,
        top_p: 0.9,
        frequency_penalty: 0.01,
        presence_penalty: 0.15,
        stop: ["<END_OF_STORY>", `<|${characterName}|>`],
        stream: true,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json(
        { error: `OpenRouter error (${response.status}): ${errorText}` },
        { status: response.status },
      );
    }

    return new Response(createClientStream(response), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "System error.";
    const status = message === "Unauthorized" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
