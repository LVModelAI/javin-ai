import {
  type Message,
  createDataStreamResponse,
  smoothStream,
  streamText,
} from "ai";
import { auth } from "@/app/(auth)/auth";
import { myProvider } from "@javin/shared/lib/ai/models";
import {
  getAllToolsWithConfigs,
  getGroupConfig,
} from "@javin/shared/lib/ai/prompts";
import { logObjects, logInfo } from "@javin/shared/lib/utils/logging";
import { getGuestId, GUEST_MAX_REQUEST_CHARS } from "@/lib/guest";
import {
  claimGuestMessage,
  decrementRemainingMessageCount,
  deleteChatById,
  getChatById,
  getUser,
  getUserById,
  saveChat,
  saveMessages,
  saveToolTracking,
} from "@/lib/db/queries";
import {
  generateUUID,
  getMostRecentUserMessage,
  sanitizeResponseMessages,
} from "@javin/shared/lib/utils/utils";
import { generateTitleFromUserMessage } from "../../actions";
import * as Sentry from "@sentry/nextjs";
import { v4 as uuidv4 } from "uuid";

export async function POST(request: Request) {
  logInfo("Received POST request for chat.");

  const {
    id,
    messages,
    selectedChatModel,
    group,
  }: {
    id: string;
    messages: Array<Message>;
    selectedChatModel: string;
    group: any;
  } = await request.json();

  // logObjects("Request data:", { id, messages, selectedChatModel, group });
  // logObjects("Search group:", group);

  const session = await auth();
  const isGuest = !session?.user?.id;
  const userId = session?.user?.id ?? getGuestId(request);
  // logObjects("User session:", session.user);

  const { tools: activeTools, systemPrompt } = await getGroupConfig(group);
  // logObjects("Group configuration loaded. Active tools:", activeTools);
  // logInfo("System prompt:", systemPrompt);

  const userMessage = getMostRecentUserMessage(messages);
  if (!userMessage) {
    console.error("No user message found in the request.");
    return new Response("No user message found", { status: 400 });
  }

  const chat = await getChatById({ id });
  if (chat && chat.userId !== userId) {
    return new Response("Chat not found", { status: 404 });
  }

  if (isGuest) {
    if (JSON.stringify(messages).length > GUEST_MAX_REQUEST_CHARS) {
      return new Response("Log in to continue a conversation this long.", {
        status: 413,
      });
    }
    const claim = await claimGuestMessage(userId);
    if (claim === "guest-limit") {
      return new Response(
        "You've used today's free questions. Log in to keep going, it's free.",
        { status: 403 }
      );
    }
    if (claim === "total-limit") {
      return new Response(
        "Free questions have run out for today. Log in to keep going, it's free.",
        { status: 403 }
      );
    }
  } else {
    const users = await getUserById(userId);
    const user_info = users[0];

    if (user_info.dailyMessageRemaining <= 0) {
      if (user_info.tier === "free") {
        console.warn(`User ${user_info.email} blocked: message limit exceeded`);
        return new Response(
          `Free Tier limit of ${process.env.FREE_USER_MESSAGE_LIMIT} messages/day reached! Upgrade to PRO for more usage and other perks!`,
          { status: 403 }
        );
      } else {
        console.warn(`User ${user_info.email} reached high demand limits.`);
        return new Response(
          `We're experiencing exceptionally high demand. Please hang tight as we work on scaling our systems!`,
          { status: 403 }
        );
      }
    }
  }

  if (!chat) {
    logInfo("No existing chat found. Generating a new chat title.");
    // A title is cosmetic, so a failure here must not cost the user their answer.
    const title = await generateTitleFromUserMessage({
      message: userMessage,
    }).catch((error) => {
      Sentry.captureException(error);
      console.error("Failed to generate chat title", error);
      return userMessage.content.slice(0, 80);
    });
    logInfo("Generated chat title: " + title);
    await saveChat({ id, userId, title });
    logInfo("New chat saved with id: " + id);
  } else {
    logInfo("Existing chat found with id: " + id);
  }

  logInfo("Saving user message to the database.");
  await saveMessages({
    messages: [{ ...userMessage, createdAt: new Date(), chatId: id }],
  });

  // check if the selected model is a legacy model
  let modelToUse = selectedChatModel;
  if (selectedChatModel === "chat-model-small") {
    logInfo("Legacy model ID detected. Switching to 'gpt-5-mini-2025-08-07'.");
    modelToUse = "gpt-5-mini-2025-08-07";
  }
  if (selectedChatModel === "chat-model-large") {
    logInfo("Legacy model ID detected. Switching to 'gpt-5-2025-08-07'.");
    modelToUse = "gpt-5-2025-08-07";
  }

  logInfo("Preparing to stream text with model: " + modelToUse);
  return createDataStreamResponse({
    execute: (dataStream) => {
      logInfo("Starting text stream execution.");

      if (modelToUse === "chat-model-reasoning") {
        logInfo(
          "Selected model is 'chat-model-reasoning'; no active tools will be used."
        );
      } else {
        logObjects("Active tools being used:", activeTools);
      }

      const result = streamText({
        model: myProvider.languageModel(modelToUse),
        system: systemPrompt,
        messages,
        maxSteps: 5,
        temperature: 1,
        experimental_activeTools:
          modelToUse === "chat-model-reasoning" ? [] : [...activeTools],
        experimental_transform: smoothStream({ chunking: "word" }),
        experimental_generateMessageId: generateUUID,
        tools: getAllToolsWithConfigs({
          modelName: modelToUse,
          mode: group,
        }),
        onStepFinish(event) {
          logInfo("Step finished.");
          // logObjects("Step Event:", event);
        },
        onFinish: async ({ response, reasoning }) => {
          logInfo("Stream finished. Response received from model.");
          logObjects("Response messages:", response);
          logObjects("Model reasoning:", reasoning);

          if (userId) {
            try {
              const sanitizedResponseMessages = sanitizeResponseMessages({
                messages: response.messages,
                reasoning,
              });
              logObjects(
                "Sanitized response messages:",
                sanitizedResponseMessages
              );
              const dateOfMessageCreation = new Date();
              await saveToolTracking({
                toolTrackingData: {
                  id: uuidv4(),
                  userPrompt: userMessage.content,
                  aiResponse:
                    sanitizedResponseMessages[
                      sanitizedResponseMessages.length - 1
                    ].role == "assistant"
                      ? sanitizedResponseMessages[
                          sanitizedResponseMessages.length - 1
                          // @ts-ignore
                        ].content[0].text
                      : "Couldnt capture",
                  toolsCalled: sanitizedResponseMessages
                    .filter((a) => a.role === "tool")
                    .flatMap((b) =>
                      b.content
                        .filter((c) => c.type === "tool-result")
                        .map((c) => ({
                          toolName: c.toolName,
                          toolResponse: c.result,
                        }))
                    ),
                  toolsCalledNames: sanitizedResponseMessages
                    .filter((a) => a.role === "tool")
                    .map((b, index) => ({
                      stepNumber: index,
                      toolsCalled: b.content
                        .filter((c) => c.type === "tool-result")
                        .map((c) => c.toolName),
                    }))
                    .filter((entry) => entry.toolsCalled.length > 0),
                  createdAt: dateOfMessageCreation,
                },
              });
              await saveMessages({
                messages: sanitizedResponseMessages.map((message) => ({
                  id: message.id,
                  chatId: id,
                  role: message.role,
                  content: message.content,
                  createdAt: dateOfMessageCreation,
                })),
              });
              logInfo("Response messages saved to database.");
              if (!isGuest) {
                await decrementRemainingMessageCount(userId);
                logInfo("User's remaining message count decremented.");
              }
            } catch (error) {
              Sentry.captureException(error);
              console.error("Failed to save chat", error);
            }
          }
        },
        experimental_telemetry: {
          isEnabled: true,
          functionId: "stream-text",
        },
      });

      logInfo(
        "Merging streaming result into dataStream with reasoning enabled."
      );
      result.mergeIntoDataStream(dataStream, { sendReasoning: true });
    },
    onError: (error: any) => {
      console.error("Error during text streaming:", error);
      Sentry.captureException(error);
      return "Oops, something went wrong!. Please try again in new chat";
    },
  });
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return new Response("Not Found", { status: 404 });
  }

  const session = await auth();

  if (!session || !session.user) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const chat = await getChatById({ id });

    if (chat.userId !== session.user.id) {
      return new Response("Unauthorized", { status: 401 });
    }

    await deleteChatById({ id });

    return new Response("Chat deleted", { status: 200 });
  } catch (error) {
    Sentry.captureException(error);
    return new Response("An error occurred while processing your request", {
      status: 500,
    });
  }
}
