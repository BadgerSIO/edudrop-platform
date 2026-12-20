import { randomUUID } from "crypto";
import { Response } from "express";
import httpStatus from "http-status";
import config from "../../../config";
import ApiError from "../../../error/ApiError";
import { buildAdminSystemPrompt } from "./ai.admin.prompts";
import { AdminInsightArtifact } from "./ai.admin.types";
import {
  ADMIN_TOOL_DECLARATIONS,
  AdminToolContext,
  AdminToolOutcome,
  executeAdminTool,
  getAdminToolLabel,
  summarizeAdminToolArgs,
} from "./ai.admin.tools";
import { AI_LIMITS } from "./ai.constants";
import { AiConversation, AiRun } from "./ai.models";
import {
  AiProviderError,
  GeminiContent,
  GeminiToolDeclaration,
  GeminiUsage,
  isAiConfigured,
  streamGeminiContent,
} from "./ai.provider";
import { logAudit } from "./ai.service";
import { AiStoredMessage, AiStoredToolCall } from "./ai.types";

class AdminAgentError extends Error {
  code: string;
  retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = "AdminAgentError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface PrepareAdminRunInput {
  user: any;
  message: string;
  conversationId?: string;
}

export interface PreparedAdminRun {
  runId: string;
  conversationId: string;
  history: GeminiContent[];
  message: string;
  user: any;
  startedAt: Date;
  startedAtMs: number;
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

export async function prepareAdminRun(
  input: PrepareAdminRunInput
): Promise<PreparedAdminRun> {
  if (!isAiConfigured()) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      "Admin Copilot is not configured on this server. Add GEMINI_API_KEY to the backend environment to enable it."
    );
  }

  const user = input.user;
  if (!user?._id) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "Unauthorized");
  }
  if (user.role !== "admin") {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      "Forbidden: Admin Copilot is available to admin accounts only"
    );
  }

  let conversation: any = null;
  if (input.conversationId) {
    conversation = await AiConversation.findOne({
      _id: input.conversationId,
      user: user._id,
      role: "admin",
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
        $set: { lastMessageAt: now, mode: "admin_ops" },
      }
    );
  } else {
    const created = await AiConversation.create({
      user: user._id,
      role: "admin",
      mode: "admin_ops",
      title: input.message.replace(/\s+/g, " ").trim().slice(0, 80),
      messages: [userMessage],
      lastMessageAt: now,
    });
    conversationId = String(created._id);
  }

  const run = await AiRun.create({
    user: user._id,
    role: "admin",
    mode: "admin_ops",
    conversationId,
    userMessage: input.message,
    status: "running",
    model: config.gemini.model,
    startedAt: now,
  });

  void logAudit({
    actor: user._id,
    actorRole: "admin",
    action: "ai.admin_run.started",
    entityType: "AiRun",
    entityId: String(run._id),
    metadata: {
      mode: "admin_ops",
      model: config.gemini.model,
      conversationId,
    },
  });

  return {
    runId: String(run._id),
    conversationId,
    history,
    message: input.message,
    user,
    startedAt: now,
    startedAtMs: Date.now(),
  };
}

export async function streamPreparedAdminRun(input: {
  res: Response;
  prepared: PreparedAdminRun;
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
  let artifact: AdminInsightArtifact | null = null;
  let assistantText = "";
  let answerReady = false;

  try {
    send("run_started", {
      runId: prepared.runId,
      conversationId: prepared.conversationId,
      mode: "admin_ops",
    });
    send("step", {
      id: "understand",
      label: "Reviewing platform data",
      status: "running",
    });

    let understandClosed = false;
    let composeOpen = false;

    const closeUnderstand = () => {
      if (understandClosed) return;
      understandClosed = true;
      send("step", {
        id: "understand",
        label: "Reviewing platform data",
        status: "done",
      });
    };

    const openCompose = () => {
      if (composeOpen) return;
      composeOpen = true;
      send("step", {
        id: "compose",
        label: "Writing operations brief",
        status: "running",
      });
    };

    const closeCompose = () => {
      if (!composeOpen) return;
      composeOpen = false;
      send("step", {
        id: "compose",
        label: "Writing operations brief",
        status: "done",
      });
    };

    const systemPrompt = buildAdminSystemPrompt();
    const toolDeclarations: GeminiToolDeclaration[] = ADMIN_TOOL_DECLARATIONS;
    const contents: GeminiContent[] = [
      ...prepared.history,
      { role: "user", parts: [{ text: prepared.message }] },
    ];
    const toolContext: AdminToolContext = { user: prepared.user };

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
        throw new AdminAgentError(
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
        const label = getAdminToolLabel(call.name);
        const argsSummary = summarizeAdminToolArgs(call.name, call.args);
        const toolStartedAt = Date.now();

        send("tool_call", {
          id: callId,
          name: call.name,
          label,
          argsSummary,
        });

        let outcome: AdminToolOutcome;
        try {
          outcome = await executeAdminTool(call.name, call.args, toolContext);
        } catch (toolError) {
          console.error(`[AI] Admin tool "${call.name}" failed:`, toolError);
          outcome = {
            ok: false,
            result: { error: "The admin tool could not complete that lookup." },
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
      throw new AdminAgentError(
        "AI_MAX_TOOL_ROUNDS",
        "I could not finish that request. Please try rephrasing it.",
        true
      );
    }

    let finalContent = assistantText.trim();
    if (!finalContent) {
      finalContent = artifact
        ? artifact.intro || "Here are the admin insights I found."
        : "I couldn't find a matching platform data point for that request. Try asking about AI usage, schools, unmet needs, intake drafts, orders, or audit events.";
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
      console.error("[AI] Failed to persist completed admin run:", persistError);
    }

    void logAudit({
      actor: prepared.user._id,
      actorRole: "admin",
      action: "ai.admin_run.completed",
      entityType: "AiRun",
      entityId: prepared.runId,
      metadata: {
        mode: "admin_ops",
        model: config.gemini.model,
        latencyMs,
        totalTokens: usage.totalTokens,
        toolCallCount: toolCalls.length,
        insightCount: artifact?.items.length || 0,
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
      message =
        "This answer is taking too long, so it was stopped. Please try again.";
    } else if (abortedByClient) {
      code = "AI_ABORTED";
      retryable = false;
      message = "Request cancelled.";
    } else if (
      error instanceof AiProviderError ||
      error instanceof AdminAgentError
    ) {
      code = error.code;
      retryable = error.retryable;
      message = error.message;
    } else {
      console.error("[AI] Admin run failed unexpectedly:", error);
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
      console.error("[AI] Failed to persist failed admin run:", persistError);
    }

    void logAudit({
      actor: prepared.user._id,
      actorRole: "admin",
      action: "ai.admin_run.failed",
      entityType: "AiRun",
      entityId: prepared.runId,
      metadata: {
        mode: "admin_ops",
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
