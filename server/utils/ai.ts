import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { embed, embedMany, generateText, Output } from "ai";
import type { z } from "zod";

export const AI_EMBEDDING_DIMENSIONS = 768;
export const AI_EMBEDDING_MODEL_ID =
  process.env.AI_EMBEDDING_MODEL?.trim() || "gemini-embedding-001";
export const AI_EMBEDDING_MODEL_KEY = `${AI_EMBEDDING_MODEL_ID}:${AI_EMBEDDING_DIMENSIONS}`;
export const AI_CHAT_MODEL_ID =
  process.env.AI_CHAT_MODEL?.trim() || "gemini-3.5-flash-lite";

function getGeminiApiKey(): string | null {
  const key = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    ""
  ).trim();
  return key.length > 0 ? key : null;
}

export function isAiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

/**
 * Provider factory — swap this single function to switch from Gemini
 * to OpenAI, Groq, Cloudflare, or Neon AI Gateway without touching any caller.
 */
function getGoogleProvider() {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: "AI is not configured. Add GEMINI_API_KEY to your environment variables.",
    });
  }
  return createGoogleGenerativeAI({ apiKey });
}

function getLanguageModel() {
  const google = getGoogleProvider();
  return google(AI_CHAT_MODEL_ID);
}

function getEmbeddingModel() {
  const google = getGoogleProvider();
  return google.embeddingModel(AI_EMBEDDING_MODEL_ID);
}

async function withRateLimitRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const isRetryable =
        message.includes("429") ||
        message.includes("RESOURCE_EXHAUSTED") ||
        message.includes("quota") ||
        message.includes("rate") ||
        message.includes("503");

      if (!isRetryable || attempt === maxAttempts) {
        throw error;
      }

      const delayMs = attempt * 2000;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function embedDocuments(values: string[]): Promise<number[][]> {
  if (values.length === 0) return [];
  const model = getEmbeddingModel();

  const { embeddings } = await withRateLimitRetry(() =>
    embedMany({
      model,
      values,
      maxParallelCalls: 1,
      providerOptions: {
        google: {
          outputDimensionality: AI_EMBEDDING_DIMENSIONS,
          taskType: "RETRIEVAL_DOCUMENT",
        },
      },
    }),
  );

  return embeddings;
}

export async function embedSearchQuery(queryText: string): Promise<number[]> {
  const model = getEmbeddingModel();

  const { embedding } = await withRateLimitRetry(() =>
    embed({
      model,
      value: queryText.trim(),
      providerOptions: {
        google: {
          outputDimensionality: AI_EMBEDDING_DIMENSIONS,
          taskType: "RETRIEVAL_QUERY",
        },
      },
    }),
  );

  return embedding;
}

export async function generateAiText(options: {
  system?: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  const model = getLanguageModel();

  const { text } = await withRateLimitRetry(() =>
    generateText({
      model,
      system: options.system,
      prompt: options.prompt,
      temperature: options.temperature ?? 0.3,
      maxOutputTokens: options.maxOutputTokens ?? 1200,
    }),
  );

  return text.trim();
}

export async function generateAiObject<T extends z.ZodType>(options: {
  system?: string;
  prompt: string;
  schema: T;
  temperature?: number;
}): Promise<z.infer<T>> {
  const model = getLanguageModel();

  const result = await withRateLimitRetry(() =>
    generateText({
      model,
      system: options.system,
      prompt: options.prompt,
      temperature: options.temperature ?? 0.2,
      output: Output.object({
        schema: options.schema,
      }),
    }),
  );

  return result.output as z.infer<T>;
}
