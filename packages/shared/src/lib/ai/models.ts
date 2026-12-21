import { openai } from "@ai-sdk/openai";
import { fireworks } from "@ai-sdk/fireworks";
import {
  customProvider,
  extractReasoningMiddleware,
  wrapLanguageModel,
} from "ai";
import { google } from "@ai-sdk/google";

export const DEFAULT_CHAT_MODEL: string = "gpt-5.4";

// Retired ids that visitors may still have saved in their "chat-model" cookie.
const RETIRED_CHAT_MODELS = new Map([
  ["chat-model-small", "gpt-5.4-mini"],
  ["chat-model-large", "gpt-5.4"],
  ["gpt-5-2025-08-07", "gpt-5.4"],
  ["gpt-5-mini-2025-08-07", "gpt-5.4-mini"],
  ["gpt-5-nano-2025-08-07", "gpt-5.4-nano"],
]);

export const resolveChatModel = (id: string): string =>
  RETIRED_CHAT_MODELS.get(id) ?? id;

export const myProvider: any = customProvider({
  languageModels: {
    "gpt-5.4": openai("gpt-5.4"),
    "gpt-5.4-mini": openai("gpt-5.4-mini"),
    "gpt-5.4-nano": openai("gpt-5.4-nano"),
    "gpt-4o-mini": openai("gpt-4o-mini"),
    "gpt-4o": openai("gpt-4o"),
    "chat-model-reasoning": wrapLanguageModel({
      model: fireworks("accounts/fireworks/models/deepseek-r1"),
      middleware: extractReasoningMiddleware({ tagName: "think" }),
    }),
    "title-model": openai("gpt-5.4-nano"),
    "block-model": openai("gpt-5.4-mini"),
    //@ts-ignore
    "gemini-2.5-flash-lite": google("gemini-2.5-flash-lite"),
    //@ts-ignore
    "gemini-3-flash-preview": google("gemini-3-flash-preview"),
    "llama-v3p1-70b-instruct": wrapLanguageModel({
      model: fireworks("accounts/fireworks/models/llama-v3p1-70b-instruct"),
      middleware: extractReasoningMiddleware({ tagName: "think" }),
    }),
    // "gemini-2.0-flash-lite": google("gemini-2.0-flash-lite"),
  },
  imageModels: {
    "small-model": openai.image("dall-e-2"),
    "large-model": openai.image("dall-e-3"),
  },
});

interface ChatModel {
  id: string;
  name: string;
  description: string;
}

export const chatModels: Array<ChatModel> = [
  {
    id: "gpt-5.4",
    name: "GPT-5.4",
    description: "Large model for complex, multi-step tasks",
  },
  {
    id: "gpt-5.4-mini",
    name: "GPT-5.4 mini",
    description: "Small model for fast, lightweight tasks",
  },
  {
    id: "gemini-3-flash-preview",
    name: "Gemini 3 Flash Preview",
    description: "Google's Gemini 3 Flash Preview model",
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o mini",
    description: "Small model for fast, lightweight tasks",
  },
  {
    id: "gpt-4o",
    name: "GPT-4o",
    description: "Large model for complex, multi-step tasks",
  },
  {
    id: "gemini-2.5-flash-lite",
    name: "Gemini 2.5 Flash Lite",
    description: "Google's Gemini 2.5 Flash Lite model",
  },
];

export const getModelByConsumerMode = (consumerMode: string): string => {
  switch (consumerMode) {
    case "on_chain":
      // return "llama-v3p1-70b-instruct";
      return "gpt-5.4-mini";
    default:
      return "gpt-5.4-mini";
  }
};
