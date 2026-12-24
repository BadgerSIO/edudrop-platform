"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PublicChatBudget = exports.PublicChatFeedback = exports.PublicChatRun = void 0;
const mongoose_1 = require("mongoose");
const publicChat_constants_1 = require("./publicChat.constants");
const TTL_SECONDS = publicChat_constants_1.PUBLIC_CHAT_LIMITS.retentionDays * 24 * 60 * 60;
const PublicChatToolRecordSchema = new mongoose_1.Schema({
    name: { type: String, required: true },
    label: { type: String, required: true },
    status: { type: String, enum: ["done", "error"], required: true },
    durationMs: { type: Number, default: 0 },
}, { _id: false });
const PublicChatRunSchema = new mongoose_1.Schema({
    runId: { type: String, required: true, unique: true },
    sessionId: { type: String, required: true },
    question: {
        type: String,
        default: "",
        maxlength: publicChat_constants_1.PUBLIC_CHAT_LIMITS.storedQuestionMaxChars,
    },
    status: { type: String, enum: publicChat_constants_1.PUBLIC_CHAT_RUN_STATUSES, required: true },
    provider: { type: String, enum: publicChat_constants_1.PUBLIC_CHAT_PROVIDERS, required: true },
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
const PublicChatFeedbackSchema = new mongoose_1.Schema({
    runId: { type: String, required: true, unique: true },
    rating: { type: String, enum: publicChat_constants_1.PUBLIC_CHAT_FEEDBACK_RATINGS, required: true },
    createdAt: { type: Date, default: Date.now },
});
PublicChatFeedbackSchema.index({ createdAt: 1 }, { expireAfterSeconds: TTL_SECONDS });
const PublicChatBudgetSchema = new mongoose_1.Schema({
    dateKey: { type: String, required: true, unique: true },
    reservedUsd: { type: Number, default: 0 },
    spentUsd: { type: Number, default: 0 },
    reservedRuns: { type: Number, default: 0 },
    completedRuns: { type: Number, default: 0 },
    updatedAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
});
PublicChatBudgetSchema.index({ createdAt: 1 }, { expireAfterSeconds: TTL_SECONDS });
exports.PublicChatRun = (0, mongoose_1.model)("PublicChatRun", PublicChatRunSchema);
exports.PublicChatFeedback = (0, mongoose_1.model)("PublicChatFeedback", PublicChatFeedbackSchema);
exports.PublicChatBudget = (0, mongoose_1.model)("PublicChatBudget", PublicChatBudgetSchema);
