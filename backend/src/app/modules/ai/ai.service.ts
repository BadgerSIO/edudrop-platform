import { Types } from "mongoose";
import httpStatus from "http-status";
import config from "../../../config";
import ApiError from "../../../error/ApiError";
import { AiFeedbackRating } from "./ai.constants";
import { isAiConfigured } from "./ai.provider";
import {
  AiAuditLog,
  AiConversation,
  AiFeedback,
  AiRun,
} from "./ai.models";

interface AuditInput {
  actor?: string | Types.ObjectId | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function logAudit(input: AuditInput): Promise<void> {
  try {
    const actor =
      input.actor && Types.ObjectId.isValid(String(input.actor))
        ? new Types.ObjectId(String(input.actor))
        : null;
    await AiAuditLog.create({
      actor,
      actorRole: input.actorRole || null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ? String(input.entityId) : null,
      metadata: input.metadata || {},
    });
  } catch (error) {
    console.error("[AI] Failed to write audit log:", error);
  }
}

export async function getLatestDonorConversation(userId: string) {
  const conversation = await AiConversation.findOne({
    user: userId,
    role: "donar",
  })
    .sort({ lastMessageAt: -1 })
    .lean();

  if (!conversation) return null;

  const messages = Array.isArray(conversation.messages)
    ? conversation.messages
    : [];
  const runIds = messages
    .map((message: any) => message?.runId)
    .filter(
      (runId: unknown): runId is string =>
        typeof runId === "string" && Types.ObjectId.isValid(runId)
    );

  const feedbackByRun = new Map<string, { rating: AiFeedbackRating; comment: string | null }>();
  if (runIds.length > 0) {
    const feedbackRows = await AiFeedback.find({
      user: userId,
      run: { $in: runIds },
    }).lean();
    for (const row of feedbackRows as any[]) {
      feedbackByRun.set(String(row.run), {
        rating: row.rating,
        comment: row.comment || null,
      });
    }
  }

  return {
    id: String(conversation._id),
    title: conversation.title || "Conversation",
    mode: conversation.mode,
    updatedAt: conversation.lastMessageAt
      ? new Date(conversation.lastMessageAt).toISOString()
      : null,
    messages: messages.map((message: any) => {
      const runId = typeof message.runId === "string" ? message.runId : null;
      return {
        id: message.id,
        role: message.role,
        content: message.content || "",
        runId,
        artifact: message.artifact || null,
        tools: Array.isArray(message.tools) ? message.tools : [],
        feedback: runId ? feedbackByRun.get(runId) || null : null,
        createdAt: message.createdAt
          ? new Date(message.createdAt).toISOString()
          : null,
      };
    }),
  };
}

export async function submitRunFeedback(input: {
  userId: string;
  userRole: string;
  runId: string;
  rating: AiFeedbackRating;
  comment?: string;
}) {
  const run = await AiRun.findById(input.runId).lean();
  if (!run) {
    throw new ApiError(httpStatus.NOT_FOUND, "AI run not found");
  }
  if (String(run.user) !== String(input.userId)) {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      "Forbidden: You can only rate your own AI responses"
    );
  }

  const comment = input.comment?.trim() ? input.comment.trim() : null;
  const feedback = await AiFeedback.findOneAndUpdate(
    { run: run._id, user: input.userId },
    { $set: { rating: input.rating, comment } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();

  void logAudit({
    actor: input.userId,
    actorRole: input.userRole,
    action: "ai.feedback.submitted",
    entityType: "AiRun",
    entityId: input.runId,
    metadata: {
      rating: input.rating,
      hasComment: Boolean(comment),
      mode: run.mode,
    },
  });

  return {
    id: feedback?._id ? String(feedback._id) : null,
    runId: input.runId,
    rating: feedback?.rating || input.rating,
    comment: feedback?.comment || null,
    createdAt: feedback?.createdAt
      ? new Date(feedback.createdAt).toISOString()
      : new Date().toISOString(),
  };
}

export function getAiHealth() {
  const configured = isAiConfigured();
  return {
    configured,
    provider: "gemini",
    model: configured ? config.gemini.model : null,
  };
}
