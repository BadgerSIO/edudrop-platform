"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAiHealth = exports.submitRunFeedback = exports.getLatestDonorConversation = exports.logAudit = void 0;
const mongoose_1 = require("mongoose");
const http_status_1 = __importDefault(require("http-status"));
const config_1 = __importDefault(require("../../../config"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const ai_provider_1 = require("./ai.provider");
const ai_models_1 = require("./ai.models");
function logAudit(input) {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            const actor = input.actor && mongoose_1.Types.ObjectId.isValid(String(input.actor))
                ? new mongoose_1.Types.ObjectId(String(input.actor))
                : null;
            yield ai_models_1.AiAuditLog.create({
                actor,
                actorRole: input.actorRole || null,
                action: input.action,
                entityType: input.entityType,
                entityId: input.entityId ? String(input.entityId) : null,
                metadata: input.metadata || {},
            });
        }
        catch (error) {
            console.error("[AI] Failed to write audit log:", error);
        }
    });
}
exports.logAudit = logAudit;
function getLatestDonorConversation(userId) {
    return __awaiter(this, void 0, void 0, function* () {
        const conversation = yield ai_models_1.AiConversation.findOne({
            user: userId,
            role: "donar",
        })
            .sort({ lastMessageAt: -1 })
            .lean();
        if (!conversation)
            return null;
        const messages = Array.isArray(conversation.messages)
            ? conversation.messages
            : [];
        const runIds = messages
            .map((message) => message === null || message === void 0 ? void 0 : message.runId)
            .filter((runId) => typeof runId === "string" && mongoose_1.Types.ObjectId.isValid(runId));
        const feedbackByRun = new Map();
        if (runIds.length > 0) {
            const feedbackRows = yield ai_models_1.AiFeedback.find({
                user: userId,
                run: { $in: runIds },
            }).lean();
            for (const row of feedbackRows) {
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
            messages: messages.map((message) => {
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
    });
}
exports.getLatestDonorConversation = getLatestDonorConversation;
function submitRunFeedback(input) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const run = yield ai_models_1.AiRun.findById(input.runId).lean();
        if (!run) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "AI run not found");
        }
        if (String(run.user) !== String(input.userId)) {
            throw new ApiError_1.default(http_status_1.default.FORBIDDEN, "Forbidden: You can only rate your own AI responses");
        }
        const comment = ((_a = input.comment) === null || _a === void 0 ? void 0 : _a.trim()) ? input.comment.trim() : null;
        const feedback = yield ai_models_1.AiFeedback.findOneAndUpdate({ run: run._id, user: input.userId }, { $set: { rating: input.rating, comment } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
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
            id: (feedback === null || feedback === void 0 ? void 0 : feedback._id) ? String(feedback._id) : null,
            runId: input.runId,
            rating: (feedback === null || feedback === void 0 ? void 0 : feedback.rating) || input.rating,
            comment: (feedback === null || feedback === void 0 ? void 0 : feedback.comment) || null,
            createdAt: (feedback === null || feedback === void 0 ? void 0 : feedback.createdAt)
                ? new Date(feedback.createdAt).toISOString()
                : new Date().toISOString(),
        };
    });
}
exports.submitRunFeedback = submitRunFeedback;
function getAiHealth() {
    const configured = (0, ai_provider_1.isAiConfigured)();
    return {
        configured,
        provider: "gemini",
        model: configured ? config_1.default.gemini.model : null,
    };
}
exports.getAiHealth = getAiHealth;
