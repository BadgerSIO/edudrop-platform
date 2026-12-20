import { randomUUID } from "crypto";
import { Response } from "express";
import httpStatus from "http-status";
import config from "../../../config";
import ApiError from "../../../error/ApiError";
import { AI_LIMITS, AiRunMode } from "./ai.constants";
import { AiConversation, AiRun } from "./ai.models";
import { buildDonorSystemPrompt } from "./ai.prompts";
import {
  AiProviderError,
  GeminiContent,
  GeminiToolDeclaration,
  GeminiUsage,
  isAiConfigured,
  streamGeminiContent,
} from "./ai.provider";
import { logAudit } from "./ai.service";
import {
  AiToolContext,
  DONOR_TOOL_DECLARATIONS,
  executeDonorTool,
  getToolLabel,
  summarizeToolArgs,
  ToolOutcome,
} from "./ai.tools";
import {
  AiStoredMessage,
  AiStoredToolCall,
  RecommendationArtifact,
} from "./ai.types";
import { Donar } from "../donar/donar.model";

class AiAgentError extends Error {
  code: string;
  retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = "AiAgentError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface PrepareDonorRunInput {
  email: string;
  user: any;
  message: string;
  mode: AiRunMode;
  conversationId?: string;
}

export interface PreparedDonorRun {
  runId: string;
  conversationId: string;
  history: GeminiContent[];
  message: string;
  mode: AiRunMode;
  email: string;
  user: any;
  donorFirstName: string;
  startedAt: Date;
  startedAtMs: number;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function writeEvent(res: Response, event: string, payload: unknown): boolean {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

export async function prepareDonorRun(
  input: PrepareDonorRunInput
): Promise<PreparedDonorRun> {
  if (!isAiConfigured()) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      "AI Copilot is not configured on this server. Add GEMINI_API_KEY to the backend environment to enable it."
    );
  }

  const user = input.user;
  if (!user?._id) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "Unauthorized");
  }
  const email = String(input.email || user.email || "").trim().toLowerCase();
  if (!email) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "Unauthorized");
  }

  let conversation: any = null;
  if (input.conversationId) {
    conversation = await AiConversation.findOne({
      _id: input.conversationId,
      user: user._id,
      role: "donar",
    }).lean();
    if (!conversation) {
      throw new ApiError(httpStatus.NOT_FOUND, "Conversation not found");
    }
  }

  const existingMessages = Array.isArray(conversation?.messages)
    ? conversation.messages
    : [];
  const historyMessages = existingMessages.slice(-AI_LIMITS.maxHistoryMessages);
  const history: GeminiContent[] = historyMessages
    .filter(
      (message: any) =>
        (message?.role === "user" || message?.role === "assistant") &&
        typeof message?.content === "string" &&
        message.content.trim().length > 0
    )
    .map((message: any) => ({
      role: message.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: message.content.trim().slice(0, 4000) }],
    }));

  const now = new Date();
  const userMessage: AiStoredMessage = {
    id: randomUUID(),
    role: "user",
    content: input.message,
    runId: null,
    artifact: null,
    tools: [],
    createdAt: now,
  };

  let conversationId: string;
  if (conversation) {
    conversationId = String(conversation._id);
    await AiConversation.updateOne(
      { _id: conversation._id },
      {
        $push: {
          messages: {
            $each: [userMessage],
            $slice: -AI_LIMITS.maxStoredMessages,
          },
        },
        $set: { lastMessageAt: now, mode: input.mode },
      }
    );
  } else {
    const created = await AiConversation.create({
      user: user._id,
      role: "donar",
      mode: input.mode,
      title: input.message.replace(/\s+/g, " ").trim().slice(0, 80),
      messages: [userMessage],
      lastMessageAt: now,
    });
    conversationId = String(created._id);
  }

  const run = await AiRun.create({
    user: user._id,
    role: "donar",
    mode: input.mode,
    conversationId,
    userMessage: input.message,
    status: "running",
    model: config.gemini.model,
    startedAt: now,
  });

  const donorOr: any[] = [
    { email: { $regex: `^${escapeRegex(email)}$`, $options: "i" } },
  ];
  if (user.donar) donorOr.unshift({ _id: user.donar });
  const donor = await Donar.findOne({ $or: donorOr })
    .select("name.firstName")
    .lean();

  void logAudit({
    actor: user._id,
    actorRole: "donar",
    action: "ai.run.started",
    entityType: "AiRun",
    entityId: String(run._id),
    metadata: { mode: input.mode, model: config.gemini.model },
  });

  return {
    runId: String(run._id),
    conversationId,
    history,
    message: input.message,
    mode: input.mode,
    email,
    user,
    donorFirstName: donor?.name?.firstName || "there",
    startedAt: now,
    startedAtMs: Date.now(),
  };
}

export async function streamPreparedDonorRun(input: {
  res: Response;
  prepared: PreparedDonorRun;
  signal: AbortSignal;
  isTimedOut: () => boolean;
}): Promise<void> {
  const { res, prepared, signal, isTimedOut } = input;
  const send = (event: string, payload: unknown) => writeEvent(res, event, payload);

  const usage: GeminiUsage = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
  };
  const toolCalls: AiStoredToolCall[] = [];
  let artifact: RecommendationArtifact | null = null;
  let assistantText = "";
  let answerReady = false;

  try {
    send("run_started", {
      runId: prepared.runId,
      conversationId: prepared.conversationId,
      mode: prepared.mode,
    });
    send("step", {
      id: "understand",
      label: "Understanding your request",
      status: "running",
    });

    let understandClosed = false;
    let composeOpen = false;

    const closeUnderstand = () => {
      if (understandClosed) return;
      understandClosed = true;
      send("step", {
        id: "understand",
        label: "Understanding your request",
        status: "done",
      });
    };

    const openCompose = () => {
      if (composeOpen) return;
      composeOpen = true;
      send("step", {
        id: "compose",
        label: "Writing your answer",
        status: "running",
      });
    };

    const closeCompose = () => {
      if (!composeOpen) return;
      composeOpen = false;
      send("step", {
        id: "compose",
        label: "Writing your answer",
        status: "done",
      });
    };

    const systemPrompt = buildDonorSystemPrompt({
      mode: prepared.mode,
      donorFirstName: prepared.donorFirstName,
    });
    const toolDeclarations: GeminiToolDeclaration[] = DONOR_TOOL_DECLARATIONS;
    const contents: GeminiContent[] = [
      ...prepared.history,
      { role: "user", parts: [{ text: prepared.message }] },
    ];
    const toolContext: AiToolContext = {
      email: prepared.email,
      user: prepared.user,
      role: "donar",
    };

    for (let round = 0; round <= AI_LIMITS.maxToolRounds; round += 1) {
      const result = await streamGeminiContent({
        contents,
        systemPrompt,
        tools: toolDeclarations,
        signal,
        onToken: (delta) => {
          if (!delta) return;
          closeUnderstand();
          openCompose();
          assistantText += delta;
          send("token", { delta });
        },
      });

      usage.promptTokens += result.usage.promptTokens;
      usage.completionTokens += result.usage.completionTokens;
      usage.totalTokens += result.usage.totalTokens;

      if (result.functionCalls.length === 0) {
        closeUnderstand();
        closeCompose();
        answerReady = true;
        break;
      }

      if (round === AI_LIMITS.maxToolRounds) {
        throw new AiAgentError(
          "AI_MAX_TOOL_ROUNDS",
          "I needed too many research steps to answer that. Please try a narrower question.",
          true
        );
      }

      closeUnderstand();
      closeCompose();

      const modelParts =
        result.modelParts.length > 0
          ? result.modelParts
          : result.functionCalls.map((call) => ({
              functionCall: { id: call.id, name: call.name, args: call.args },
            }));
      contents.push({ role: "model", parts: modelParts });

      const functionResponseParts: Array<{
        functionResponse: { name: string; response: Record<string, unknown> };
      }> = [];

      for (const call of result.functionCalls) {
        const callId = call.id || randomUUID();
        const label = getToolLabel(call.name);
        const argsSummary = summarizeToolArgs(call.name, call.args);
        const toolStartedAt = Date.now();

        send("tool_call", {
          id: callId,
          name: call.name,
          label,
          argsSummary,
        });

        let outcome: ToolOutcome;
        try {
          outcome = await executeDonorTool(call.name, call.args, toolContext);
        } catch (toolError) {
          console.error(`[AI] Tool "${call.name}" failed:`, toolError);
          outcome = {
            ok: false,
            result: { error: "The tool could not complete that lookup." },
            summary: "Lookup failed",
          };
        }

        const durationMs = Date.now() - toolStartedAt;
        send("tool_result", {
          id: callId,
          name: call.name,
          label,
          ok: outcome.ok,
          summary: outcome.summary,
          durationMs,
        });

        toolCalls.push({
          id: callId,
          name: call.name,
          label,
          status: outcome.ok ? "done" : "error",
          summary: outcome.summary,
          durationMs,
        });

        if (outcome.artifact) {
          artifact = outcome.artifact;
          send("artifact", outcome.artifact);
        }

        functionResponseParts.push({
          functionResponse: {
            name: call.name,
            response: { result: outcome.result },
          },
        });
      }

      contents.push({ role: "user", parts: functionResponseParts });
    }

    if (!answerReady) {
      throw new AiAgentError(
        "AI_MAX_TOOL_ROUNDS",
        "I could not finish that request. Please try rephrasing it.",
        true
      );
    }

    let finalContent = assistantText.trim();
    if (!finalContent) {
      finalContent = artifact
        ? artifact.intro || "Here are the best matches I found."
        : "I couldn't find a matching result for that request. Try naming a state, school, product, or asking about your donation impact.";
      send("token", { delta: finalContent });
    }

    const completedAt = new Date();
    const latencyMs = completedAt.getTime() - prepared.startedAtMs;
    const messageId = randomUUID();
    const assistantMessage: AiStoredMessage = {
      id: messageId,
      role: "assistant",
      content: finalContent,
      runId: prepared.runId,
      artifact: artifact || null,
      tools: toolCalls,
      createdAt: completedAt,
    };

    try {
      await AiConversation.updateOne(
        { _id: prepared.conversationId },
        {
          $push: {
            messages: {
              $each: [assistantMessage],
              $slice: -AI_LIMITS.maxStoredMessages,
            },
          },
          $set: { lastMessageAt: completedAt },
        }
      );
      await AiRun.updateOne(
        { _id: prepared.runId },
        {
          $set: {
            status: "completed",
            completedAt,
            latencyMs,
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            totalTokens: usage.totalTokens,
            toolCalls,
            artifact: artifact || null,
          },
        }
      );
    } catch (persistError) {
      console.error("[AI] Failed to persist completed run:", persistError);
    }

    void logAudit({
      actor: prepared.user._id,
      actorRole: "donar",
      action: "ai.run.completed",
      entityType: "AiRun",
      entityId: prepared.runId,
      metadata: {
        mode: prepared.mode,
        model: config.gemini.model,
        latencyMs,
        totalTokens: usage.totalTokens,
        toolCallCount: toolCalls.length,
        recommendationCount: artifact?.items.length || 0,
      },
    });

    send("feedback_ready", { runId: prepared.runId });
    send("done", {
      runId: prepared.runId,
      conversationId: prepared.conversationId,
      messageId,
      feedbackReady: true,
    });
  } catch (error) {
    const reason = (signal as any)?.reason;
    const timedOut =
      Boolean(isTimedOut?.()) ||
      (reason instanceof Error && reason.message === "timeout") ||
      (error instanceof AiProviderError && error.code === "AI_TIMEOUT");
    const abortedByClient = signal.aborted && !timedOut;

    let code = "AI_ERROR";
    let retryable = true;
    let message =
      "Something went wrong while generating a response. Please try again.";

    if (timedOut) {
      code = "AI_TIMEOUT";
      retryable = true;
      message = "This answer is taking too long, so it was stopped. Please try again.";
    } else if (abortedByClient) {
      code = "AI_ABORTED";
      retryable = false;
      message = "Request cancelled.";
    } else if (error instanceof AiProviderError || error instanceof AiAgentError) {
      code = error.code;
      retryable = error.retryable;
      message = error.message;
    } else {
      console.error("[AI] Run failed unexpectedly:", error);
    }

    const failedAt = new Date();
    const latencyMs = failedAt.getTime() - prepared.startedAtMs;
    const finalStatus = abortedByClient ? "aborted" : "failed";

    try {
      await AiRun.updateOne(
        { _id: prepared.runId },
        {
          $set: {
            status: finalStatus,
            completedAt: failedAt,
            latencyMs,
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            totalTokens: usage.totalTokens,
            toolCalls,
            errorCode: code,
            errorMessage: message.slice(0, 300),
          },
        }
      );
    } catch (persistError) {
      console.error("[AI] Failed to persist failed run:", persistError);
    }

    void logAudit({
      actor: prepared.user._id,
      actorRole: "donar",
      action: "ai.run.failed",
      entityType: "AiRun",
      entityId: prepared.runId,
      metadata: {
        mode: prepared.mode,
        code,
        retryable,
        status: finalStatus,
        latencyMs,
      },
    });

    if (!abortedByClient) {
      send("error", {
        runId: prepared.runId,
        message,
        retryable,
        code,
      });
    }
  }
}
