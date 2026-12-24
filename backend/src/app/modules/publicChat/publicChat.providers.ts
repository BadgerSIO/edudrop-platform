import { randomUUID } from "crypto";
import Anthropic from "@anthropic-ai/sdk";
import config from "../../../config";
import {
  PUBLIC_CHAT_LIMITS,
  PUBLIC_CHAT_STAGE_LABELS,
  PUBLIC_CHAT_TOOL_NAMES,
} from "./publicChat.constants";
import { mapProviderError, PublicChatError } from "./publicChat.errors";
import {
  ProviderToolCall,
  ProviderToolResult,
  ProviderTurnInput,
  ProviderTurnMessage,
  ProviderTurnResult,
  PublicChatProvider,
  PublicChatUsage,
} from "./publicChat.types";

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(String(text || "").length / 4));
}

function abortError(): Error {
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

function emitMockChunks(
  text: string,
  onText: (delta: string) => void,
  signal?: AbortSignal
): void {
  if (!text) return;
  const chunks = text.match(/[\s\S]{1,36}/g) || [text];
  for (const chunk of chunks) {
    if (signal?.aborted) throw abortError();
    onText(chunk);
  }
}

function serializeMessagesForEstimate(
  system: string,
  messages: ProviderTurnMessage[]
): string {
  return `${system}\n${messages
    .map((message) =>
      JSON.stringify({
        role: message.role,
        content: message.content,
        toolCalls: message.toolCalls,
        toolResults: message.toolResults,
      })
    )
    .join("\n")}`;
}

function lastUserMessage(messages: ProviderTurnMessage[]): ProviderTurnMessage | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === "user" && message.content.trim()) return message;
  }
  return null;
}

function lastToolResults(messages: ProviderTurnMessage[]): ProviderToolResult[] | null {
  const last = messages[messages.length - 1];
  if (last && Array.isArray(last.toolResults) && last.toolResults.length > 0) {
    return last.toolResults;
  }
  return null;
}

function safeParse(value: string): any {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

const GREETING_PATTERN =
  /^(hi|hello|hey|hi there|hello there|good (morning|afternoon|evening)|thanks|thank you|thank you so much|ok|okay|great)[\s!,.?]*$/i;

const KNOWLEDGE_PATTERN =
  /\b(how|why|what|when|where|who|ship|shipping|deliver|delivery|track|order|pay|payment|checkout|join|onboard|bulk|corporate|donat|sponsor|fund|funds|money|fee|fees|tax|receipt|invoice|contact|help|account|policy|policies|faq|refund|privacy|data|transparen|allocat|work|works)\b/i;

const PRODUCT_PATTERN =
  /\b(water dispenser|dispenser|spring water|water|sanitizer|paper towel|paper towels|tissue|soap|mask|masks|supplies|supply|catalog|product|products|price|prices|cost|costs)\b/i;

const SCHOOL_PATTERN = /\b(school|schools|campus|campuses|partner|partners)\b/i;
const NEED_PATTERN = /\b(need|needs|needed|unmet|urgent|priority|most needed|shortage)\b/i;

function extractKeyword(message: string, pattern: RegExp): string | undefined {
  const match = message.match(pattern);
  return match ? match[0].toLowerCase() : undefined;
}

/**
 * Deterministic offline provider used for local development and automated
 * tests. It follows the same tool-calling contract as the Claude provider:
 * search tools first, then recommend_items, then a final grounded answer.
 */
export class MockPublicChatProvider implements PublicChatProvider {
  readonly name = "mock" as const;
  readonly model = "mock-1";

  async completeTurn(input: ProviderTurnInput): Promise<ProviderTurnResult> {
    if (input.signal?.aborted) throw abortError();

    const inputEstimate = estimateTokens(
      serializeMessagesForEstimate(input.system, input.messages)
    );
    const results = lastToolResults(input.messages);

    if (results) {
      const named = results.map((result) => ({
        result,
        parsed: safeParse(result.content),
      }));
      const recommendResult = named.find(
        (entry) => entry.result.name === PUBLIC_CHAT_TOOL_NAMES.recommendItems
      );

      if (recommendResult) {
        const count = Number(recommendResult.parsed?.recommendedCount || 0);
        const text =
          count > 0
            ? `I found ${count} relevant ${
                count === 1 ? "option" : "options"
              } from EduDrop's live data and added ${
                count === 1 ? "it" : "them"
              } as ${
                count === 1 ? "a card" : "cards"
              } below. Each card links to the verified page so you can review details before sponsoring.`
            : PUBLIC_CHAT_STAGE_LABELS.fallback;
        emitMockChunks(text, input.onText, input.signal);
        return {
          text,
          toolCalls: [],
          usage: {
            inputTokens: inputEstimate,
            outputTokens: estimateTokens(text),
          },
          stopReason: "end_turn",
        };
      }

      const knowledgeEntry = named.find(
        (entry) => entry.result.name === PUBLIC_CHAT_TOOL_NAMES.searchKnowledge
      );
      const recommendationItems: Array<Record<string, unknown>> = [];

      for (const entry of named) {
        if (entry.result.name === PUBLIC_CHAT_TOOL_NAMES.searchProducts) {
          const products = Array.isArray(entry.parsed?.products)
            ? entry.parsed.products
            : [];
          for (const product of products.slice(0, 3)) {
            recommendationItems.push({
              kind: "product",
              slug: product.slug,
              reason: `Active catalog item: ${product.title}${
                product.priceLabel ? ` (${product.priceLabel})` : ""
              }.`,
            });
          }
        } else if (entry.result.name === PUBLIC_CHAT_TOOL_NAMES.searchSchools) {
          const schools = Array.isArray(entry.parsed?.schools)
            ? entry.parsed.schools
            : [];
          for (const school of schools.slice(0, 3)) {
            recommendationItems.push({
              kind: "school",
              slug: school.slug,
              reason: `Verified partner school${
                school.city ? ` in ${school.city}` : ""
              } with ${Number(school.unmetNeedsCount || 0)} open campus need${
                Number(school.unmetNeedsCount || 0) === 1 ? "" : "s"
              }.`,
            });
          }
        } else if (entry.result.name === PUBLIC_CHAT_TOOL_NAMES.searchUnmetNeeds) {
          const needs = Array.isArray(entry.parsed?.needs)
            ? entry.parsed.needs
            : [];
          for (const record of needs.slice(0, 3)) {
            const schoolSlug = record?.school?.slug;
            if (!schoolSlug) continue;
            const productSlug =
              record?.need?.productSlug || record?.product?.slug || undefined;
            if (!productSlug && !record?.need?.itemTitle) continue;
            recommendationItems.push({
              kind: "need",
              slug: schoolSlug,
              productSlug,
              itemTitle: record?.need?.itemTitle,
              reason: `Open campus need at ${record?.school?.name || "a partner school"}: ${Number(
                record?.need?.remainingQuantity || 0
              )} remaining${
                record?.need?.priority ? ` (${record.need.priority} priority)` : ""
              }.`,
            });
          }
        } else if (entry.result.name === PUBLIC_CHAT_TOOL_NAMES.getSchoolDetails) {
          const school = entry.parsed?.school;
          if (school?.slug) {
            recommendationItems.push({
              kind: "school",
              slug: school.slug,
              reason: `Verified partner school${
                school.city ? ` in ${school.city}` : ""
              }.`,
            });
          }
        }
      }

      if (recommendationItems.length > 0) {
        const toolCalls: ProviderToolCall[] = [
          {
            id: `mock_${randomUUID().slice(0, 8)}`,
            name: PUBLIC_CHAT_TOOL_NAMES.recommendItems,
            input: {
              items: recommendationItems.slice(
                0,
                PUBLIC_CHAT_LIMITS.maxRecommendations
              ),
            },
          },
        ];
        return {
          text: "",
          toolCalls,
          usage: { inputTokens: inputEstimate, outputTokens: 0 },
          stopReason: "tool_use",
        };
      }

      if (knowledgeEntry) {
        const entries = Array.isArray(knowledgeEntry.parsed?.entries)
          ? knowledgeEntry.parsed.entries
          : [];
        const text =
          entries.length > 0
            ? entries
                .slice(0, 2)
                .map((entry: any) => String(entry.text || "").trim())
                .filter(Boolean)
                .join("\n\n")
            : PUBLIC_CHAT_STAGE_LABELS.fallback;
        emitMockChunks(text, input.onText, input.signal);
        return {
          text,
          toolCalls: [],
          usage: {
            inputTokens: inputEstimate,
            outputTokens: estimateTokens(text),
          },
          stopReason: "end_turn",
        };
      }

      const sawToolError = named.some((entry) => entry.result.is_error);
      const fallback = PUBLIC_CHAT_STAGE_LABELS.fallback;
      const text = sawToolError
        ? "I couldn't check EduDrop's live data for that just now. Please try again, or visit /contact for help."
        : fallback;
      emitMockChunks(text, input.onText, input.signal);
      return {
        text,
        toolCalls: [],
        usage: { inputTokens: inputEstimate, outputTokens: estimateTokens(text) },
        stopReason: "end_turn",
      };
    }

    const userMessage = lastUserMessage(input.messages);
    const message = String(userMessage?.content || "").trim();

    if (GREETING_PATTERN.test(message)) {
      const text =
        "Hi! I'm the EduDrop Assistant. I can help you explore verified partner schools, open campus needs, and catalog supplies, or explain how EduDrop sponsorship works. What would you like to know?";
      emitMockChunks(text, input.onText, input.signal);
      return {
        text,
        toolCalls: [],
        usage: { inputTokens: inputEstimate, outputTokens: estimateTokens(text) },
        stopReason: "end_turn",
      };
    }

    const toolCalls: ProviderToolCall[] = [];
    const addCall = (name: string, args: Record<string, unknown>) => {
      toolCalls.push({
        id: `mock_${randomUUID().slice(0, 8)}`,
        name,
        input: args,
      });
    };

    const wantsSchool = SCHOOL_PATTERN.test(message);
    const wantsNeed = NEED_PATTERN.test(message);
    const wantsProduct = PRODUCT_PATTERN.test(message);
    const wantsKnowledge = KNOWLEDGE_PATTERN.test(message);

    if (wantsSchool) {
      addCall(PUBLIC_CHAT_TOOL_NAMES.searchSchools, {
        limit: PUBLIC_CHAT_LIMITS.maxRecommendations,
      });
    }
    if (wantsNeed) {
      addCall(PUBLIC_CHAT_TOOL_NAMES.searchUnmetNeeds, {
        limit: PUBLIC_CHAT_LIMITS.maxRecommendations,
      });
    }
    if (wantsProduct) {
      const keyword = extractKeyword(message, PRODUCT_PATTERN);
      addCall(PUBLIC_CHAT_TOOL_NAMES.searchProducts, {
        ...(keyword ? { query: keyword } : {}),
        limit: PUBLIC_CHAT_LIMITS.maxRecommendations,
      });
    }
    if (wantsKnowledge || toolCalls.length === 0) {
      addCall(PUBLIC_CHAT_TOOL_NAMES.searchKnowledge, {
        query: message.slice(0, 200),
      });
    }

    return {
      text: "",
      toolCalls: toolCalls.slice(0, PUBLIC_CHAT_LIMITS.maxToolCallsPerRound),
      usage: { inputTokens: inputEstimate, outputTokens: 0 },
      stopReason: toolCalls.length > 0 ? "tool_use" : "end_turn",
    };
  }
}

function mapMessagesToAnthropic(messages: ProviderTurnMessage[]): any[] {
  const output: any[] = [];
  for (const message of messages) {
    if (message.role === "assistant") {
      const blocks: any[] = [];
      if (message.content && message.content.trim()) {
        blocks.push({ type: "text", text: message.content });
      }
      for (const call of message.toolCalls || []) {
        blocks.push({
          type: "tool_use",
          id: call.id,
          name: call.name,
          input:
            call.input && typeof call.input === "object" ? call.input : {},
        });
      }
      output.push({
        role: "assistant",
        content: blocks.length > 0 ? blocks : message.content || " ",
      });
      continue;
    }

    if (Array.isArray(message.toolResults) && message.toolResults.length > 0) {
      output.push({
        role: "user",
        content: message.toolResults.map((result) => ({
          type: "tool_result",
          tool_use_id: result.tool_use_id,
          content: result.content,
          is_error: Boolean(result.is_error),
        })),
      });
      continue;
    }

    output.push({ role: "user", content: message.content });
  }
  return output;
}

/**
 * Claude adapter using the official Anthropic SDK Messages streaming API.
 * API keys are read server-side only and never logged or sent to the browser.
 */
export class ClaudePublicChatProvider implements PublicChatProvider {
  readonly name = "claude" as const;
  readonly model: string;
  private client: Anthropic | null = null;

  constructor() {
    this.model = config.publicChat.claudeModel;
  }

  private getClient(): Anthropic {
    if (!config.publicChat.anthropicApiKey) {
      throw new PublicChatError(
        "NOT_CONFIGURED",
        "The assistant is not configured correctly on this server.",
        { retryable: false, httpStatus: 503 }
      );
    }
    if (!this.client) {
      this.client = new Anthropic({
        apiKey: config.publicChat.anthropicApiKey,
        maxRetries: 0,
        timeout: PUBLIC_CHAT_LIMITS.providerTimeoutMs,
      });
    }
    return this.client;
  }

  async completeTurn(input: ProviderTurnInput): Promise<ProviderTurnResult> {
    const client = this.getClient();
    const controller = new AbortController();
    let providerTimedOut = false;
    const timeout = setTimeout(() => {
      providerTimedOut = true;
      controller.abort();
    }, PUBLIC_CHAT_LIMITS.providerTimeoutMs);

    const onExternalAbort = () => controller.abort();
    if (input.signal) {
      if (input.signal.aborted) controller.abort();
      else input.signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    try {
      const stream = client.messages.stream(
        {
          model: this.model,
          max_tokens: Math.min(
            input.maxOutputTokens,
            PUBLIC_CHAT_LIMITS.maxOutputTokens
          ),
          // Keep the fixed 700-token budget for the answer and tool arguments.
          // Newer Claude models may otherwise spend it on hidden thinking and
          // truncate a tool call before its arguments are complete.
          thinking: { type: "disabled" },
          system: input.system,
          messages: mapMessagesToAnthropic(input.messages),
          tools: input.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            input_schema: tool.input_schema,
          })),
        },
        { signal: controller.signal }
      );

      let streamedText = "";
      stream.on("text", (delta: string) => {
        if (!delta) return;
        streamedText += delta;
        input.onText(delta);
      });

      const finalMessage: any = await stream.finalMessage();
      const rawContent = Array.isArray(finalMessage?.content)
        ? finalMessage.content
        : [];
      const finalText = rawContent
        .filter((block: any) => block?.type === "text" && typeof block.text === "string")
        .map((block: any) => block.text)
        .join("");
      const text = finalText || streamedText;
      if (!streamedText && text) {
        input.onText(text);
      }

      const toolCalls: ProviderToolCall[] = rawContent
        .filter((block: any) => block?.type === "tool_use")
        .map((block: any) => ({
          id: String(block.id || randomUUID()),
          name: String(block.name || ""),
          input:
            block.input && typeof block.input === "object"
              ? (block.input as Record<string, unknown>)
              : {},
        }))
        .filter((call: ProviderToolCall) => Boolean(call.name));

      const usage: PublicChatUsage = {
        inputTokens: Math.max(
          0,
          Number(finalMessage?.usage?.input_tokens || 0) +
            Number(finalMessage?.usage?.cache_creation_input_tokens || 0) +
            Number(finalMessage?.usage?.cache_read_input_tokens || 0)
        ),
        outputTokens: Math.max(
          0,
          Number(finalMessage?.usage?.output_tokens || 0)
        ),
      };

      return {
        text,
        toolCalls,
        usage,
        stopReason: finalMessage?.stop_reason || undefined,
      };
    } catch (error) {
      if (providerTimedOut) {
        throw new PublicChatError(
          "PROVIDER_TIMEOUT",
          "The assistant took too long to respond. Please try again.",
          { retryable: true, httpStatus: 504 }
        );
      }
      if (input.signal?.aborted) throw error;
      throw mapProviderError(error);
    } finally {
      clearTimeout(timeout);
      if (input.signal) {
        input.signal.removeEventListener("abort", onExternalAbort);
      }
    }
  }
}

export function createPublicChatProvider(): PublicChatProvider {
  if (config.publicChat.provider === "claude") {
    return new ClaudePublicChatProvider();
  }
  return new MockPublicChatProvider();
}
