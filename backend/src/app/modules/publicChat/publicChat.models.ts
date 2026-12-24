import { Schema, model } from "mongoose";
import {
  PUBLIC_CHAT_FEEDBACK_RATINGS,
  PUBLIC_CHAT_LIMITS,
  PUBLIC_CHAT_PROVIDERS,
  PUBLIC_CHAT_RUN_STATUSES,
} from "./publicChat.constants";
import {
  IPublicChatBudget,
  IPublicChatFeedback,
  IPublicChatRun,
} from "./publicChat.types";

const TTL_SECONDS = PUBLIC_CHAT_LIMITS.retentionDays * 24 * 60 * 60;

const PublicChatToolRecordSchema = new Schema(
  {
    name: { type: String, required: true },
    label: { type: String, required: true },
    status: { type: String, enum: ["done", "error"], required: true },
    durationMs: { type: Number, default: 0 },
  },
  { _id: false }
);

const PublicChatRunSchema = new Schema<IPublicChatRun>({
  runId: { type: String, required: true, unique: true },
  sessionId: { type: String, required: true },
  question: {
    type: String,
    default: "",
    maxlength: PUBLIC_CHAT_LIMITS.storedQuestionMaxChars,
  },
  status: { type: String, enum: PUBLIC_CHAT_RUN_STATUSES, required: true },
  provider: { type: String, enum: PUBLIC_CHAT_PROVIDERS, required: true },
  model: { type: String, required: true },
  tools: { type: [PublicChatToolRecordSchema], default: [] },
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  costUsd: { type: Number, default: 0 },
  latencyMs: { type: Number, default: 0 },
  recommendationCount: { type: Number, default: 0 },
  errorCode: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});

PublicChatRunSchema.index({ createdAt: 1 }, { expireAfterSeconds: TTL_SECONDS });
PublicChatRunSchema.index({ status: 1, createdAt: 1 });
PublicChatRunSchema.index({ createdAt: -1 });
PublicChatRunSchema.index({ "tools.name": 1 });

const PublicChatFeedbackSchema = new Schema<IPublicChatFeedback>({
  runId: { type: String, required: true, unique: true },
  rating: { type: String, enum: PUBLIC_CHAT_FEEDBACK_RATINGS, required: true },
  createdAt: { type: Date, default: Date.now },
});

PublicChatFeedbackSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: TTL_SECONDS }
);

const PublicChatBudgetSchema = new Schema<IPublicChatBudget>({
  dateKey: { type: String, required: true, unique: true },
  reservedUsd: { type: Number, default: 0 },
  spentUsd: { type: Number, default: 0 },
  reservedRuns: { type: Number, default: 0 },
  completedRuns: { type: Number, default: 0 },
  updatedAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
});

PublicChatBudgetSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: TTL_SECONDS }
);

export const PublicChatRun = model<IPublicChatRun>(
  "PublicChatRun",
  PublicChatRunSchema
);

export const PublicChatFeedback = model<IPublicChatFeedback>(
  "PublicChatFeedback",
  PublicChatFeedbackSchema
);

export const PublicChatBudget = model<IPublicChatBudget>(
  "PublicChatBudget",
  PublicChatBudgetSchema
);
