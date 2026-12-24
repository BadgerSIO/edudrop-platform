"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiAuditLog = exports.AiFeedback = exports.AiRun = exports.AiConversation = void 0;
const mongoose_1 = require("mongoose");
const ai_constants_1 = require("./ai.constants");
const AiToolCallSchema = new mongoose_1.Schema({
    id: { type: String, required: true },
    name: { type: String, required: true },
    label: { type: String, required: true },
    status: { type: String, enum: ["done", "error"], required: true },
    summary: { type: String },
    durationMs: { type: Number },
}, { _id: false });
const AiMessageSchema = new mongoose_1.Schema({
    id: { type: String, required: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, default: "" },
    runId: { type: String, default: null },
    artifact: { type: mongoose_1.Schema.Types.Mixed, default: null },
    tools: { type: [AiToolCallSchema], default: [] },
    createdAt: { type: Date, default: Date.now },
}, { _id: false });
const AiConversationSchema = new mongoose_1.Schema({
    user: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    role: { type: String, enum: ai_constants_1.AI_ROLES, required: true },
    mode: { type: String, enum: ai_constants_1.AI_RUN_MODES, default: "donor_search" },
    title: { type: String, default: "New conversation" },
    messages: { type: [AiMessageSchema], default: [] },
    lastMessageAt: { type: Date, default: Date.now },
}, { timestamps: true });
AiConversationSchema.index({ user: 1, role: 1, lastMessageAt: -1 });
const AiRunSchema = new mongoose_1.Schema({
    user: { type: mongoose_1.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ai_constants_1.AI_ROLES, required: true },
    mode: { type: String, enum: ai_constants_1.AI_RUN_MODES, required: true },
    conversationId: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: "AiConversation",
        required: true,
    },
    userMessage: { type: String, required: true },
    status: {
        type: String,
        enum: ai_constants_1.AI_RUN_STATUSES,
        default: "running",
        required: true,
    },
    model: { type: String, required: true },
    toolCalls: { type: [AiToolCallSchema], default: [] },
    artifact: { type: mongoose_1.Schema.Types.Mixed, default: null },
    errorCode: { type: String, default: null },
    errorMessage: { type: String, default: null },
    promptTokens: { type: Number, default: 0 },
    completionTokens: { type: Number, default: 0 },
    totalTokens: { type: Number, default: 0 },
    latencyMs: { type: Number, default: null },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
}, { timestamps: true });
AiRunSchema.index({ user: 1, createdAt: -1 });
AiRunSchema.index({ conversationId: 1, createdAt: -1 });
AiRunSchema.index({ status: 1, createdAt: -1 });
const AiFeedbackSchema = new mongoose_1.Schema({
    run: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: "AiRun",
        required: true,
        index: true,
    },
    user: { type: mongoose_1.Schema.Types.ObjectId, ref: "User", required: true },
    rating: { type: String, enum: ai_constants_1.AI_FEEDBACK_RATINGS, required: true },
    comment: { type: String, maxlength: 600, default: null },
}, { timestamps: true });
AiFeedbackSchema.index({ run: 1, user: 1 }, { unique: true });
AiFeedbackSchema.index({ createdAt: -1 });
const AiAuditLogSchema = new mongoose_1.Schema({
    actor: { type: mongoose_1.Schema.Types.ObjectId, ref: "User", default: null },
    actorRole: { type: String, default: null },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String, default: null },
    metadata: { type: mongoose_1.Schema.Types.Mixed, default: {} },
}, { timestamps: true });
AiAuditLogSchema.index({ createdAt: -1 });
AiAuditLogSchema.index({ action: 1, createdAt: -1 });
exports.AiConversation = (0, mongoose_1.model)("AiConversation", AiConversationSchema);
exports.AiRun = (0, mongoose_1.model)("AiRun", AiRunSchema);
exports.AiFeedback = (0, mongoose_1.model)("AiFeedback", AiFeedbackSchema);
exports.AiAuditLog = (0, mongoose_1.model)("AiAuditLog", AiAuditLogSchema);
