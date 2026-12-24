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
exports.estimatePublicChatRunReservationUsd = exports.getTodayBudgetSummary = exports.settlePublicChatBudget = exports.reservePublicChatBudget = void 0;
const config_1 = __importDefault(require("../../../config"));
const publicChat_constants_1 = require("./publicChat.constants");
const publicChat_errors_1 = require("./publicChat.errors");
const publicChat_models_1 = require("./publicChat.models");
const publicChat_utils_1 = require("./publicChat.utils");
function reservationCostForProvider(provider, pricing) {
    if (provider !== "claude")
        return 0;
    return (0, publicChat_utils_1.roundUsd)((publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxReservedInputTokens / 1000000) *
        pricing.inputUsdPerMillionTokens +
        (publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxOutputTokens / 1000000) *
            pricing.outputUsdPerMillionTokens);
}
/**
 * Atomically reserves a small worst-case cost and one global daily run slot
 * before calling the provider. The cap is enforced with an $expr so concurrent
 * requests cannot overshoot it.
 */
function reservePublicChatBudget() {
    return __awaiter(this, void 0, void 0, function* () {
        const dateKey = (0, publicChat_utils_1.getUtcDateKey)();
        const provider = config_1.default.publicChat.provider;
        const capUsd = config_1.default.publicChat.dailyBudgetUsd;
        const reservedCostUsd = reservationCostForProvider(provider, config_1.default.publicChat.claudePricing);
        yield publicChat_models_1.PublicChatBudget.updateOne({ dateKey }, {
            $setOnInsert: {
                dateKey,
                reservedUsd: 0,
                spentUsd: 0,
                reservedRuns: 0,
                completedRuns: 0,
                updatedAt: new Date(),
                createdAt: new Date(),
            },
        }, { upsert: true }).catch((error) => {
            if ((error === null || error === void 0 ? void 0 : error.code) !== 11000)
                throw error;
        });
        const updated = yield publicChat_models_1.PublicChatBudget.findOneAndUpdate({
            dateKey,
            reservedRuns: { $lt: publicChat_constants_1.PUBLIC_CHAT_LIMITS.rateLimits.globalRunsPerDay },
            $expr: {
                $lte: [
                    {
                        $add: [
                            { $ifNull: ["$spentUsd", 0] },
                            { $ifNull: ["$reservedUsd", 0] },
                            reservedCostUsd,
                        ],
                    },
                    capUsd,
                ],
            },
        }, {
            $inc: { reservedUsd: reservedCostUsd, reservedRuns: 1 },
            $set: { updatedAt: new Date() },
        }, { new: true }).lean();
        if (!updated) {
            const existing = yield publicChat_models_1.PublicChatBudget.findOne({ dateKey }).lean();
            if (existing &&
                Number(existing.reservedRuns || 0) >=
                    publicChat_constants_1.PUBLIC_CHAT_LIMITS.rateLimits.globalRunsPerDay) {
                throw new publicChat_errors_1.PublicChatError("GLOBAL_DAILY_LIMIT", "The EduDrop Assistant has reached today's question limit. Please try again tomorrow.", { retryable: true, httpStatus: 429 });
            }
            throw new publicChat_errors_1.PublicChatError("BUDGET_EXHAUSTED", "The EduDrop Assistant has reached its daily usage budget. Please try again tomorrow.", { retryable: true, httpStatus: 503 });
        }
        return { dateKey, reservedCostUsd, started: true };
    });
}
exports.reservePublicChatBudget = reservePublicChatBudget;
/**
 * Releases the reservation and records actual spend. If the run failed or was
 * canceled after reaching the provider, the reserved worst-case cost is kept as
 * spent so the hard daily budget cannot drift upward.
 */
function settlePublicChatBudget(reservation, settlement) {
    return __awaiter(this, void 0, void 0, function* () {
        const actual = Math.max(0, (0, publicChat_utils_1.roundUsd)(settlement.actualCostUsd));
        const charged = settlement.completed || !settlement.reachedProvider
            ? actual
            : Math.max(actual, reservation.reservedCostUsd);
        yield publicChat_models_1.PublicChatBudget.updateOne({ dateKey: reservation.dateKey }, {
            $inc: {
                reservedUsd: -reservation.reservedCostUsd,
                spentUsd: charged,
                completedRuns: settlement.completed ? 1 : 0,
            },
            $set: { updatedAt: new Date() },
        }).catch((error) => {
            console.error("[PublicChat] Failed to settle budget:", error);
        });
    });
}
exports.settlePublicChatBudget = settlePublicChatBudget;
function getTodayBudgetSummary() {
    return __awaiter(this, void 0, void 0, function* () {
        const dateKey = (0, publicChat_utils_1.getUtcDateKey)();
        const doc = yield publicChat_models_1.PublicChatBudget.findOne({ dateKey }).lean();
        const capUsd = config_1.default.publicChat.dailyBudgetUsd;
        const spentUsd = (0, publicChat_utils_1.roundUsd)(Number((doc === null || doc === void 0 ? void 0 : doc.spentUsd) || 0));
        const reservedUsd = (0, publicChat_utils_1.roundUsd)(Number((doc === null || doc === void 0 ? void 0 : doc.reservedUsd) || 0));
        return {
            dateKey,
            capUsd,
            spentUsd,
            reservedUsd,
            remainingUsd: (0, publicChat_utils_1.roundUsd)(Math.max(0, capUsd - spentUsd - reservedUsd)),
            completedRunsToday: Number((doc === null || doc === void 0 ? void 0 : doc.completedRuns) || 0),
            globalRunsPerDay: publicChat_constants_1.PUBLIC_CHAT_LIMITS.rateLimits.globalRunsPerDay,
        };
    });
}
exports.getTodayBudgetSummary = getTodayBudgetSummary;
function estimatePublicChatRunReservationUsd() {
    return reservationCostForProvider(config_1.default.publicChat.provider, config_1.default.publicChat.claudePricing);
}
exports.estimatePublicChatRunReservationUsd = estimatePublicChatRunReservationUsd;
