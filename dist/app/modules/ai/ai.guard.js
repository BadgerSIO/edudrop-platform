"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resetAiGuardStateForTests = exports.releaseAiRunSlot = exports.acquireAiRunSlot = exports.aiRateLimit = void 0;
const crypto_1 = require("crypto");
const http_status_1 = __importDefault(require("http-status"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const ai_constants_1 = require("./ai.constants");
const rateWindows = new Map();
const activeRunSlots = new Map();
let lastSweepAt = 0;
function resolveActorKey(req, res) {
    var _a, _b;
    const userId = (_a = res.locals.user) === null || _a === void 0 ? void 0 : _a._id;
    if (userId)
        return `user:${String(userId)}`;
    const forwarded = req.ip || ((_b = req.socket) === null || _b === void 0 ? void 0 : _b.remoteAddress) || "unknown";
    return `ip:${String(forwarded)}`;
}
function sweepIfNeeded(now) {
    if (now - lastSweepAt < ai_constants_1.AI_HARDENING.rateLimitSweepIntervalMs)
        return;
    lastSweepAt = now;
    for (const [key, timestamps] of rateWindows) {
        const fresh = timestamps.filter((timestamp) => now - timestamp < ai_constants_1.AI_HARDENING.maxRateLimitWindowMs);
        if (fresh.length === 0)
            rateWindows.delete(key);
        else
            rateWindows.set(key, fresh);
    }
    for (const [key, entry] of activeRunSlots) {
        if (entry.expiresAt <= now)
            activeRunSlots.delete(key);
    }
    if (rateWindows.size > ai_constants_1.AI_HARDENING.maxTrackedKeys) {
        const excess = rateWindows.size - ai_constants_1.AI_HARDENING.maxTrackedKeys;
        let removed = 0;
        for (const key of rateWindows.keys()) {
            rateWindows.delete(key);
            removed += 1;
            if (removed >= excess)
                break;
        }
    }
}
function aiRateLimit(options) {
    return (req, res, next) => {
        var _a;
        const now = Date.now();
        sweepIfNeeded(now);
        const key = `${options.bucket}:${resolveActorKey(req, res)}`;
        const existing = rateWindows.get(key) || [];
        const recent = existing.filter((timestamp) => now - timestamp < options.windowMs);
        if (recent.length >= options.limit) {
            const oldest = (_a = recent[0]) !== null && _a !== void 0 ? _a : now;
            const retryAfterMs = Math.max(1000, options.windowMs - (now - oldest));
            const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
            res.setHeader("Retry-After", String(retryAfterSeconds));
            res.setHeader("X-RateLimit-Limit", String(options.limit));
            res.setHeader("X-RateLimit-Remaining", "0");
            res.setHeader("X-RateLimit-Reset", String(Math.ceil((oldest + options.windowMs) / 1000)));
            const message = options.message ||
                `Too many AI requests. Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"} and try again.`;
            return next(new ApiError_1.default(http_status_1.default.TOO_MANY_REQUESTS, message));
        }
        recent.push(now);
        rateWindows.set(key, recent);
        res.setHeader("X-RateLimit-Limit", String(options.limit));
        res.setHeader("X-RateLimit-Remaining", String(Math.max(0, options.limit - recent.length)));
        return next();
    };
}
exports.aiRateLimit = aiRateLimit;
function acquireAiRunSlot(scope, userId) {
    const now = Date.now();
    sweepIfNeeded(now);
    const key = `${scope}:${userId || "unknown"}`;
    const existing = activeRunSlots.get(key);
    if (existing && existing.expiresAt > now) {
        return {
            acquired: false,
            retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
        };
    }
    const token = (0, crypto_1.randomUUID)();
    activeRunSlots.set(key, {
        token,
        expiresAt: now + ai_constants_1.AI_HARDENING.runSlotTtlMs,
    });
    return { acquired: true, token };
}
exports.acquireAiRunSlot = acquireAiRunSlot;
function releaseAiRunSlot(scope, userId, token) {
    const key = `${scope}:${userId || "unknown"}`;
    const existing = activeRunSlots.get(key);
    if ((existing === null || existing === void 0 ? void 0 : existing.token) === token) {
        activeRunSlots.delete(key);
    }
}
exports.releaseAiRunSlot = releaseAiRunSlot;
function resetAiGuardStateForTests() {
    rateWindows.clear();
    activeRunSlots.clear();
    lastSweepAt = 0;
}
exports.resetAiGuardStateForTests = resetAiGuardStateForTests;
