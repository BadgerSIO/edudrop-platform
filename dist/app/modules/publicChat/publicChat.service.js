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
exports.getPublicChatAdminOverview = exports.savePublicChatFeedback = void 0;
const http_status_1 = __importDefault(require("http-status"));
const config_1 = __importDefault(require("../../../config"));
const publicChat_constants_1 = require("./publicChat.constants");
const publicChat_models_1 = require("./publicChat.models");
const publicChat_guard_1 = require("./publicChat.guard");
const publicChat_budget_1 = require("./publicChat.budget");
const publicChat_utils_1 = require("./publicChat.utils");
const RANGE_CONFIG = {
    "7d": { days: 7, label: "Last 7 days" },
    "30d": { days: 30, label: "Last 30 days" },
    all: { days: null, label: "All time" },
};
function savePublicChatFeedback(input) {
    return __awaiter(this, void 0, void 0, function* () {
        const runExists = yield publicChat_models_1.PublicChatRun.exists({ runId: input.runId });
        if (!runExists) {
            const error = new Error("Run not found");
            error.statusCode = http_status_1.default.NOT_FOUND;
            throw error;
        }
        try {
            yield publicChat_models_1.PublicChatFeedback.create({
                runId: input.runId,
                rating: input.rating,
                createdAt: new Date(),
            });
            return { runId: input.runId, rating: input.rating, recorded: true };
        }
        catch (error) {
            if ((error === null || error === void 0 ? void 0 : error.code) === 11000) {
                const existing = yield publicChat_models_1.PublicChatFeedback.findOne({
                    runId: input.runId,
                }).lean();
                return {
                    runId: input.runId,
                    rating: (existing === null || existing === void 0 ? void 0 : existing.rating) || input.rating,
                    recorded: false,
                };
            }
            throw error;
        }
    });
}
exports.savePublicChatFeedback = savePublicChatFeedback;
function getPublicChatAdminOverview() {
    return __awaiter(this, arguments, void 0, function* (range = "30d") {
        const now = new Date();
        const rangeConfig = RANGE_CONFIG[range] || RANGE_CONFIG["30d"];
        const match = {};
        if (rangeConfig.days) {
            match.createdAt = {
                $gte: new Date(now.getTime() - rangeConfig.days * 24 * 60 * 60 * 1000),
            };
        }
        const [runFacetRows, feedbackRows, toolRows, questionRows, budget] = yield Promise.all([
            publicChat_models_1.PublicChatRun.aggregate([
                { $match: match },
                {
                    $facet: {
                        statuses: [
                            { $group: { _id: "$status", count: { $sum: 1 } } },
                        ],
                        totals: [
                            {
                                $group: {
                                    _id: null,
                                    inputTokens: { $sum: { $ifNull: ["$inputTokens", 0] } },
                                    outputTokens: { $sum: { $ifNull: ["$outputTokens", 0] } },
                                    costUsd: { $sum: { $ifNull: ["$costUsd", 0] } },
                                    avgLatencyMs: { $avg: "$latencyMs" },
                                    recommendationCount: {
                                        $sum: { $ifNull: ["$recommendationCount", 0] },
                                    },
                                },
                            },
                        ],
                    },
                },
            ]),
            publicChat_models_1.PublicChatFeedback.aggregate([
                { $match: match },
                { $group: { _id: "$rating", count: { $sum: 1 } } },
            ]),
            publicChat_models_1.PublicChatRun.aggregate([
                { $match: match },
                { $unwind: "$tools" },
                {
                    $group: {
                        _id: "$tools.name",
                        count: { $sum: 1 },
                    },
                },
                { $sort: { count: -1, _id: 1 } },
                { $limit: 10 },
            ]),
            publicChat_models_1.PublicChatRun.aggregate([
                {
                    $match: Object.assign(Object.assign({}, match), { question: { $exists: true, $nin: ["", null] } }),
                },
                {
                    $group: {
                        _id: "$question",
                        count: { $sum: 1 },
                    },
                },
                { $sort: { count: -1, _id: 1 } },
                { $limit: 10 },
                { $project: { _id: 0, question: "$_id", count: 1 } },
            ]),
            (0, publicChat_budget_1.getTodayBudgetSummary)(),
        ]);
        const runFacet = runFacetRows[0] || {};
        const statusCounts = {};
        for (const row of Array.isArray(runFacet.statuses) ? runFacet.statuses : []) {
            statusCounts[String(row._id)] = Number(row.count) || 0;
        }
        const completed = statusCounts.completed || 0;
        const canceled = statusCounts.canceled || 0;
        const errorCount = statusCounts.error || 0;
        const blocked = statusCounts.blocked || 0;
        const total = completed + canceled + errorCount + blocked;
        const totals = Array.isArray(runFacet.totals) && runFacet.totals[0]
            ? runFacet.totals[0]
            : {};
        const inputTokens = Number(totals.inputTokens) || 0;
        const outputTokens = Number(totals.outputTokens) || 0;
        const avgLatencyMs = typeof totals.avgLatencyMs === "number" &&
            Number.isFinite(totals.avgLatencyMs)
            ? Math.round(totals.avgLatencyMs)
            : null;
        const ratings = {};
        for (const row of feedbackRows) {
            ratings[String(row._id)] = Number(row.count) || 0;
        }
        const up = ratings.up || 0;
        const down = ratings.down || 0;
        const feedbackTotal = up + down;
        const provider = config_1.default.publicChat.provider;
        const model = provider === "claude"
            ? config_1.default.publicChat.claudeModel
            : config_1.default.publicChat.provider === "mock" &&
                publicChat_constants_1.PUBLIC_CHAT_PROVIDERS.includes(provider)
                ? "mock-1"
                : null;
        return {
            generatedAt: now.toISOString(),
            range: {
                key: range,
                days: rangeConfig.days,
                label: rangeConfig.label,
            },
            health: {
                enabled: (0, publicChat_guard_1.isPublicChatAvailable)(),
                provider,
                model,
            },
            runs: {
                total,
                completed,
                canceled,
                error: errorCount,
                blocked,
                successRate: total > 0 ? Math.round((completed / total) * 100) : null,
                avgLatencyMs,
                inputTokens,
                outputTokens,
                totalTokens: inputTokens + outputTokens,
                costUsd: (0, publicChat_utils_1.roundUsd)(Number(totals.costUsd) || 0),
                recommendationCount: Number(totals.recommendationCount) || 0,
            },
            feedback: {
                total: feedbackTotal,
                up,
                down,
                scorePercent: feedbackTotal > 0 ? Math.round((up / feedbackTotal) * 100) : null,
            },
            tools: toolRows
                .filter((row) => row === null || row === void 0 ? void 0 : row._id)
                .map((row) => ({
                name: String(row._id),
                count: Number(row.count) || 0,
            })),
            topQuestions: questionRows
                .filter((row) => row === null || row === void 0 ? void 0 : row.question)
                .map((row) => ({
                question: String(row.question).slice(0, publicChat_constants_1.PUBLIC_CHAT_LIMITS.storedQuestionMaxChars),
                count: Number(row.count) || 0,
            })),
            budget: Object.assign(Object.assign({}, budget), { capUsd: config_1.default.publicChat.dailyBudgetUsd }),
        };
    });
}
exports.getPublicChatAdminOverview = getPublicChatAdminOverview;
