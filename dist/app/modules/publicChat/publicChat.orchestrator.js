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
exports.createMockProviderForTests = exports.streamPublicChatRun = void 0;
const crypto_1 = require("crypto");
const config_1 = __importDefault(require("../../../config"));
const publicChat_constants_1 = require("./publicChat.constants");
const publicChat_prompts_1 = require("./publicChat.prompts");
const publicChat_providers_1 = require("./publicChat.providers");
const publicChat_tools_1 = require("./publicChat.tools");
const publicChat_utils_1 = require("./publicChat.utils");
const publicChat_models_1 = require("./publicChat.models");
const publicChat_errors_1 = require("./publicChat.errors");
function writeEvent(res, event, payload) {
    if (res.writableEnded || res.destroyed)
        return false;
    try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
        return true;
    }
    catch (_a) {
        return false;
    }
}
function toolStageFor(name) {
    return (publicChat_constants_1.PUBLIC_CHAT_TOOL_STAGES[name] || {
        stage: "checking_data",
        running: "Checking EduDrop data…",
        done: "EduDrop data checked",
    });
}
/**
 * Runs the tool-calling loop, streams SSE events, and persists only anonymous,
 * sanitized run telemetry. Generated replies and full prompts are never stored.
 */
function streamPublicChatRun(input) {
    return __awaiter(this, void 0, void 0, function* () {
        const { res, signal } = input;
        const provider = input.provider || (0, publicChat_providers_1.createPublicChatProvider)();
        const runId = (0, crypto_1.randomUUID)();
        const startedAtMs = Date.now();
        const send = (event, payload) => writeEvent(res, event, payload);
        const history = input.history.slice(-publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessages);
        const providerMessages = (0, publicChat_utils_1.buildProviderMessages)(history, input.message);
        const usage = { inputTokens: 0, outputTokens: 0 };
        const toolRecords = [];
        const cards = [];
        const seenCardIds = new Set();
        let emittedText = false;
        let pendingTurnBreak = false;
        let finalStatus = "error";
        let errorCode = null;
        const createCallId = () => `tool_${(0, crypto_1.randomUUID)().slice(0, 12)}`;
        const streamText = (delta) => {
            if (!delta)
                return;
            if (!emittedText) {
                emittedText = true;
                pendingTurnBreak = false;
                send("status", {
                    stage: "composing",
                    label: publicChat_constants_1.PUBLIC_CHAT_STAGE_LABELS.composing,
                });
            }
            else if (pendingTurnBreak) {
                pendingTurnBreak = false;
                send("token", { delta: "\n\n" });
            }
            send("token", { delta });
        };
        send("status", {
            stage: "thinking",
            label: publicChat_constants_1.PUBLIC_CHAT_STAGE_LABELS.thinking,
        });
        try {
            for (let round = 0; round <= publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxToolRounds; round += 1) {
                pendingTurnBreak = emittedText;
                if (signal.aborted) {
                    const error = new Error("Aborted");
                    error.name = "AbortError";
                    throw error;
                }
                const turn = yield provider.completeTurn({
                    system: publicChat_prompts_1.PUBLIC_CHAT_SYSTEM_PROMPT,
                    messages: providerMessages,
                    tools: publicChat_tools_1.PUBLIC_CHAT_TOOL_DEFINITIONS,
                    maxOutputTokens: publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxOutputTokens,
                    signal,
                    onText: streamText,
                });
                usage.inputTokens += Math.max(0, Number(turn.usage.inputTokens) || 0);
                usage.outputTokens += Math.max(0, Number(turn.usage.outputTokens) || 0);
                if (turn.stopReason === "refusal") {
                    throw new publicChat_errors_1.PublicChatError("REFUSAL", "I can't help with that request. Please ask about EduDrop partner schools, campus needs, or how sponsorship works.", { retryable: false, runStatus: "blocked" });
                }
                const toolCalls = (turn.toolCalls || []).slice(0, publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxToolCallsPerRound);
                if (toolCalls.length === 0) {
                    if (!emittedText && round === 0) {
                        streamText(publicChat_constants_1.PUBLIC_CHAT_STAGE_LABELS.fallback);
                    }
                    break;
                }
                if (round === publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxToolRounds) {
                    // Tool budget exhausted: do not execute more tools. If the model only
                    // produced tool calls, give the visitor a safe grounded fallback.
                    if (!emittedText)
                        streamText(publicChat_constants_1.PUBLIC_CHAT_STAGE_LABELS.fallback);
                    break;
                }
                const normalizedCalls = toolCalls.map((call) => ({
                    id: call.id || createCallId(),
                    name: String(call.name || "").trim(),
                    input: call.input && typeof call.input === "object" ? call.input : {},
                }));
                providerMessages.push({
                    role: "assistant",
                    content: turn.text || "",
                    toolCalls: normalizedCalls,
                });
                const toolResults = [];
                for (const call of normalizedCalls) {
                    const stage = toolStageFor(call.name);
                    send("status", {
                        stage: stage.stage,
                        label: stage.running,
                        tool: call.name,
                        state: "running",
                    });
                    const toolStartedAt = Date.now();
                    let outcome;
                    try {
                        outcome = yield (0, publicChat_tools_1.executePublicChatTool)(call.name, call.input);
                    }
                    catch (error) {
                        console.error("[PublicChat] Tool execution failed:", call.name, error);
                        outcome = {
                            ok: false,
                            output: { error: "Tool execution failed" },
                            cards: undefined,
                        };
                    }
                    const durationMs = Math.max(0, Date.now() - toolStartedAt);
                    send("status", {
                        stage: stage.stage,
                        label: outcome.ok ? stage.done : "Could not check EduDrop data",
                        tool: call.name,
                        state: outcome.ok ? "done" : "error",
                    });
                    toolRecords.push({
                        name: call.name,
                        label: outcome.ok ? stage.done : "Tool check failed",
                        status: outcome.ok ? "done" : "error",
                        durationMs,
                    });
                    if (Array.isArray(outcome.cards) && outcome.cards.length > 0) {
                        for (const card of outcome.cards) {
                            if (cards.length >= publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxRecommendations)
                                break;
                            if (seenCardIds.has(card.id))
                                continue;
                            seenCardIds.add(card.id);
                            cards.push(card);
                        }
                    }
                    toolResults.push({
                        tool_use_id: call.id,
                        name: call.name,
                        content: JSON.stringify(outcome.output),
                        is_error: !outcome.ok,
                    });
                }
                providerMessages.push({
                    role: "user",
                    content: "",
                    toolResults,
                });
            }
            if (cards.length > 0) {
                send("recommendations", { items: cards });
            }
            if (!emittedText) {
                streamText(publicChat_constants_1.PUBLIC_CHAT_STAGE_LABELS.fallback);
            }
            finalStatus = "completed";
            errorCode = null;
        }
        catch (error) {
            if (input.isClientClosed()) {
                finalStatus = "canceled";
                errorCode = "CLIENT_CLOSED";
            }
            else if (input.isTimedOut()) {
                finalStatus = "error";
                errorCode = "TIMEOUT";
                send("error", {
                    code: "TIMEOUT",
                    message: "The assistant took too long to respond. Please try again.",
                    retryable: true,
                });
            }
            else if ((0, publicChat_errors_1.isAbortLikeError)(error)) {
                finalStatus = "canceled";
                errorCode = "ABORTED";
            }
            else if (error instanceof publicChat_errors_1.PublicChatError) {
                finalStatus = error.runStatus;
                errorCode = error.code;
                send("error", {
                    code: error.code,
                    message: error.message,
                    retryable: error.retryable,
                });
            }
            else {
                const mapped = (0, publicChat_errors_1.mapProviderError)(error);
                finalStatus = "error";
                errorCode = mapped.code;
                send("error", {
                    code: mapped.code,
                    message: mapped.message,
                    retryable: mapped.retryable,
                });
            }
        }
        const latencyMs = Math.max(0, Date.now() - startedAtMs);
        const costUsd = provider.name === "claude"
            ? (0, publicChat_utils_1.calculateClaudeCostUsd)(usage, config_1.default.publicChat.claudePricing)
            : 0;
        const result = {
            runId,
            status: finalStatus,
            usage,
            costUsd,
            tools: toolRecords,
            recommendationCount: cards.length,
            latencyMs,
            errorCode,
        };
        yield persistPublicChatRun(Object.assign(Object.assign({}, result), { sessionId: input.sessionId, question: (0, publicChat_utils_1.sanitizeQuestionForStorage)(input.message), provider: provider.name, model: provider.model }));
        if (finalStatus === "completed" &&
            !input.isClientClosed() &&
            !res.writableEnded &&
            !res.destroyed) {
            send("done", { runId });
        }
        return result;
    });
}
exports.streamPublicChatRun = streamPublicChatRun;
function persistPublicChatRun(input) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        try {
            yield publicChat_models_1.PublicChatRun.create({
                runId: input.runId,
                sessionId: input.sessionId,
                question: input.question,
                status: input.status,
                provider: input.provider,
                model: input.model,
                tools: input.tools,
                inputTokens: input.usage.inputTokens,
                outputTokens: input.usage.outputTokens,
                costUsd: input.costUsd,
                latencyMs: input.latencyMs,
                recommendationCount: input.recommendationCount,
                errorCode: (_a = input.errorCode) !== null && _a !== void 0 ? _a : null,
                createdAt: new Date(),
            });
        }
        catch (error) {
            console.error("[PublicChat] Failed to persist anonymous run:", error);
        }
    });
}
/** Exposed for tests to exercise the deterministic mock provider directly. */
function createMockProviderForTests() {
    return new publicChat_providers_1.MockPublicChatProvider();
}
exports.createMockProviderForTests = createMockProviderForTests;
