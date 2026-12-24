"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toolStage = exports.buildProviderMessages = exports.formatUsdCompact = exports.escapeRegex = exports.sanitizeStoredString = exports.sanitizeQuestionForStorage = exports.estimateReservedCostUsd = exports.calculateClaudeCostUsd = exports.roundUsd = exports.getUtcDateKey = void 0;
const publicChat_constants_1 = require("./publicChat.constants");
function getUtcDateKey(date = new Date()) {
    return date.toISOString().slice(0, 10);
}
exports.getUtcDateKey = getUtcDateKey;
function roundUsd(value) {
    if (!Number.isFinite(value) || value <= 0)
        return 0;
    return Math.round(value * 1000000) / 1000000;
}
exports.roundUsd = roundUsd;
function calculateClaudeCostUsd(usage, pricing) {
    const inputTokens = Math.max(0, Number(usage.inputTokens) || 0);
    const outputTokens = Math.max(0, Number(usage.outputTokens) || 0);
    const cost = (inputTokens / 1000000) * pricing.inputUsdPerMillionTokens +
        (outputTokens / 1000000) * pricing.outputUsdPerMillionTokens;
    return roundUsd(cost);
}
exports.calculateClaudeCostUsd = calculateClaudeCostUsd;
function estimateReservedCostUsd(pricing, maxOutputTokens = publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxOutputTokens) {
    return calculateClaudeCostUsd({
        inputTokens: publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxReservedInputTokens,
        outputTokens: maxOutputTokens,
    }, pricing);
}
exports.estimateReservedCostUsd = estimateReservedCostUsd;
/**
 * Strips obvious personal/contact data before a trimmed question is persisted.
 * The live request still uses the original message; only stored telemetry is
 * sanitized. Assistant replies and full transcripts are never stored.
 */
function sanitizeQuestionForStorage(question) {
    let value = String(question || "")
        .normalize("NFKC")
        .replace(/\s+/g, " ")
        .trim();
    value = value.replace(/https?:\/\/\S+/gi, "[link]");
    value = value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]");
    value = value.replace(/\+?\d[\d\s().-]{7,}\d/g, (match) => {
        const digits = match.replace(/\D/g, "");
        return digits.length >= 8 ? "[phone]" : match;
    });
    return value.slice(0, publicChat_constants_1.PUBLIC_CHAT_LIMITS.storedQuestionMaxChars).trim();
}
exports.sanitizeQuestionForStorage = sanitizeQuestionForStorage;
function sanitizeStoredString(value, maxChars) {
    return String(value || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maxChars);
}
exports.sanitizeStoredString = sanitizeStoredString;
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
exports.escapeRegex = escapeRegex;
function formatUsdCompact(amount) {
    const value = Number.isFinite(amount) ? amount : 0;
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: value % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(value);
}
exports.formatUsdCompact = formatUsdCompact;
/**
 * Builds a role-alternating provider conversation from client-supplied history.
 * History is untrusted: roles are restricted, leading assistant messages are
 * dropped, and consecutive same-role messages are merged.
 */
function buildProviderMessages(history, currentMessage) {
    const normalized = [];
    for (const item of history.slice(-publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessages)) {
        if (!item || (item.role !== "user" && item.role !== "assistant"))
            continue;
        const content = String(item.content || "").trim();
        if (!content)
            continue;
        if (normalized.length === 0 && item.role !== "user")
            continue;
        const last = normalized[normalized.length - 1];
        if (last && last.role === item.role) {
            last.content = `${last.content}\n\n${content}`.slice(-publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessageChars);
        }
        else {
            normalized.push({
                role: item.role,
                content: content.slice(0, publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessageChars),
            });
        }
    }
    const current = String(currentMessage || "").trim();
    const last = normalized[normalized.length - 1];
    if (last && last.role === "user") {
        last.content = `${last.content}\n\n${current}`.slice(-publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessageChars);
    }
    else {
        normalized.push({ role: "user", content: current });
    }
    return normalized.map((item) => ({
        role: item.role,
        content: item.content,
    }));
}
exports.buildProviderMessages = buildProviderMessages;
function toolStage(name) {
    return publicChat_constants_1.PUBLIC_CHAT_TOOL_STAGES[name];
}
exports.toolStage = toolStage;
