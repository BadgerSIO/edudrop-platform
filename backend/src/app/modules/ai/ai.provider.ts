import { randomUUID } from "crypto";
import config from "../../../config";
import { AI_LIMITS } from "./ai.constants";

export interface GeminiFunctionCall {
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
}

export interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
  functionCall?: GeminiFunctionCall;
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
  };
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface GeminiToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface GeminiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface GeminiStreamResult {
  text: string;
  functionCalls: GeminiToolCall[];
  modelParts: GeminiPart[];
  usage: GeminiUsage;
  finishReason?: string;
}

export interface GeminiStreamInput {
  contents: GeminiContent[];
  systemPrompt: string;
  tools: GeminiToolDeclaration[];
  signal?: AbortSignal;
  onToken: (text: string) => void;
}

export interface GeminiStructuredInput {
  systemPrompt: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  inlineDocument?: {
    mimeType: string;
    data: string;
  };
  signal?: AbortSignal;
  maxOutputTokens?: number;
}

export interface GeminiStructuredResult {
  data: unknown;
  rawText: string;
  usage: GeminiUsage;
  finishReason?: string;
}

export class AiProviderError extends Error {
  code: string;
  retryable: boolean;
  statusCode: number;

  constructor(
    code: string,
    message: string,
    retryable: boolean,
    statusCode = 502
  ) {
    super(message);
    this.name = "AiProviderError";
    this.code = code;
    this.retryable = retryable;
    this.statusCode = statusCode;
  }
}

export function isAiConfigured(): boolean {
  return Boolean(config.gemini.apiKey && config.gemini.model);
}

function mapProviderError(status: number, providerMessage?: string): AiProviderError {
  const message = String(providerMessage || "");
  if (status === 429) {
    return new AiProviderError(
      "AI_RATE_LIMITED",
      "The AI service is handling a lot of requests right now. Please wait a moment and try again.",
      true,
      429
    );
  }
  if (status === 401 || status === 403) {
    return new AiProviderError(
      "AI_AUTH_FAILED",
      "The AI service rejected the server credentials. Please check the Gemini API configuration.",
      false,
      503
    );
  }
  if (status === 400) {
    const lower = message.toLowerCase();
    if (lower.includes("api key") || lower.includes("api_key")) {
      return new AiProviderError(
        "AI_AUTH_FAILED",
        "The AI service rejected the server credentials. Please check the Gemini API configuration.",
        false,
        503
      );
    }
    return new AiProviderError(
      "AI_BAD_REQUEST",
      "The AI service could not process that request. Please try rephrasing your question.",
      false,
      400
    );
  }
  if (status >= 500) {
    return new AiProviderError(
      "AI_UNAVAILABLE",
      "The AI service is temporarily unavailable. Please try again shortly.",
      true,
      502
    );
  }
  return new AiProviderError(
    "AI_PROVIDER_ERROR",
    "The AI service could not complete the request. Please try again.",
    true,
    502
  );
}

function sanitizePart(raw: unknown): GeminiPart | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const part: GeminiPart = {};

  if (typeof source.text === "string") part.text = source.text;
  if (typeof source.thought === "boolean") part.thought = source.thought;
  if (typeof source.thoughtSignature === "string") {
    part.thoughtSignature = source.thoughtSignature;
  }
  if (source.functionCall && typeof source.functionCall === "object") {
    const fc = source.functionCall as Record<string, unknown>;
    part.functionCall = {
      ...(typeof fc.id === "string" ? { id: fc.id } : {}),
      ...(typeof fc.name === "string" ? { name: fc.name } : {}),
      ...(fc.args && typeof fc.args === "object"
        ? { args: fc.args as Record<string, unknown> }
        : {}),
    };
  }

  return Object.keys(part).length > 0 ? part : null;
}

function extractSseData(block: string): string | null {
  const dataLines = block
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart());

  if (dataLines.length === 0) return null;
  const payload = dataLines.join("\n").trim();
  if (!payload || payload === "[DONE]") return null;
  return payload;
}

export async function streamGeminiContent(
  input: GeminiStreamInput
): Promise<GeminiStreamResult> {
  if (!isAiConfigured()) {
    throw new AiProviderError(
      "AI_NOT_CONFIGURED",
      "AI Copilot is not configured on this server.",
      false,
      503
    );
  }

  const model = config.gemini.model;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config.gemini.apiKey)}`;

  const requestBody = {
    systemInstruction: { parts: [{ text: input.systemPrompt }] },
    contents: input.contents,
    tools: [{ functionDeclarations: input.tools }],
    generationConfig: {
      temperature: 0.25,
      topP: 0.9,
      maxOutputTokens: 2048,
    },
  };

  const controller = new AbortController();
  let timedOut = false;

  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AI_LIMITS.providerTimeoutMs);

  const onExternalAbort = () => controller.abort();
  if (input.signal) {
    if (input.signal.aborted) {
      controller.abort();
    } else {
      input.signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!response.ok) {
      let providerMessage = "";
      try {
        const rawText = await response.text();
        try {
          const parsed = JSON.parse(rawText);
          providerMessage = parsed?.error?.message || rawText;
        } catch {
          providerMessage = rawText;
        }
      } catch {
        providerMessage = "";
      }
      console.error(
        `[AI] Gemini request failed (${response.status}): ${providerMessage.slice(0, 240)}`
      );
      throw mapProviderError(response.status, providerMessage);
    }

    if (!response.body) {
      throw new AiProviderError(
        "AI_NO_STREAM",
        "The AI service did not return a streaming response. Please try again.",
        true,
        502
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = "";
    let text = "";
    let finishReason: string | undefined;
    let blockedReason: string | undefined;
    const functionCalls: GeminiToolCall[] = [];
    const modelParts: GeminiPart[] = [];
    const usage: GeminiUsage = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    };

    const processPayload = (payloadText: string) => {
      let payload: any;
      try {
        payload = JSON.parse(payloadText);
      } catch {
        return;
      }

      if (payload?.error) {
        const status = Number(payload.error.code) || 502;
        console.error(
          `[AI] Gemini stream error (${status}): ${String(payload.error.message || "").slice(0, 240)}`
        );
        throw mapProviderError(status, payload.error.message);
      }

      if (payload?.promptFeedback?.blockReason) {
        blockedReason = String(payload.promptFeedback.blockReason);
      }

      const usageMeta = payload?.usageMetadata;
      if (usageMeta) {
        if (typeof usageMeta.promptTokenCount === "number") {
          usage.promptTokens = usageMeta.promptTokenCount;
        }
        if (typeof usageMeta.candidatesTokenCount === "number") {
          usage.completionTokens = usageMeta.candidatesTokenCount;
        }
        if (typeof usageMeta.totalTokenCount === "number") {
          usage.totalTokens = usageMeta.totalTokenCount;
        }
      }

      const candidates = Array.isArray(payload?.candidates)
        ? payload.candidates
        : [];
      const candidate = candidates[0];
      if (!candidate) return;

      if (typeof candidate.finishReason === "string") {
        finishReason = candidate.finishReason;
      }

      const parts = Array.isArray(candidate?.content?.parts)
        ? candidate.content.parts
        : [];

      for (const rawPart of parts) {
        const part = sanitizePart(rawPart);
        if (!part) continue;
        modelParts.push(part);

        if (typeof part.text === "string" && part.text.length > 0) {
          if (!part.thought) {
            text += part.text;
            input.onToken(part.text);
          }
        }

        if (part.functionCall && typeof part.functionCall.name === "string") {
          functionCalls.push({
            id:
              typeof part.functionCall.id === "string" && part.functionCall.id
                ? part.functionCall.id
                : randomUUID(),
            name: part.functionCall.name,
            args:
              part.functionCall.args &&
              typeof part.functionCall.args === "object"
                ? part.functionCall.args
                : {},
          });
        }
      }
    };

    const processBlock = (block: string) => {
      const payloadText = extractSseData(block);
      if (!payloadText) return;
      processPayload(payloadText);
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      while (true) {
        const match = /\r?\n\r?\n/.exec(buffer);
        if (!match || match.index === undefined) break;
        const block = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        processBlock(block);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processBlock(buffer);
    }

    if (!finishReason && !text && functionCalls.length === 0) {
      blockedReason = blockedReason || "EMPTY_RESPONSE";
    }

    if (
      (blockedReason || finishReason === "SAFETY") &&
      !text.trim() &&
      functionCalls.length === 0
    ) {
      throw new AiProviderError(
        "AI_BLOCKED",
        "The AI response was blocked by safety filters. Please rephrase your question.",
        false,
        422
      );
    }

    if (!usage.totalTokens) {
      usage.totalTokens = usage.promptTokens + usage.completionTokens;
    }

    return {
      text,
      functionCalls,
      modelParts,
      usage,
      finishReason,
    };
  } catch (error) {
    if (error instanceof AiProviderError) throw error;

    if (timedOut) {
      throw new AiProviderError(
        "AI_TIMEOUT",
        "The AI service took too long to respond. Please try again.",
        true,
        504
      );
    }

    if (input.signal?.aborted) {
      throw new AiProviderError(
        "AI_ABORTED",
        "The request was cancelled.",
        true,
        499
      );
    }

    console.error("[AI] Gemini transport error:", error);
    throw new AiProviderError(
      "AI_NETWORK",
      "Could not reach the AI service. Please check the connection and try again.",
      true,
      502
    );
  } finally {
    clearTimeout(timeout);
    if (input.signal) {
      input.signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function usageFromMetadata(meta: any): GeminiUsage {
  const usage: GeminiUsage = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
  };
  if (meta) {
    if (typeof meta.promptTokenCount === "number") {
      usage.promptTokens = meta.promptTokenCount;
    }
    if (typeof meta.candidatesTokenCount === "number") {
      usage.completionTokens = meta.candidatesTokenCount;
    }
    if (typeof meta.totalTokenCount === "number") {
      usage.totalTokens = meta.totalTokenCount;
    }
  }
  if (!usage.totalTokens) {
    usage.totalTokens = usage.promptTokens + usage.completionTokens;
  }
  return usage;
}

function parseStructuredJson(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fence ? fence[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        // Fall through to the normalized provider error below.
      }
    }
    throw new AiProviderError(
      "AI_BAD_RESPONSE",
      "The AI service returned an unreadable extraction. Please try again.",
      true,
      502
    );
  }
}

export async function generateGeminiStructured(
  input: GeminiStructuredInput
): Promise<GeminiStructuredResult> {
  if (!isAiConfigured()) {
    throw new AiProviderError(
      "AI_NOT_CONFIGURED",
      "AI Copilot is not configured on this server.",
      false,
      503
    );
  }

  const model = config.gemini.model;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(config.gemini.apiKey)}`;

  const parts: GeminiPart[] = [];
  if (input.inlineDocument) {
    parts.push({
      inlineData: {
        mimeType: input.inlineDocument.mimeType,
        data: input.inlineDocument.data,
      },
    });
  }
  parts.push({ text: input.prompt });

  const requestBody = {
    systemInstruction: { parts: [{ text: input.systemPrompt }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature: 0.1,
      topP: 0.9,
      maxOutputTokens: input.maxOutputTokens || 4096,
      responseMimeType: "application/json",
      responseSchema: input.responseSchema,
    },
  };

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AI_LIMITS.providerTimeoutMs);

  const onExternalAbort = () => controller.abort();
  if (input.signal) {
    if (input.signal.aborted) {
      controller.abort();
    } else {
      input.signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!response.ok) {
      let providerMessage = "";
      try {
        const rawText = await response.text();
        try {
          const parsed = JSON.parse(rawText);
          providerMessage = parsed?.error?.message || rawText;
        } catch {
          providerMessage = rawText;
        }
      } catch {
        providerMessage = "";
      }
      console.error(
        `[AI] Gemini structured request failed (${response.status}): ${providerMessage.slice(0, 240)}`
      );
      throw mapProviderError(response.status, providerMessage);
    }

    let payload: any;
    try {
      payload = await response.json();
    } catch {
      throw new AiProviderError(
        "AI_BAD_RESPONSE",
        "The AI service returned an unreadable extraction. Please try again.",
        true,
        502
      );
    }

    const blockReason = payload?.promptFeedback?.blockReason;
    const candidate = Array.isArray(payload?.candidates)
      ? payload.candidates[0]
      : null;
    const finishReason =
      typeof candidate?.finishReason === "string"
        ? candidate.finishReason
        : undefined;
    const responseParts = Array.isArray(candidate?.content?.parts)
      ? candidate.content.parts
      : [];
    const rawText = responseParts
      .filter(
        (part: any) => part && typeof part.text === "string" && !part.thought
      )
      .map((part: any) => part.text)
      .join("");
    const usage = usageFromMetadata(payload?.usageMetadata);

    if (
      (!rawText.trim() && (blockReason || finishReason === "SAFETY")) ||
      finishReason === "SAFETY"
    ) {
      throw new AiProviderError(
        "AI_BLOCKED",
        "The AI response was blocked by safety filters. Please try a different document.",
        false,
        422
      );
    }

    if (!rawText.trim()) {
      throw new AiProviderError(
        "AI_EMPTY_RESPONSE",
        "The AI service returned an empty extraction. Please try again.",
        true,
        502
      );
    }

    const data = parseStructuredJson(rawText);
    return { data, rawText, usage, finishReason };
  } catch (error) {
    if (error instanceof AiProviderError) throw error;

    if (timedOut) {
      throw new AiProviderError(
        "AI_TIMEOUT",
        "The AI service took too long to read that document. Please try again.",
        true,
        504
      );
    }

    if (input.signal?.aborted) {
      throw new AiProviderError(
        "AI_ABORTED",
        "The request was cancelled.",
        true,
        499
      );
    }

    console.error("[AI] Gemini structured transport error:", error);
    throw new AiProviderError(
      "AI_NETWORK",
      "Could not reach the AI service. Please check the connection and try again.",
      true,
      502
    );
  } finally {
    clearTimeout(timeout);
    if (input.signal) {
      input.signal.removeEventListener("abort", onExternalAbort);
    }
  }
}
