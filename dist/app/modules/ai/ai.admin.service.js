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
Object.defineProperty(exports, "__esModule", { value: true });
exports.getLatestAdminConversation = exports.getAdminAiOpsOverview = exports.sanitizeAuditMetadata = void 0;
const mongoose_1 = require("mongoose");
const ai_admin_constants_1 = require("./ai.admin.constants");
const ai_constants_1 = require("./ai.constants");
const ai_models_1 = require("./ai.models");
const ai_intake_models_1 = require("./ai.intake.models");
const ai_service_1 = require("./ai.service");
const user_model_1 = require("../user/user.model");
const RANGE_CONFIG = {
    "7d": { days: 7, label: "Last 7 days" },
    "30d": { days: 30, label: "Last 30 days" },
    all: { days: null, label: "All time" },
};
function toIso(value) {
    if (!value)
        return null;
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime()))
        return null;
    return date.toISOString();
}
function roundNumber(value) {
    return Math.round(value * 100) / 100;
}
function sanitizeAuditMetadata(metadata) {
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
        return {};
    }
    const output = {};
    let count = 0;
    for (const [key, value] of Object.entries(metadata)) {
        if (count >= 8)
            break;
        const safeKey = key.slice(0, 40);
        if (typeof value === "string") {
            output[safeKey] = value.slice(0, 120);
        }
        else if (typeof value === "number" && Number.isFinite(value)) {
            output[safeKey] = value;
        }
        else if (typeof value === "boolean") {
            output[safeKey] = value;
        }
        else if (value === null) {
            output[safeKey] = null;
        }
        else {
            try {
                output[safeKey] = JSON.stringify(value).slice(0, 120);
            }
            catch (_a) {
                output[safeKey] = null;
            }
        }
        count += 1;
    }
    return output;
}
exports.sanitizeAuditMetadata = sanitizeAuditMetadata;
function buildRangeMatch(range, now) {
    const config = RANGE_CONFIG[range] || RANGE_CONFIG["30d"];
    if (!config.days) {
        return { config, match: {} };
    }
    const since = new Date(now.getTime() - config.days * 24 * 60 * 60 * 1000);
    return {
        config,
        match: { createdAt: { $gte: since } },
    };
}
function buildTrendDays(days, now) {
    const keys = [];
    const end = new Date(now);
    end.setUTCHours(0, 0, 0, 0);
    for (let offset = days - 1; offset >= 0; offset -= 1) {
        const day = new Date(end);
        day.setUTCDate(end.getUTCDate() - offset);
        keys.push(day.toISOString().slice(0, 10));
    }
    return keys;
}
function getAdminAiOpsOverview() {
    return __awaiter(this, arguments, void 0, function* (range = "30d") {
        const now = new Date();
        const { config: rangeConfig, match } = buildRangeMatch(range, now);
        const trendDays = ai_admin_constants_1.ADMIN_LIMITS.maxTrendDays;
        const trendKeys = buildTrendDays(trendDays, now);
        const trendStart = new Date(`${trendKeys[0]}T00:00:00.000Z`);
        const [runFacetRows, modeRows, toolRows, trendRows, recentRunDocs, feedbackAggRows, recentFeedbackDocs, intakeAggRows, recentIntakeDocs, auditDocs,] = yield Promise.all([
            ai_models_1.AiRun.aggregate([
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
                                    totalTokens: { $sum: { $ifNull: ["$totalTokens", 0] } },
                                    promptTokens: { $sum: { $ifNull: ["$promptTokens", 0] } },
                                    completionTokens: {
                                        $sum: { $ifNull: ["$completionTokens", 0] },
                                    },
                                    avgLatencyMs: { $avg: "$latencyMs" },
                                    toolCallCount: {
                                        $sum: { $size: { $ifNull: ["$toolCalls", []] } },
                                    },
                                },
                            },
                        ],
                    },
                },
            ]),
            ai_models_1.AiRun.aggregate([
                { $match: match },
                {
                    $group: {
                        _id: "$mode",
                        runs: { $sum: 1 },
                        tokens: { $sum: { $ifNull: ["$totalTokens", 0] } },
                    },
                },
                { $sort: { runs: -1, _id: 1 } },
            ]),
            ai_models_1.AiRun.aggregate([
                { $match: match },
                { $unwind: "$toolCalls" },
                {
                    $group: {
                        _id: "$toolCalls.name",
                        count: { $sum: 1 },
                    },
                },
                { $sort: { count: -1, _id: 1 } },
                { $limit: ai_admin_constants_1.ADMIN_LIMITS.maxToolUsage },
            ]),
            ai_models_1.AiRun.aggregate([
                { $match: { createdAt: { $gte: trendStart } } },
                {
                    $group: {
                        _id: {
                            $dateToString: {
                                format: "%Y-%m-%d",
                                date: "$createdAt",
                                timezone: "UTC",
                            },
                        },
                        runs: { $sum: 1 },
                        failures: {
                            $sum: {
                                $cond: [
                                    { $in: ["$status", ["failed", "aborted"]] },
                                    1,
                                    0,
                                ],
                            },
                        },
                        tokens: { $sum: { $ifNull: ["$totalTokens", 0] } },
                    },
                },
            ]),
            ai_models_1.AiRun.find(match)
                .sort({ createdAt: -1 })
                .limit(ai_admin_constants_1.ADMIN_LIMITS.maxRecentRuns)
                .select("user role mode status totalTokens latencyMs toolCalls errorCode errorMessage createdAt")
                .lean(),
            ai_models_1.AiFeedback.aggregate([
                { $match: match },
                { $group: { _id: "$rating", count: { $sum: 1 } } },
            ]),
            ai_models_1.AiFeedback.find(match)
                .sort({ createdAt: -1 })
                .limit(ai_admin_constants_1.ADMIN_LIMITS.maxRecentFeedback)
                .select("run user rating comment createdAt")
                .lean(),
            ai_intake_models_1.AiIntakeDraft.aggregate([
                { $match: match },
                {
                    $group: {
                        _id: "$status",
                        count: { $sum: 1 },
                        estimatedTotal: {
                            $sum: { $ifNull: ["$totals.estimatedTotal", 0] },
                        },
                    },
                },
            ]),
            ai_intake_models_1.AiIntakeDraft.find(match)
                .sort({ updatedAt: -1 })
                .limit(ai_admin_constants_1.ADMIN_LIMITS.maxRecentIntake)
                .select("title status reference schoolName documentType source.type totals updatedAt approvedAt")
                .lean(),
            ai_models_1.AiAuditLog.find(match)
                .sort({ createdAt: -1 })
                .limit(ai_admin_constants_1.ADMIN_LIMITS.maxRecentAudit)
                .lean(),
        ]);
        const recentRunIds = recentRunDocs.map((run) => run._id);
        const recentFeedbackRunIds = Array.from(new Set(recentFeedbackDocs
            .map((feedback) => (feedback.run ? String(feedback.run) : ""))
            .filter((id) => mongoose_1.Types.ObjectId.isValid(id))));
        const [recentRunFeedbackDocs, feedbackRunDocs] = yield Promise.all([
            recentRunIds.length > 0
                ? ai_models_1.AiFeedback.find({ run: { $in: recentRunIds } })
                    .select("run rating")
                    .lean()
                : Promise.resolve([]),
            recentFeedbackRunIds.length > 0
                ? ai_models_1.AiRun.find({ _id: { $in: recentFeedbackRunIds } })
                    .select("mode status")
                    .lean()
                : Promise.resolve([]),
        ]);
        const userIds = new Set();
        for (const run of recentRunDocs) {
            if (run.user)
                userIds.add(String(run.user));
        }
        for (const feedback of recentFeedbackDocs) {
            if (feedback.user)
                userIds.add(String(feedback.user));
        }
        for (const audit of auditDocs) {
            if (audit.actor)
                userIds.add(String(audit.actor));
        }
        const validUserIds = Array.from(userIds).filter((id) => mongoose_1.Types.ObjectId.isValid(id));
        const userRows = validUserIds.length > 0
            ? (yield user_model_1.User.find({ _id: { $in: validUserIds } })
                .select("email")
                .lean())
            : [];
        const userEmailMap = new Map();
        for (const user of userRows) {
            if (user === null || user === void 0 ? void 0 : user._id)
                userEmailMap.set(String(user._id), String(user.email || ""));
        }
        const runFacet = runFacetRows[0] || {};
        const runStatusCounts = {};
        for (const row of Array.isArray(runFacet.statuses) ? runFacet.statuses : []) {
            runStatusCounts[String(row._id)] = Number(row.count) || 0;
        }
        const runTotals = Array.isArray(runFacet.totals) && runFacet.totals[0]
            ? runFacet.totals[0]
            : {};
        const completed = runStatusCounts.completed || 0;
        const failed = runStatusCounts.failed || 0;
        const aborted = runStatusCounts.aborted || 0;
        const running = runStatusCounts.running || 0;
        const finished = completed + failed + aborted;
        const totalRuns = completed + failed + aborted + running + (runStatusCounts.other || 0);
        const successRate = finished > 0 ? Math.round((completed / finished) * 100) : null;
        const avgLatencyMs = typeof runTotals.avgLatencyMs === "number" &&
            Number.isFinite(runTotals.avgLatencyMs)
            ? Math.round(runTotals.avgLatencyMs)
            : null;
        const runsDto = {
            total: totalRuns,
            completed,
            failed,
            aborted,
            running,
            successRate,
            totalTokens: Number(runTotals.totalTokens) || 0,
            promptTokens: Number(runTotals.promptTokens) || 0,
            completionTokens: Number(runTotals.completionTokens) || 0,
            avgLatencyMs,
            toolCallCount: Number(runTotals.toolCallCount) || 0,
        };
        const ratingCounts = {};
        for (const row of feedbackAggRows) {
            ratingCounts[String(row._id)] = Number(row.count) || 0;
        }
        const up = ratingCounts.up || 0;
        const down = ratingCounts.down || 0;
        const feedbackTotal = up + down;
        const feedbackDto = {
            total: feedbackTotal,
            up,
            down,
            scorePercent: feedbackTotal > 0 ? Math.round((up / feedbackTotal) * 100) : null,
        };
        let intakeDraftCount = 0;
        let intakeApprovedCount = 0;
        let intakeEstimatedTotal = 0;
        for (const row of intakeAggRows) {
            const count = Number(row.count) || 0;
            if (row._id === "approved")
                intakeApprovedCount += count;
            else
                intakeDraftCount += count;
            intakeEstimatedTotal += Number(row.estimatedTotal) || 0;
        }
        const intakeDto = {
            total: intakeDraftCount + intakeApprovedCount,
            draft: intakeDraftCount,
            approved: intakeApprovedCount,
            estimatedTotal: roundNumber(intakeEstimatedTotal),
        };
        const modes = modeRows.map((row) => ({
            mode: String(row._id || "unknown"),
            runs: Number(row.runs) || 0,
            tokens: Number(row.tokens) || 0,
        }));
        const tools = toolRows.map((row) => {
            const name = String(row._id || "unknown");
            return {
                name,
                label: ai_admin_constants_1.ADMIN_TOOL_LABELS[name] || ai_constants_1.TOOL_LABELS[name] || name,
                count: Number(row.count) || 0,
            };
        });
        const trendByDate = new Map();
        for (const row of trendRows) {
            if (row === null || row === void 0 ? void 0 : row._id)
                trendByDate.set(String(row._id), row);
        }
        const trend = trendKeys.map((date) => {
            const row = trendByDate.get(date);
            return {
                date,
                runs: Number(row === null || row === void 0 ? void 0 : row.runs) || 0,
                failures: Number(row === null || row === void 0 ? void 0 : row.failures) || 0,
                tokens: Number(row === null || row === void 0 ? void 0 : row.tokens) || 0,
            };
        });
        const feedbackByRun = new Map();
        for (const feedback of recentRunFeedbackDocs) {
            if (!(feedback === null || feedback === void 0 ? void 0 : feedback.run))
                continue;
            if (feedback.rating === "up" || feedback.rating === "down") {
                feedbackByRun.set(String(feedback.run), feedback.rating);
            }
        }
        const recentRuns = recentRunDocs.map((run) => ({
            id: String(run._id),
            mode: String(run.mode || "unknown"),
            role: String(run.role || "unknown"),
            status: String(run.status || "unknown"),
            userEmail: run.user ? userEmailMap.get(String(run.user)) || null : null,
            totalTokens: Number(run.totalTokens) || 0,
            latencyMs: typeof run.latencyMs === "number" && Number.isFinite(run.latencyMs)
                ? Math.round(run.latencyMs)
                : null,
            toolCallCount: Array.isArray(run.toolCalls) ? run.toolCalls.length : 0,
            errorCode: run.errorCode || null,
            errorMessage: run.errorMessage
                ? String(run.errorMessage).slice(0, ai_admin_constants_1.ADMIN_LIMITS.maxErrorMessageLength)
                : null,
            createdAt: toIso(run.createdAt),
            feedback: feedbackByRun.get(String(run._id)) || null,
        }));
        const feedbackRunMap = new Map();
        for (const run of feedbackRunDocs) {
            feedbackRunMap.set(String(run._id), run);
        }
        const recentFeedback = recentFeedbackDocs
            .filter((feedback) => feedback.rating === "up" || feedback.rating === "down")
            .map((feedback) => {
            const run = feedback.run ? feedbackRunMap.get(String(feedback.run)) : null;
            return {
                id: String(feedback._id),
                rating: feedback.rating,
                comment: feedback.comment || null,
                runId: feedback.run ? String(feedback.run) : null,
                runMode: (run === null || run === void 0 ? void 0 : run.mode) ? String(run.mode) : null,
                runStatus: (run === null || run === void 0 ? void 0 : run.status) ? String(run.status) : null,
                actorEmail: feedback.user
                    ? userEmailMap.get(String(feedback.user)) || null
                    : null,
                createdAt: toIso(feedback.createdAt),
            };
        });
        const recentIntake = recentIntakeDocs.map((draft) => {
            var _a;
            const totals = draft.totals || {};
            return {
                id: String(draft._id),
                title: String(draft.title || "Supply request draft"),
                status: draft.status === "approved" ? "approved" : "draft",
                reference: draft.reference || null,
                schoolName: String(draft.schoolName || "Partner school"),
                documentType: String(draft.documentType || "other"),
                itemCount: Number(totals.itemCount) || 0,
                matchedItemCount: Number(totals.matchedItemCount) || 0,
                needsReviewCount: Number(totals.needsReviewCount) || 0,
                estimatedTotal: Number(totals.estimatedTotal) || 0,
                sourceType: String(((_a = draft.source) === null || _a === void 0 ? void 0 : _a.type) || "text"),
                updatedAt: toIso(draft.updatedAt),
                approvedAt: toIso(draft.approvedAt),
            };
        });
        const audit = auditDocs.map((entry) => ({
            id: String(entry._id),
            action: String(entry.action || "unknown"),
            actorRole: entry.actorRole || null,
            actorEmail: entry.actor
                ? userEmailMap.get(String(entry.actor)) || null
                : null,
            entityType: String(entry.entityType || ""),
            entityId: entry.entityId || null,
            metadata: sanitizeAuditMetadata(entry.metadata),
            createdAt: toIso(entry.createdAt),
        }));
        return {
            generatedAt: now.toISOString(),
            range: {
                key: range,
                days: rangeConfig.days,
                label: rangeConfig.label,
            },
            health: (0, ai_service_1.getAiHealth)(),
            runs: runsDto,
            feedback: feedbackDto,
            intake: intakeDto,
            modes,
            tools,
            trend,
            recentRuns,
            recentFeedback,
            recentIntake,
            audit,
        };
    });
}
exports.getAdminAiOpsOverview = getAdminAiOpsOverview;
function getLatestAdminConversation(userId) {
    return __awaiter(this, void 0, void 0, function* () {
        const conversation = yield ai_models_1.AiConversation.findOne({
            user: userId,
            role: "admin",
        })
            .sort({ lastMessageAt: -1 })
            .lean();
        if (!conversation)
            return null;
        const messages = Array.isArray(conversation.messages)
            ? conversation.messages
            : [];
        const runIds = messages
            .map((message) => typeof (message === null || message === void 0 ? void 0 : message.runId) === "string" ? message.runId : "")
            .filter((runId) => mongoose_1.Types.ObjectId.isValid(runId));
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
            title: conversation.title || "Admin Copilot conversation",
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
exports.getLatestAdminConversation = getLatestAdminConversation;
