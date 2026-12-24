import {
  PUBLIC_CHAT_LIMITS,
  PUBLIC_CHAT_TOOL_STAGES,
} from "./publicChat.constants";
import type {
  PublicChatHistoryMessage,
  ProviderTurnMessage,
} from "./publicChat.types";

export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function roundUsd(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function calculateClaudeCostUsd(
  usage: { inputTokens: number; outputTokens: number },
  pricing: { inputUsdPerMillionTokens: number; outputUsdPerMillionTokens: number }
): number {
  const inputTokens = Math.max(0, Number(usage.inputTokens) || 0);
  const outputTokens = Math.max(0, Number(usage.outputTokens) || 0);
  const cost =
    (inputTokens / 1_000_000) * pricing.inputUsdPerMillionTokens +
    (outputTokens / 1_000_000) * pricing.outputUsdPerMillionTokens;
  return roundUsd(cost);
}

export function estimateReservedCostUsd(
  pricing: { inputUsdPerMillionTokens: number; outputUsdPerMillionTokens: number },
  maxOutputTokens: number = PUBLIC_CHAT_LIMITS.maxOutputTokens
): number {
  return calculateClaudeCostUsd(
    {
      inputTokens: PUBLIC_CHAT_LIMITS.maxReservedInputTokens,
      outputTokens: maxOutputTokens,
    },
    pricing
  );
}

/**
 * Strips obvious personal/contact data before a trimmed question is persisted.
 * The live request still uses the original message; only stored telemetry is
 * sanitized. Assistant replies and full transcripts are never stored.
 */
export function sanitizeQuestionForStorage(question: string): string {
  let value = String(question || "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim();

  value = value.replace(/https?:\/\/\S+/gi, "[link]");
  value = value.replace(
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    "[email]"
  );
  value = value.replace(/\+?\d[\d\s().-]{7,}\d/g, (match) => {
    const digits = match.replace(/\D/g, "");
    return digits.length >= 8 ? "[phone]" : match;
  });

  return value.slice(0, PUBLIC_CHAT_LIMITS.storedQuestionMaxChars).trim();
}

export function sanitizeStoredString(value: string, maxChars: number): string {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function formatUsdCompact(amount: number): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Builds a role-alternating provider conversation from client-supplied history.
 * History is untrusted: roles are restricted, leading assistant messages are
 * dropped, and consecutive same-role messages are merged.
 */
export function buildProviderMessages(
  history: PublicChatHistoryMessage[],
  currentMessage: string
): ProviderTurnMessage[] {
  const normalized: PublicChatHistoryMessage[] = [];

  for (const item of history.slice(-PUBLIC_CHAT_LIMITS.maxHistoryMessages)) {
    if (!item || (item.role !== "user" && item.role !== "assistant")) continue;
    const content = String(item.content || "").trim();
    if (!content) continue;
    if (normalized.length === 0 && item.role !== "user") continue;
    const last = normalized[normalized.length - 1];
    if (last && last.role === item.role) {
      last.content = `${last.content}\n\n${content}`.slice(
        -PUBLIC_CHAT_LIMITS.maxHistoryMessageChars
      );
    } else {
      normalized.push({
        role: item.role,
        content: content.slice(0, PUBLIC_CHAT_LIMITS.maxHistoryMessageChars),
      });
    }
  }

  const current = String(currentMessage || "").trim();
  const last = normalized[normalized.length - 1];
  if (last && last.role === "user") {
    last.content = `${last.content}\n\n${current}`.slice(
      -PUBLIC_CHAT_LIMITS.maxHistoryMessageChars
    );
  } else {
    normalized.push({ role: "user", content: current });
  }

  return normalized.map((item) => ({
    role: item.role,
    content: item.content,
  }));
}

export function toolStage(name: string) {
  return PUBLIC_CHAT_TOOL_STAGES[name];
}
