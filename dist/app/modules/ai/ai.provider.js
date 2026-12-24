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
exports.generateGeminiStructured = exports.streamGeminiContent = exports.isAiConfigured = exports.AiProviderError = void 0;
const crypto_1 = require("crypto");
const config_1 = __importDefault(require("../../../config"));
const ai_constants_1 = require("./ai.constants");
class AiProviderError extends Error {
    constructor(code, message, retryable, statusCode = 502) {
        super(message);
        this.name = "AiProviderError";
        this.code = code;
        this.retryable = retryable;
        this.statusCode = statusCode;
    }
}
exports.AiProviderError = AiProviderError;
function isAiConfigured() {
    return Boolean(config_1.default.gemini.apiKey && config_1.default.gemini.model);
}
exports.isAiConfigured = isAiConfigured;
function mapProviderError(status, providerMessage) {
    const message = String(providerMessage || "");
    if (status === 429) {
        return new AiProviderError("AI_RATE_LIMITED", "The AI service is handling a lot of requests right now. Please wait a moment and try again.", true, 429);
    }
    if (status === 401 || status === 403) {
        return new AiProviderError("AI_AUTH_FAILED", "The AI service rejected the server credentials. Please check the Gemini API configuration.", false, 503);
    }
    if (status === 400) {
        const lower = message.toLowerCase();
        if (lower.includes("api key") || lower.includes("api_key")) {
            return new AiProviderError("AI_AUTH_FAILED", "The AI service rejected the server credentials. Please check the Gemini API configuration.", false, 503);
        }
        return new AiProviderError("AI_BAD_REQUEST", "The AI service could not process that request. Please try rephrasing your question.", false, 400);
    }
    if (status >= 500) {
        return new AiProviderError("AI_UNAVAILABLE", "The AI service is temporarily unavailable. Please try again shortly.", true, 502);
    }
    return new AiProviderError("AI_PROVIDER_ERROR", "The AI service could not complete the request. Please try again.", true, 502);
}
function sanitizePart(raw) {
    if (!raw || typeof raw !== "object")
        return null;
    const source = raw;
    const part = {};
    if (typeof source.text === "string")
        part.text = source.text;
    if (typeof source.thought === "boolean")
        part.thought = source.thought;
    if (typeof source.thoughtSignature === "string") {
        part.thoughtSignature = source.thoughtSignature;
    }
    if (source.functionCall && typeof source.functionCall === "object") {
        const fc = source.functionCall;
        part.functionCall = Object.assign(Object.assign(Object.assign({}, (typeof fc.id === "string" ? { id: fc.id } : {})), (typeof fc.name === "string" ? { name: fc.name } : {})), (fc.args && typeof fc.args === "object"
            ? { args: fc.args }
            : {}));
    }
    return Object.keys(part).length > 0 ? part : null;
}
function extractSseData(block) {
    const dataLines = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart());
    if (dataLines.length === 0)
        return null;
    const payload = dataLines.join("\n").trim();
    if (!payload || payload === "[DONE]")
        return null;
    return payload;
}
function streamGeminiContent(input) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b;
        if (!isAiConfigured()) {
            throw new AiProviderError("AI_NOT_CONFIGURED", "AI Copilot is not configured on this server.", false, 503);
        }
        const model = config_1.default.gemini.model;
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config_1.default.gemini.apiKey)}`;
        const requestBody = {
            systemInstruction: { parts: [{ text: input.systemPrompt }] },
            contents: input.contents,
            tools: [{ functionDeclarations: input.tools }],
            generationConfig: {
                temperature: 0.25,
                topP: 0.9,
                maxOutputTokens: 2048,
            },
        };
        const controller = new AbortController();
        let timedOut = false;
        const timeout = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, ai_constants_1.AI_LIMITS.providerTimeoutMs);
        const onExternalAbort = () => controller.abort();
        if (input.signal) {
            if (input.signal.aborted) {
                controller.abort();
            }
            else {
                input.signal.addEventListener("abort", onExternalAbort, { once: true });
            }
        }
        try {
            const response = yield fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(requestBody),
                signal: controller.signal,
            });
            if (!response.ok) {
                let providerMessage = "";
                try {
                    const rawText = yield response.text();
                    try {
                        const parsed = JSON.parse(rawText);
                        providerMessage = ((_a = parsed === null || parsed === void 0 ? void 0 : parsed.error) === null || _a === void 0 ? void 0 : _a.message) || rawText;
                    }
                    catch (_c) {
                        providerMessage = rawText;
                    }
                }
                catch (_d) {
                    providerMessage = "";
                }
                console.error(`[AI] Gemini request failed (${response.status}): ${providerMessage.slice(0, 240)}`);
                throw mapProviderError(response.status, providerMessage);
            }
            if (!response.body) {
                throw new AiProviderError("AI_NO_STREAM", "The AI service did not return a streaming response. Please try again.", true, 502);
            }
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            let text = "";
            let finishReason;
            let blockedReason;
            const functionCalls = [];
            const modelParts = [];
            const usage = {
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
            };
            const processPayload = (payloadText) => {
                var _a, _b;
                let payload;
                try {
                    payload = JSON.parse(payloadText);
                }
                catch (_c) {
                    return;
                }
                if (payload === null || payload === void 0 ? void 0 : payload.error) {
                    const status = Number(payload.error.code) || 502;
                    console.error(`[AI] Gemini stream error (${status}): ${String(payload.error.message || "").slice(0, 240)}`);
                    throw mapProviderError(status, payload.error.message);
                }
                if ((_a = payload === null || payload === void 0 ? void 0 : payload.promptFeedback) === null || _a === void 0 ? void 0 : _a.blockReason) {
                    blockedReason = String(payload.promptFeedback.blockReason);
                }
                const usageMeta = payload === null || payload === void 0 ? void 0 : payload.usageMetadata;
                if (usageMeta) {
                    if (typeof usageMeta.promptTokenCount === "number") {
                        usage.promptTokens = usageMeta.promptTokenCount;
                    }
                    if (typeof usageMeta.candidatesTokenCount === "number") {
                        usage.completionTokens = usageMeta.candidatesTokenCount;
                    }
                    if (typeof usageMeta.totalTokenCount === "number") {
                        usage.totalTokens = usageMeta.totalTokenCount;
                    }
                }
                const candidates = Array.isArray(payload === null || payload === void 0 ? void 0 : payload.candidates)
                    ? payload.candidates
                    : [];
                const candidate = candidates[0];
                if (!candidate)
                    return;
                if (typeof candidate.finishReason === "string") {
                    finishReason = candidate.finishReason;
                }
                const parts = Array.isArray((_b = candidate === null || candidate === void 0 ? void 0 : candidate.content) === null || _b === void 0 ? void 0 : _b.parts)
                    ? candidate.content.parts
                    : [];
                for (const rawPart of parts) {
                    const part = sanitizePart(rawPart);
                    if (!part)
                        continue;
                    modelParts.push(part);
                    if (typeof part.text === "string" && part.text.length > 0) {
                        if (!part.thought) {
                            text += part.text;
                            input.onToken(part.text);
                        }
                    }
                    if (part.functionCall && typeof part.functionCall.name === "string") {
                        functionCalls.push({
                            id: typeof part.functionCall.id === "string" && part.functionCall.id
                                ? part.functionCall.id
                                : (0, crypto_1.randomUUID)(),
                            name: part.functionCall.name,
                            args: part.functionCall.args &&
                                typeof part.functionCall.args === "object"
                                ? part.functionCall.args
                                : {},
                        });
                    }
                }
            };
            const processBlock = (block) => {
                const payloadText = extractSseData(block);
                if (!payloadText)
                    return;
                processPayload(payloadText);
            };
            while (true) {
                const { value, done } = yield reader.read();
                if (done)
                    break;
                buffer += decoder.decode(value, { stream: true });
                while (true) {
                    const match = /\r?\n\r?\n/.exec(buffer);
                    if (!match || match.index === undefined)
                        break;
                    const block = buffer.slice(0, match.index);
                    buffer = buffer.slice(match.index + match[0].length);
                    processBlock(block);
                }
            }
            buffer += decoder.decode();
            if (buffer.trim()) {
                processBlock(buffer);
            }
            if (!finishReason && !text && functionCalls.length === 0) {
                blockedReason = blockedReason || "EMPTY_RESPONSE";
            }
            if ((blockedReason || finishReason === "SAFETY") &&
                !text.trim() &&
                functionCalls.length === 0) {
                throw new AiProviderError("AI_BLOCKED", "The AI response was blocked by safety filters. Please rephrase your question.", false, 422);
            }
            if (!usage.totalTokens) {
                usage.totalTokens = usage.promptTokens + usage.completionTokens;
            }
            return {
                text,
                functionCalls,
                modelParts,
                usage,
                finishReason,
            };
        }
        catch (error) {
            if (error instanceof AiProviderError)
                throw error;
            if (timedOut) {
                throw new AiProviderError("AI_TIMEOUT", "The AI service took too long to respond. Please try again.", true, 504);
            }
            if ((_b = input.signal) === null || _b === void 0 ? void 0 : _b.aborted) {
                throw new AiProviderError("AI_ABORTED", "The request was cancelled.", true, 499);
            }
            console.error("[AI] Gemini transport error:", error);
            throw new AiProviderError("AI_NETWORK", "Could not reach the AI service. Please check the connection and try again.", true, 502);
        }
        finally {
            clearTimeout(timeout);
            if (input.signal) {
                input.signal.removeEventListener("abort", onExternalAbort);
            }
        }
    });
}
exports.streamGeminiContent = streamGeminiContent;
function usageFromMetadata(meta) {
    const usage = {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
    };
    if (meta) {
        if (typeof meta.promptTokenCount === "number") {
            usage.promptTokens = meta.promptTokenCount;
        }
        if (typeof meta.candidatesTokenCount === "number") {
            usage.completionTokens = meta.candidatesTokenCount;
        }
        if (typeof meta.totalTokenCount === "number") {
            usage.totalTokens = meta.totalTokenCount;
        }
    }
    if (!usage.totalTokens) {
        usage.totalTokens = usage.promptTokens + usage.completionTokens;
    }
    return usage;
}
function parseStructuredJson(rawText) {
    const trimmed = rawText.trim();
    const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
    const candidate = fence ? fence[1].trim() : trimmed;
    try {
        return JSON.parse(candidate);
    }
    catch (_a) {
        const start = candidate.indexOf("{");
        const end = candidate.lastIndexOf("}");
        if (start >= 0 && end > start) {
            try {
                return JSON.parse(candidate.slice(start, end + 1));
            }
            catch (_b) {
                // Fall through to the normalized provider error below.
            }
        }
        throw new AiProviderError("AI_BAD_RESPONSE", "The AI service returned an unreadable extraction. Please try again.", true, 502);
    }
}
function generateGeminiStructured(input) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b, _c, _d;
        if (!isAiConfigured()) {
            throw new AiProviderError("AI_NOT_CONFIGURED", "AI Copilot is not configured on this server.", false, 503);
        }
        const model = config_1.default.gemini.model;
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config_1.default.gemini.apiKey)}`;
        const parts = [];
        if (input.inlineDocument) {
            parts.push({
                inlineData: {
                    mimeType: input.inlineDocument.mimeType,
                    data: input.inlineDocument.data,
                },
            });
        }
        parts.push({ text: input.prompt });
        const requestBody = {
            systemInstruction: { parts: [{ text: input.systemPrompt }] },
            contents: [{ role: "user", parts }],
            generationConfig: {
                temperature: 0.1,
                topP: 0.9,
                maxOutputTokens: input.maxOutputTokens || 4096,
                responseMimeType: "application/json",
                responseSchema: input.responseSchema,
            },
        };
        const controller = new AbortController();
        let timedOut = false;
        const timeout = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, ai_constants_1.AI_LIMITS.providerTimeoutMs);
        const onExternalAbort = () => controller.abort();
        if (input.signal) {
            if (input.signal.aborted) {
                controller.abort();
            }
            else {
                input.signal.addEventListener("abort", onExternalAbort, { once: true });
            }
        }
        try {
            const response = yield fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(requestBody),
                signal: controller.signal,
            });
            if (!response.ok) {
                let providerMessage = "";
                try {
                    const rawText = yield response.text();
                    try {
                        const parsed = JSON.parse(rawText);
                        providerMessage = ((_a = parsed === null || parsed === void 0 ? void 0 : parsed.error) === null || _a === void 0 ? void 0 : _a.message) || rawText;
                    }
                    catch (_e) {
                        providerMessage = rawText;
                    }
                }
                catch (_f) {
                    providerMessage = "";
                }
                console.error(`[AI] Gemini structured request failed (${response.status}): ${providerMessage.slice(0, 240)}`);
                throw mapProviderError(response.status, providerMessage);
            }
            let payload;
            try {
                payload = yield response.json();
            }
            catch (_g) {
                throw new AiProviderError("AI_BAD_RESPONSE", "The AI service returned an unreadable extraction. Please try again.", true, 502);
            }
            const blockReason = (_b = payload === null || payload === void 0 ? void 0 : payload.promptFeedback) === null || _b === void 0 ? void 0 : _b.blockReason;
            const candidate = Array.isArray(payload === null || payload === void 0 ? void 0 : payload.candidates)
                ? payload.candidates[0]
                : null;
            const finishReason = typeof (candidate === null || candidate === void 0 ? void 0 : candidate.finishReason) === "string"
                ? candidate.finishReason
                : undefined;
            const responseParts = Array.isArray((_c = candidate === null || candidate === void 0 ? void 0 : candidate.content) === null || _c === void 0 ? void 0 : _c.parts)
                ? candidate.content.parts
                : [];
            const rawText = responseParts
                .filter((part) => part && typeof part.text === "string" && !part.thought)
                .map((part) => part.text)
                .join("");
            const usage = usageFromMetadata(payload === null || payload === void 0 ? void 0 : payload.usageMetadata);
            if ((!rawText.trim() && (blockReason || finishReason === "SAFETY")) ||
                finishReason === "SAFETY") {
                throw new AiProviderError("AI_BLOCKED", "The AI response was blocked by safety filters. Please try a different document.", false, 422);
            }
            if (!rawText.trim()) {
                throw new AiProviderError("AI_EMPTY_RESPONSE", "The AI service returned an empty extraction. Please try again.", true, 502);
            }
            const data = parseStructuredJson(rawText);
            return { data, rawText, usage, finishReason };
        }
        catch (error) {
            if (error instanceof AiProviderError)
                throw error;
            if (timedOut) {
                throw new AiProviderError("AI_TIMEOUT", "The AI service took too long to read that document. Please try again.", true, 504);
            }
            if ((_d = input.signal) === null || _d === void 0 ? void 0 : _d.aborted) {
                throw new AiProviderError("AI_ABORTED", "The request was cancelled.", true, 499);
            }
            console.error("[AI] Gemini structured transport error:", error);
            throw new AiProviderError("AI_NETWORK", "Could not reach the AI service. Please check the connection and try again.", true, 502);
        }
        finally {
            clearTimeout(timeout);
            if (input.signal) {
                input.signal.removeEventListener("abort", onExternalAbort);
            }
        }
    });
}
exports.generateGeminiStructured = generateGeminiStructured;
