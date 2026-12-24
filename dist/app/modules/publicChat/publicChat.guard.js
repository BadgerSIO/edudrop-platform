"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resetPublicChatGuardForTests = exports.publicChatRateLimit = exports.assertPublicChatReady = exports.isPublicChatAvailable = exports.isPublicChatProviderReady = exports.releasePublicChatRunSlot = exports.acquirePublicChatRunSlot = exports.consumePublicChatRateLimit = void 0;
const http_status_1 = __importDefault(require("http-status"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const config_1 = __importDefault(require("../../../config"));
const publicChat_constants_1 = require("./publicChat.constants");
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 1000;
const MAX_TRACKED_KEYS = 5000;
const rateWindows = new Map();
const activeRunSlots = new Map();
let lastSweepAt = 0;
function resolveClientIp(req) {
    var _a;
    const forwarded = req.ip || ((_a = req.socket) === null || _a === void 0 ? void 0 : _a.remoteAddress) || "unknown";
    return String(forwarded);
}
function sweepIfNeeded(now) {
    if (now - lastSweepAt < SWEEP_INTERVAL_MS)
        return;
    lastSweepAt = now;
    for (const [key, timestamps] of rateWindows) {
        const fresh = timestamps.filter((timestamp) => now - timestamp < DAY_MS);
        if (fresh.length === 0)
            rateWindows.delete(key);
        else
            rateWindows.set(key, fresh);
    }
    for (const [key, entry] of activeRunSlots) {
        if (entry.expiresAt <= now)
            activeRunSlots.delete(key);
    }
    if (rateWindows.size > MAX_TRACKED_KEYS) {
        const excess = rateWindows.size - MAX_TRACKED_KEYS;
        let removed = 0;
        for (const key of rateWindows.keys()) {
            rateWindows.delete(key);
            removed += 1;
            if (removed >= excess)
                break;
        }
    }
}
/**
 * Counts one request against both a per-minute and a UTC-day window for the
 * client IP. Returns remaining counts and retry metadata when limited.
 */
function consumePublicChatRateLimit(req, bucket, perMinute, perDay) {
    var _a;
    const now = Date.now();
    sweepIfNeeded(now);
    const key = `${bucket}:${resolveClientIp(req)}`;
    const existing = rateWindows.get(key) || [];
    const fresh = existing.filter((timestamp) => now - timestamp < DAY_MS);
    const minuteWindow = fresh.filter((timestamp) => now - timestamp < MINUTE_MS);
    const dayStart = new Date(now);
    dayStart.setUTCHours(0, 0, 0, 0);
    const todayCount = fresh.filter((timestamp) => timestamp >= dayStart.getTime()).length;
    if (minuteWindow.length >= perMinute) {
        const oldest = (_a = minuteWindow[0]) !== null && _a !== void 0 ? _a : now;
        return {
            allowed: false,
            reason: "minute",
            retryAfterSeconds: Math.max(1, Math.ceil((MINUTE_MS - (now - oldest)) / 1000)),
        };
    }
    if (todayCount >= perDay) {
        const tomorrow = dayStart.getTime() + DAY_MS;
        return {
            allowed: false,
            reason: "day",
            retryAfterSeconds: Math.max(1, Math.ceil((tomorrow - now) / 1000)),
        };
    }
    fresh.push(now);
    rateWindows.set(key, fresh);
    return { allowed: true };
}
exports.consumePublicChatRateLimit = consumePublicChatRateLimit;
function acquirePublicChatRunSlot(req) {
    const now = Date.now();
    sweepIfNeeded(now);
    const key = resolveClientIp(req);
    const existing = activeRunSlots.get(key);
    if (existing && existing.expiresAt > now) {
        return {
            acquired: false,
            retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
        };
    }
    const token = `${now}-${Math.random().toString(36).slice(2)}`;
    activeRunSlots.set(key, {
        token,
        expiresAt: now + publicChat_constants_1.PUBLIC_CHAT_LIMITS.overallRunTimeoutMs + 5000,
    });
    return { acquired: true, token };
}
exports.acquirePublicChatRunSlot = acquirePublicChatRunSlot;
function releasePublicChatRunSlot(req, token) {
    const key = resolveClientIp(req);
    const existing = activeRunSlots.get(key);
    if ((existing === null || existing === void 0 ? void 0 : existing.token) === token)
        activeRunSlots.delete(key);
}
exports.releasePublicChatRunSlot = releasePublicChatRunSlot;
function isPublicChatProviderReady() {
    const { enabled, provider, anthropicApiKey, claudeModel } = config_1.default.publicChat;
    if (!enabled)
        return false;
    if (config_1.default.env === "production" && provider === "mock" && !config_1.default.publicChat.allowMockInProduction) {
        return false;
    }
    if (provider === "claude") {
        return Boolean(anthropicApiKey && claudeModel);
    }
    return true;
}
exports.isPublicChatProviderReady = isPublicChatProviderReady;
function isPublicChatAvailable() {
    return isPublicChatProviderReady();
}
exports.isPublicChatAvailable = isPublicChatAvailable;
function assertPublicChatReady() {
    const { enabled, provider } = config_1.default.publicChat;
    if (!enabled) {
        throw new ApiError_1.default(http_status_1.default.SERVICE_UNAVAILABLE, "The EduDrop Assistant is currently unavailable.");
    }
    if (config_1.default.env === "production" &&
        provider === "mock" &&
        !config_1.default.publicChat.allowMockInProduction) {
        throw new ApiError_1.default(http_status_1.default.SERVICE_UNAVAILABLE, "The EduDrop Assistant is currently unavailable.");
    }
    if (provider === "claude" && (!config_1.default.publicChat.anthropicApiKey || !config_1.default.publicChat.claudeModel)) {
        throw new ApiError_1.default(http_status_1.default.SERVICE_UNAVAILABLE, "The EduDrop Assistant is currently unavailable.");
    }
}
exports.assertPublicChatReady = assertPublicChatReady;
function publicChatRateLimit(bucket, perMinute, perDay) {
    return (req, res, next) => {
        const result = consumePublicChatRateLimit(req, bucket, perMinute, perDay);
        if (!result.allowed) {
            res.setHeader("Retry-After", String(result.retryAfterSeconds));
            return next(new ApiError_1.default(http_status_1.default.TOO_MANY_REQUESTS, result.reason === "minute"
                ? "You're asking a lot of questions right now. Please wait a moment and try again."
                : "You've reached today's question limit. Please try again tomorrow."));
        }
        return next();
    };
}
exports.publicChatRateLimit = publicChatRateLimit;
function resetPublicChatGuardForTests() {
    rateWindows.clear();
    activeRunSlots.clear();
    lastSweepAt = 0;
}
exports.resetPublicChatGuardForTests = resetPublicChatGuardForTests;
