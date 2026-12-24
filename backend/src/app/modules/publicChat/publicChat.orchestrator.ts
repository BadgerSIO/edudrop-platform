import { randomUUID } from "crypto";
import { Response } from "express";
import config from "../../../config";
import {
  PUBLIC_CHAT_LIMITS,
  PUBLIC_CHAT_STAGE_LABELS,
  PUBLIC_CHAT_TOOL_STAGES,
} from "./publicChat.constants";
import { PUBLIC_CHAT_SYSTEM_PROMPT } from "./publicChat.prompts";
import {
  createPublicChatProvider,
  MockPublicChatProvider,
} from "./publicChat.providers";
import {
  executePublicChatTool,
  PUBLIC_CHAT_TOOL_DEFINITIONS,
} from "./publicChat.tools";
import {
  ProviderToolCall,
  ProviderToolResult,
  ProviderTurnMessage,
  PublicChatCard,
  PublicChatHistoryMessage,
  PublicChatProvider,
  PublicChatToolCallRecord,
  PublicChatUsage,
  StoredPublicChatRunInput,
} from "./publicChat.types";
import {
  buildProviderMessages,
  calculateClaudeCostUsd,
  sanitizeQuestionForStorage,
} from "./publicChat.utils";
import { PublicChatRun } from "./publicChat.models";
import {
  isAbortLikeError,
  mapProviderError,
  PublicChatError,
} from "./publicChat.errors";

function writeEvent(res: Response, event: string, payload: unknown): boolean {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function toolStageFor(name: string) {
  return (
    PUBLIC_CHAT_TOOL_STAGES[name] || {
      stage: "checking_data",
      running: "Checking EduDrop data…",
      done: "EduDrop data checked",
    }
  );
}

export interface StreamPublicChatInput {
  res: Response;
  sessionId: string;
  message: string;
  history: PublicChatHistoryMessage[];
  signal: AbortSignal;
  isTimedOut: () => boolean;
  isClientClosed: () => boolean;
  provider?: PublicChatProvider;
}

export interface StreamPublicChatResult {
  runId: string;
  status: "completed" | "canceled" | "error" | "blocked";
  usage: PublicChatUsage;
  costUsd: number;
  tools: PublicChatToolCallRecord[];
  recommendationCount: number;
  latencyMs: number;
  errorCode: string | null;
}

/**
 * Runs the tool-calling loop, streams SSE events, and persists only anonymous,
 * sanitized run telemetry. Generated replies and full prompts are never stored.
 */
export async function streamPublicChatRun(
  input: StreamPublicChatInput
): Promise<StreamPublicChatResult> {
  const { res, signal } = input;
  const provider = input.provider || createPublicChatProvider();
  const runId = randomUUID();
  const startedAtMs = Date.now();
  const send = (event: string, payload: unknown) =>
    writeEvent(res, event, payload);

  const history: PublicChatHistoryMessage[] = input.history.slice(
    -PUBLIC_CHAT_LIMITS.maxHistoryMessages
  );
  const providerMessages: ProviderTurnMessage[] = buildProviderMessages(
    history,
    input.message
  );

  const usage: PublicChatUsage = { inputTokens: 0, outputTokens: 0 };
  const toolRecords: PublicChatToolCallRecord[] = [];
  const cards: PublicChatCard[] = [];
  const seenCardIds = new Set<string>();
  let emittedText = false;
  let pendingTurnBreak = false;
  let finalStatus: StreamPublicChatResult["status"] = "error";
  let errorCode: string | null = null;

  const createCallId = () => `tool_${randomUUID().slice(0, 12)}`;

  const streamText = (delta: string) => {
    if (!delta) return;
    if (!emittedText) {
      emittedText = true;
      pendingTurnBreak = false;
      send("status", {
        stage: "composing",
        label: PUBLIC_CHAT_STAGE_LABELS.composing,
      });
    } else if (pendingTurnBreak) {
      pendingTurnBreak = false;
      send("token", { delta: "\n\n" });
    }
    send("token", { delta });
  };

  send("status", {
    stage: "thinking",
    label: PUBLIC_CHAT_STAGE_LABELS.thinking,
  });

  try {
    for (let round = 0; round <= PUBLIC_CHAT_LIMITS.maxToolRounds; round += 1) {
      pendingTurnBreak = emittedText;
      if (signal.aborted) {
        const error = new Error("Aborted");
        error.name = "AbortError";
        throw error;
      }

      const turn = await provider.completeTurn({
        system: PUBLIC_CHAT_SYSTEM_PROMPT,
        messages: providerMessages,
        tools: PUBLIC_CHAT_TOOL_DEFINITIONS,
        maxOutputTokens: PUBLIC_CHAT_LIMITS.maxOutputTokens,
        signal,
        onText: streamText,
      });

      usage.inputTokens += Math.max(0, Number(turn.usage.inputTokens) || 0);
      usage.outputTokens += Math.max(0, Number(turn.usage.outputTokens) || 0);

      if (turn.stopReason === "refusal") {
        throw new PublicChatError(
          "REFUSAL",
          "I can't help with that request. Please ask about EduDrop partner schools, campus needs, or how sponsorship works.",
          { retryable: false, runStatus: "blocked" }
        );
      }

      const toolCalls: ProviderToolCall[] = (turn.toolCalls || []).slice(
        0,
        PUBLIC_CHAT_LIMITS.maxToolCallsPerRound
      );

      if (toolCalls.length === 0) {
        if (!emittedText && round === 0) {
          streamText(PUBLIC_CHAT_STAGE_LABELS.fallback);
        }
        break;
      }

      if (round === PUBLIC_CHAT_LIMITS.maxToolRounds) {
        // Tool budget exhausted: do not execute more tools. If the model only
        // produced tool calls, give the visitor a safe grounded fallback.
        if (!emittedText) streamText(PUBLIC_CHAT_STAGE_LABELS.fallback);
        break;
      }

      const normalizedCalls: ProviderToolCall[] = toolCalls.map((call) => ({
        id: call.id || createCallId(),
        name: String(call.name || "").trim(),
        input:
          call.input && typeof call.input === "object" ? call.input : {},
      }));

      providerMessages.push({
        role: "assistant",
        content: turn.text || "",
        toolCalls: normalizedCalls,
      });

      const toolResults: ProviderToolResult[] = [];
      for (const call of normalizedCalls) {
        const stage = toolStageFor(call.name);
        send("status", {
          stage: stage.stage,
          label: stage.running,
          tool: call.name,
          state: "running",
        });

        const toolStartedAt = Date.now();
        let outcome;
        try {
          outcome = await executePublicChatTool(call.name, call.input);
        } catch (error) {
          console.error("[PublicChat] Tool execution failed:", call.name, error);
          outcome = {
            ok: false,
            output: { error: "Tool execution failed" },
            cards: undefined,
          };
        }
        const durationMs = Math.max(0, Date.now() - toolStartedAt);
        send("status", {
          stage: stage.stage,
          label: outcome.ok ? stage.done : "Could not check EduDrop data",
          tool: call.name,
          state: outcome.ok ? "done" : "error",
        });
        toolRecords.push({
          name: call.name,
          label: outcome.ok ? stage.done : "Tool check failed",
          status: outcome.ok ? "done" : "error",
          durationMs,
        });

        if (Array.isArray(outcome.cards) && outcome.cards.length > 0) {
          for (const card of outcome.cards) {
            if (cards.length >= PUBLIC_CHAT_LIMITS.maxRecommendations) break;
            if (seenCardIds.has(card.id)) continue;
            seenCardIds.add(card.id);
            cards.push(card);
          }
        }

        toolResults.push({
          tool_use_id: call.id,
          name: call.name,
          content: JSON.stringify(outcome.output),
          is_error: !outcome.ok,
        });
      }

      providerMessages.push({
        role: "user",
        content: "",
        toolResults,
      });
    }

    if (cards.length > 0) {
      send("recommendations", { items: cards });
    }
    if (!emittedText) {
      streamText(PUBLIC_CHAT_STAGE_LABELS.fallback);
    }

    finalStatus = "completed";
    errorCode = null;
  } catch (error) {
    if (input.isClientClosed()) {
      finalStatus = "canceled";
      errorCode = "CLIENT_CLOSED";
    } else if (input.isTimedOut()) {
      finalStatus = "error";
      errorCode = "TIMEOUT";
      send("error", {
        code: "TIMEOUT",
        message: "The assistant took too long to respond. Please try again.",
        retryable: true,
      });
    } else if (isAbortLikeError(error)) {
      finalStatus = "canceled";
      errorCode = "ABORTED";
    } else if (error instanceof PublicChatError) {
      finalStatus = error.runStatus;
      errorCode = error.code;
      send("error", {
        code: error.code,
        message: error.message,
        retryable: error.retryable,
      });
    } else {
      const mapped = mapProviderError(error);
      finalStatus = "error";
      errorCode = mapped.code;
      send("error", {
        code: mapped.code,
        message: mapped.message,
        retryable: mapped.retryable,
      });
    }
  }

  const latencyMs = Math.max(0, Date.now() - startedAtMs);
  const costUsd =
    provider.name === "claude"
      ? calculateClaudeCostUsd(usage, config.publicChat.claudePricing)
      : 0;

  const result: StreamPublicChatResult = {
    runId,
    status: finalStatus,
    usage,
    costUsd,
    tools: toolRecords,
    recommendationCount: cards.length,
    latencyMs,
    errorCode,
  };

  await persistPublicChatRun({
    ...result,
    sessionId: input.sessionId,
    question: sanitizeQuestionForStorage(input.message),
    provider: provider.name,
    model: provider.model,
  });

  if (
    finalStatus === "completed" &&
    !input.isClientClosed() &&
    !res.writableEnded &&
    !res.destroyed
  ) {
    send("done", { runId });
  }

  return result;
}

async function persistPublicChatRun(
  input: StreamPublicChatResult &
    Pick<StoredPublicChatRunInput, "sessionId" | "question" | "provider" | "model">
): Promise<void> {
  try {
    await PublicChatRun.create({
      runId: input.runId,
      sessionId: input.sessionId,
      question: input.question,
      status: input.status,
      provider: input.provider,
      model: input.model,
      tools: input.tools,
      inputTokens: input.usage.inputTokens,
      outputTokens: input.usage.outputTokens,
      costUsd: input.costUsd,
      latencyMs: input.latencyMs,
      recommendationCount: input.recommendationCount,
      errorCode: input.errorCode ?? null,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error("[PublicChat] Failed to persist anonymous run:", error);
  }
}

/** Exposed for tests to exercise the deterministic mock provider directly. */
export function createMockProviderForTests(): PublicChatProvider {
  return new MockPublicChatProvider();
}
