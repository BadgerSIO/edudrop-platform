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
exports.streamPreparedDonorRun = exports.prepareDonorRun = void 0;
const crypto_1 = require("crypto");
const http_status_1 = __importDefault(require("http-status"));
const config_1 = __importDefault(require("../../../config"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const ai_constants_1 = require("./ai.constants");
const ai_models_1 = require("./ai.models");
const ai_prompts_1 = require("./ai.prompts");
const ai_provider_1 = require("./ai.provider");
const ai_service_1 = require("./ai.service");
const ai_tools_1 = require("./ai.tools");
const donar_model_1 = require("../donar/donar.model");
class AiAgentError extends Error {
    constructor(code, message, retryable) {
        super(message);
        this.name = "AiAgentError";
        this.code = code;
        this.retryable = retryable;
    }
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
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
function prepareDonorRun(input) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        if (!(0, ai_provider_1.isAiConfigured)()) {
            throw new ApiError_1.default(http_status_1.default.SERVICE_UNAVAILABLE, "AI Copilot is not configured on this server. Add GEMINI_API_KEY to the backend environment to enable it.");
        }
        const user = input.user;
        if (!(user === null || user === void 0 ? void 0 : user._id)) {
            throw new ApiError_1.default(http_status_1.default.UNAUTHORIZED, "Unauthorized");
        }
        const email = String(input.email || user.email || "").trim().toLowerCase();
        if (!email) {
            throw new ApiError_1.default(http_status_1.default.UNAUTHORIZED, "Unauthorized");
        }
        let conversation = null;
        if (input.conversationId) {
            conversation = yield ai_models_1.AiConversation.findOne({
                _id: input.conversationId,
                user: user._id,
                role: "donar",
            }).lean();
            if (!conversation) {
                throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "Conversation not found");
            }
        }
        const existingMessages = Array.isArray(conversation === null || conversation === void 0 ? void 0 : conversation.messages)
            ? conversation.messages
            : [];
        const historyMessages = existingMessages.slice(-ai_constants_1.AI_LIMITS.maxHistoryMessages);
        const history = historyMessages
            .filter((message) => ((message === null || message === void 0 ? void 0 : message.role) === "user" || (message === null || message === void 0 ? void 0 : message.role) === "assistant") &&
            typeof (message === null || message === void 0 ? void 0 : message.content) === "string" &&
            message.content.trim().length > 0)
            .map((message) => ({
            role: message.role === "assistant" ? "model" : "user",
            parts: [{ text: message.content.trim().slice(0, 4000) }],
        }));
        const now = new Date();
        const userMessage = {
            id: (0, crypto_1.randomUUID)(),
            role: "user",
            content: input.message,
            runId: null,
            artifact: null,
            tools: [],
            createdAt: now,
        };
        let conversationId;
        if (conversation) {
            conversationId = String(conversation._id);
            yield ai_models_1.AiConversation.updateOne({ _id: conversation._id }, {
                $push: {
                    messages: {
                        $each: [userMessage],
                        $slice: -ai_constants_1.AI_LIMITS.maxStoredMessages,
                    },
                },
                $set: { lastMessageAt: now, mode: input.mode },
            });
        }
        else {
            const created = yield ai_models_1.AiConversation.create({
                user: user._id,
                role: "donar",
                mode: input.mode,
                title: input.message.replace(/\s+/g, " ").trim().slice(0, 80),
                messages: [userMessage],
                lastMessageAt: now,
            });
            conversationId = String(created._id);
        }
        const run = yield ai_models_1.AiRun.create({
            user: user._id,
            role: "donar",
            mode: input.mode,
            conversationId,
            userMessage: input.message,
            status: "running",
            model: config_1.default.gemini.model,
            startedAt: now,
        });
        const donorOr = [
            { email: { $regex: `^${escapeRegex(email)}$`, $options: "i" } },
        ];
        if (user.donar)
            donorOr.unshift({ _id: user.donar });
        const donor = yield donar_model_1.Donar.findOne({ $or: donorOr })
            .select("name.firstName")
            .lean();
        void (0, ai_service_1.logAudit)({
            actor: user._id,
            actorRole: "donar",
            action: "ai.run.started",
            entityType: "AiRun",
            entityId: String(run._id),
            metadata: { mode: input.mode, model: config_1.default.gemini.model },
        });
        return {
            runId: String(run._id),
            conversationId,
            history,
            message: input.message,
            mode: input.mode,
            email,
            user,
            donorFirstName: ((_a = donor === null || donor === void 0 ? void 0 : donor.name) === null || _a === void 0 ? void 0 : _a.firstName) || "there",
            startedAt: now,
            startedAtMs: Date.now(),
        };
    });
}
exports.prepareDonorRun = prepareDonorRun;
function streamPreparedDonorRun(input) {
    return __awaiter(this, void 0, void 0, function* () {
        const { res, prepared, signal, isTimedOut } = input;
        const send = (event, payload) => writeEvent(res, event, payload);
        const usage = {
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
        };
        const toolCalls = [];
        let artifact = null;
        let assistantText = "";
        let answerReady = false;
        try {
            send("run_started", {
                runId: prepared.runId,
                conversationId: prepared.conversationId,
                mode: prepared.mode,
            });
            send("step", {
                id: "understand",
                label: "Understanding your request",
                status: "running",
            });
            let understandClosed = false;
            let composeOpen = false;
            const closeUnderstand = () => {
                if (understandClosed)
                    return;
                understandClosed = true;
                send("step", {
                    id: "understand",
                    label: "Understanding your request",
                    status: "done",
                });
            };
            const openCompose = () => {
                if (composeOpen)
                    return;
                composeOpen = true;
                send("step", {
                    id: "compose",
                    label: "Writing your answer",
                    status: "running",
                });
            };
            const closeCompose = () => {
                if (!composeOpen)
                    return;
                composeOpen = false;
                send("step", {
                    id: "compose",
                    label: "Writing your answer",
                    status: "done",
                });
            };
            const systemPrompt = (0, ai_prompts_1.buildDonorSystemPrompt)({
                mode: prepared.mode,
                donorFirstName: prepared.donorFirstName,
            });
            const toolDeclarations = ai_tools_1.DONOR_TOOL_DECLARATIONS;
            const contents = [
                ...prepared.history,
                { role: "user", parts: [{ text: prepared.message }] },
            ];
            const toolContext = {
                email: prepared.email,
                user: prepared.user,
                role: "donar",
            };
            for (let round = 0; round <= ai_constants_1.AI_LIMITS.maxToolRounds; round += 1) {
                const result = yield (0, ai_provider_1.streamGeminiContent)({
                    contents,
                    systemPrompt,
                    tools: toolDeclarations,
                    signal,
                    onToken: (delta) => {
                        if (!delta)
                            return;
                        closeUnderstand();
                        openCompose();
                        assistantText += delta;
                        send("token", { delta });
                    },
                });
                usage.promptTokens += result.usage.promptTokens;
                usage.completionTokens += result.usage.completionTokens;
                usage.totalTokens += result.usage.totalTokens;
                if (result.functionCalls.length === 0) {
                    closeUnderstand();
                    closeCompose();
                    answerReady = true;
                    break;
                }
                if (round === ai_constants_1.AI_LIMITS.maxToolRounds) {
                    throw new AiAgentError("AI_MAX_TOOL_ROUNDS", "I needed too many research steps to answer that. Please try a narrower question.", true);
                }
                closeUnderstand();
                closeCompose();
                const modelParts = result.modelParts.length > 0
                    ? result.modelParts
                    : result.functionCalls.map((call) => ({
                        functionCall: { id: call.id, name: call.name, args: call.args },
                    }));
                contents.push({ role: "model", parts: modelParts });
                const functionResponseParts = [];
                for (const call of result.functionCalls) {
                    const callId = call.id || (0, crypto_1.randomUUID)();
                    const label = (0, ai_tools_1.getToolLabel)(call.name);
                    const argsSummary = (0, ai_tools_1.summarizeToolArgs)(call.name, call.args);
                    const toolStartedAt = Date.now();
                    send("tool_call", {
                        id: callId,
                        name: call.name,
                        label,
                        argsSummary,
                    });
                    let outcome;
                    try {
                        outcome = yield (0, ai_tools_1.executeDonorTool)(call.name, call.args, toolContext);
                    }
                    catch (toolError) {
                        console.error(`[AI] Tool "${call.name}" failed:`, toolError);
                        outcome = {
                            ok: false,
                            result: { error: "The tool could not complete that lookup." },
                            summary: "Lookup failed",
                        };
                    }
                    const durationMs = Date.now() - toolStartedAt;
                    send("tool_result", {
                        id: callId,
                        name: call.name,
                        label,
                        ok: outcome.ok,
                        summary: outcome.summary,
                        durationMs,
                    });
                    toolCalls.push({
                        id: callId,
                        name: call.name,
                        label,
                        status: outcome.ok ? "done" : "error",
                        summary: outcome.summary,
                        durationMs,
                    });
                    if (outcome.artifact) {
                        artifact = outcome.artifact;
                        send("artifact", outcome.artifact);
                    }
                    functionResponseParts.push({
                        functionResponse: {
                            name: call.name,
                            response: { result: outcome.result },
                        },
                    });
                }
                contents.push({ role: "user", parts: functionResponseParts });
            }
            if (!answerReady) {
                throw new AiAgentError("AI_MAX_TOOL_ROUNDS", "I could not finish that request. Please try rephrasing it.", true);
            }
            let finalContent = assistantText.trim();
            if (!finalContent) {
                finalContent = artifact
                    ? artifact.intro || "Here are the best matches I found."
                    : "I couldn't find a matching result for that request. Try naming a state, school, product, or asking about your donation impact.";
                send("token", { delta: finalContent });
            }
            const completedAt = new Date();
            const latencyMs = completedAt.getTime() - prepared.startedAtMs;
            const messageId = (0, crypto_1.randomUUID)();
            const assistantMessage = {
                id: messageId,
                role: "assistant",
                content: finalContent,
                runId: prepared.runId,
                artifact: artifact || null,
                tools: toolCalls,
                createdAt: completedAt,
            };
            try {
                yield ai_models_1.AiConversation.updateOne({ _id: prepared.conversationId }, {
                    $push: {
                        messages: {
                            $each: [assistantMessage],
                            $slice: -ai_constants_1.AI_LIMITS.maxStoredMessages,
                        },
                    },
                    $set: { lastMessageAt: completedAt },
                });
                yield ai_models_1.AiRun.updateOne({ _id: prepared.runId }, {
                    $set: {
                        status: "completed",
                        completedAt,
                        latencyMs,
                        promptTokens: usage.promptTokens,
                        completionTokens: usage.completionTokens,
                        totalTokens: usage.totalTokens,
                        toolCalls,
                        artifact: artifact || null,
                    },
                });
            }
            catch (persistError) {
                console.error("[AI] Failed to persist completed run:", persistError);
            }
            void (0, ai_service_1.logAudit)({
                actor: prepared.user._id,
                actorRole: "donar",
                action: "ai.run.completed",
                entityType: "AiRun",
                entityId: prepared.runId,
                metadata: {
                    mode: prepared.mode,
                    model: config_1.default.gemini.model,
                    latencyMs,
                    totalTokens: usage.totalTokens,
                    toolCallCount: toolCalls.length,
                    recommendationCount: (artifact === null || artifact === void 0 ? void 0 : artifact.items.length) || 0,
                },
            });
            send("feedback_ready", { runId: prepared.runId });
            send("done", {
                runId: prepared.runId,
                conversationId: prepared.conversationId,
                messageId,
                feedbackReady: true,
            });
        }
        catch (error) {
            const reason = signal === null || signal === void 0 ? void 0 : signal.reason;
            const timedOut = Boolean(isTimedOut === null || isTimedOut === void 0 ? void 0 : isTimedOut()) ||
                (reason instanceof Error && reason.message === "timeout") ||
                (error instanceof ai_provider_1.AiProviderError && error.code === "AI_TIMEOUT");
            const abortedByClient = signal.aborted && !timedOut;
            let code = "AI_ERROR";
            let retryable = true;
            let message = "Something went wrong while generating a response. Please try again.";
            if (timedOut) {
                code = "AI_TIMEOUT";
                retryable = true;
                message = "This answer is taking too long, so it was stopped. Please try again.";
            }
            else if (abortedByClient) {
                code = "AI_ABORTED";
                retryable = false;
                message = "Request cancelled.";
            }
            else if (error instanceof ai_provider_1.AiProviderError || error instanceof AiAgentError) {
                code = error.code;
                retryable = error.retryable;
                message = error.message;
            }
            else {
                console.error("[AI] Run failed unexpectedly:", error);
            }
            const failedAt = new Date();
            const latencyMs = failedAt.getTime() - prepared.startedAtMs;
            const finalStatus = abortedByClient ? "aborted" : "failed";
            try {
                yield ai_models_1.AiRun.updateOne({ _id: prepared.runId }, {
                    $set: {
                        status: finalStatus,
                        completedAt: failedAt,
                        latencyMs,
                        promptTokens: usage.promptTokens,
                        completionTokens: usage.completionTokens,
                        totalTokens: usage.totalTokens,
                        toolCalls,
                        errorCode: code,
                        errorMessage: message.slice(0, 300),
                    },
                });
            }
            catch (persistError) {
                console.error("[AI] Failed to persist failed run:", persistError);
            }
            void (0, ai_service_1.logAudit)({
                actor: prepared.user._id,
                actorRole: "donar",
                action: "ai.run.failed",
                entityType: "AiRun",
                entityId: prepared.runId,
                metadata: {
                    mode: prepared.mode,
                    code,
                    retryable,
                    status: finalStatus,
                    latencyMs,
                },
            });
            if (!abortedByClient) {
                send("error", {
                    runId: prepared.runId,
                    message,
                    retryable,
                    code,
                });
            }
        }
    });
}
exports.streamPreparedDonorRun = streamPreparedDonorRun;
