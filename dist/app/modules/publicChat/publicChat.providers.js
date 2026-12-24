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
exports.createPublicChatProvider = exports.ClaudePublicChatProvider = exports.MockPublicChatProvider = void 0;
const crypto_1 = require("crypto");
const sdk_1 = __importDefault(require("@anthropic-ai/sdk"));
const config_1 = __importDefault(require("../../../config"));
const publicChat_constants_1 = require("./publicChat.constants");
const publicChat_errors_1 = require("./publicChat.errors");
function estimateTokens(text) {
    return Math.max(1, Math.ceil(String(text || "").length / 4));
}
function abortError() {
    const error = new Error("Aborted");
    error.name = "AbortError";
    return error;
}
function emitMockChunks(text, onText, signal) {
    if (!text)
        return;
    const chunks = text.match(/[\s\S]{1,36}/g) || [text];
    for (const chunk of chunks) {
        if (signal === null || signal === void 0 ? void 0 : signal.aborted)
            throw abortError();
        onText(chunk);
    }
}
function serializeMessagesForEstimate(system, messages) {
    return `${system}\n${messages
        .map((message) => JSON.stringify({
        role: message.role,
        content: message.content,
        toolCalls: message.toolCalls,
        toolResults: message.toolResults,
    }))
        .join("\n")}`;
}
function lastUserMessage(messages) {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (message.role === "user" && message.content.trim())
            return message;
    }
    return null;
}
function lastToolResults(messages) {
    const last = messages[messages.length - 1];
    if (last && Array.isArray(last.toolResults) && last.toolResults.length > 0) {
        return last.toolResults;
    }
    return null;
}
function safeParse(value) {
    try {
        return JSON.parse(value);
    }
    catch (_a) {
        return null;
    }
}
const GREETING_PATTERN = /^(hi|hello|hey|hi there|hello there|good (morning|afternoon|evening)|thanks|thank you|thank you so much|ok|okay|great)[\s!,.?]*$/i;
const KNOWLEDGE_PATTERN = /\b(how|why|what|when|where|who|ship|shipping|deliver|delivery|track|order|pay|payment|checkout|join|onboard|bulk|corporate|donat|sponsor|fund|funds|money|fee|fees|tax|receipt|invoice|contact|help|account|policy|policies|faq|refund|privacy|data|transparen|allocat|work|works)\b/i;
const PRODUCT_PATTERN = /\b(water dispenser|dispenser|spring water|water|sanitizer|paper towel|paper towels|tissue|soap|mask|masks|supplies|supply|catalog|product|products|price|prices|cost|costs)\b/i;
const SCHOOL_PATTERN = /\b(school|schools|campus|campuses|partner|partners)\b/i;
const NEED_PATTERN = /\b(need|needs|needed|unmet|urgent|priority|most needed|shortage)\b/i;
function extractKeyword(message, pattern) {
    const match = message.match(pattern);
    return match ? match[0].toLowerCase() : undefined;
}
/**
 * Deterministic offline provider used for local development and automated
 * tests. It follows the same tool-calling contract as the Claude provider:
 * search tools first, then recommend_items, then a final grounded answer.
 */
class MockPublicChatProvider {
    constructor() {
        this.name = "mock";
        this.model = "mock-1";
    }
    completeTurn(input) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q;
            if ((_a = input.signal) === null || _a === void 0 ? void 0 : _a.aborted)
                throw abortError();
            const inputEstimate = estimateTokens(serializeMessagesForEstimate(input.system, input.messages));
            const results = lastToolResults(input.messages);
            if (results) {
                const named = results.map((result) => ({
                    result,
                    parsed: safeParse(result.content),
                }));
                const recommendResult = named.find((entry) => entry.result.name === publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.recommendItems);
                if (recommendResult) {
                    const count = Number(((_b = recommendResult.parsed) === null || _b === void 0 ? void 0 : _b.recommendedCount) || 0);
                    const text = count > 0
                        ? `I found ${count} relevant ${count === 1 ? "option" : "options"} from EduDrop's live data and added ${count === 1 ? "it" : "them"} as ${count === 1 ? "a card" : "cards"} below. Each card links to the verified page so you can review details before sponsoring.`
                        : publicChat_constants_1.PUBLIC_CHAT_STAGE_LABELS.fallback;
                    emitMockChunks(text, input.onText, input.signal);
                    return {
                        text,
                        toolCalls: [],
                        usage: {
                            inputTokens: inputEstimate,
                            outputTokens: estimateTokens(text),
                        },
                        stopReason: "end_turn",
                    };
                }
                const knowledgeEntry = named.find((entry) => entry.result.name === publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchKnowledge);
                const recommendationItems = [];
                for (const entry of named) {
                    if (entry.result.name === publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchProducts) {
                        const products = Array.isArray((_c = entry.parsed) === null || _c === void 0 ? void 0 : _c.products)
                            ? entry.parsed.products
                            : [];
                        for (const product of products.slice(0, 3)) {
                            recommendationItems.push({
                                kind: "product",
                                slug: product.slug,
                                reason: `Active catalog item: ${product.title}${product.priceLabel ? ` (${product.priceLabel})` : ""}.`,
                            });
                        }
                    }
                    else if (entry.result.name === publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchSchools) {
                        const schools = Array.isArray((_d = entry.parsed) === null || _d === void 0 ? void 0 : _d.schools)
                            ? entry.parsed.schools
                            : [];
                        for (const school of schools.slice(0, 3)) {
                            recommendationItems.push({
                                kind: "school",
                                slug: school.slug,
                                reason: `Verified partner school${school.city ? ` in ${school.city}` : ""} with ${Number(school.unmetNeedsCount || 0)} open campus need${Number(school.unmetNeedsCount || 0) === 1 ? "" : "s"}.`,
                            });
                        }
                    }
                    else if (entry.result.name === publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchUnmetNeeds) {
                        const needs = Array.isArray((_e = entry.parsed) === null || _e === void 0 ? void 0 : _e.needs)
                            ? entry.parsed.needs
                            : [];
                        for (const record of needs.slice(0, 3)) {
                            const schoolSlug = (_f = record === null || record === void 0 ? void 0 : record.school) === null || _f === void 0 ? void 0 : _f.slug;
                            if (!schoolSlug)
                                continue;
                            const productSlug = ((_g = record === null || record === void 0 ? void 0 : record.need) === null || _g === void 0 ? void 0 : _g.productSlug) || ((_h = record === null || record === void 0 ? void 0 : record.product) === null || _h === void 0 ? void 0 : _h.slug) || undefined;
                            if (!productSlug && !((_j = record === null || record === void 0 ? void 0 : record.need) === null || _j === void 0 ? void 0 : _j.itemTitle))
                                continue;
                            recommendationItems.push({
                                kind: "need",
                                slug: schoolSlug,
                                productSlug,
                                itemTitle: (_k = record === null || record === void 0 ? void 0 : record.need) === null || _k === void 0 ? void 0 : _k.itemTitle,
                                reason: `Open campus need at ${((_l = record === null || record === void 0 ? void 0 : record.school) === null || _l === void 0 ? void 0 : _l.name) || "a partner school"}: ${Number(((_m = record === null || record === void 0 ? void 0 : record.need) === null || _m === void 0 ? void 0 : _m.remainingQuantity) || 0)} remaining${((_o = record === null || record === void 0 ? void 0 : record.need) === null || _o === void 0 ? void 0 : _o.priority) ? ` (${record.need.priority} priority)` : ""}.`,
                            });
                        }
                    }
                    else if (entry.result.name === publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.getSchoolDetails) {
                        const school = (_p = entry.parsed) === null || _p === void 0 ? void 0 : _p.school;
                        if (school === null || school === void 0 ? void 0 : school.slug) {
                            recommendationItems.push({
                                kind: "school",
                                slug: school.slug,
                                reason: `Verified partner school${school.city ? ` in ${school.city}` : ""}.`,
                            });
                        }
                    }
                }
                if (recommendationItems.length > 0) {
                    const toolCalls = [
                        {
                            id: `mock_${(0, crypto_1.randomUUID)().slice(0, 8)}`,
                            name: publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.recommendItems,
                            input: {
                                items: recommendationItems.slice(0, publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxRecommendations),
                            },
                        },
                    ];
                    return {
                        text: "",
                        toolCalls,
                        usage: { inputTokens: inputEstimate, outputTokens: 0 },
                        stopReason: "tool_use",
                    };
                }
                if (knowledgeEntry) {
                    const entries = Array.isArray((_q = knowledgeEntry.parsed) === null || _q === void 0 ? void 0 : _q.entries)
                        ? knowledgeEntry.parsed.entries
                        : [];
                    const text = entries.length > 0
                        ? entries
                            .slice(0, 2)
                            .map((entry) => String(entry.text || "").trim())
                            .filter(Boolean)
                            .join("\n\n")
                        : publicChat_constants_1.PUBLIC_CHAT_STAGE_LABELS.fallback;
                    emitMockChunks(text, input.onText, input.signal);
                    return {
                        text,
                        toolCalls: [],
                        usage: {
                            inputTokens: inputEstimate,
                            outputTokens: estimateTokens(text),
                        },
                        stopReason: "end_turn",
                    };
                }
                const sawToolError = named.some((entry) => entry.result.is_error);
                const fallback = publicChat_constants_1.PUBLIC_CHAT_STAGE_LABELS.fallback;
                const text = sawToolError
                    ? "I couldn't check EduDrop's live data for that just now. Please try again, or visit /contact for help."
                    : fallback;
                emitMockChunks(text, input.onText, input.signal);
                return {
                    text,
                    toolCalls: [],
                    usage: { inputTokens: inputEstimate, outputTokens: estimateTokens(text) },
                    stopReason: "end_turn",
                };
            }
            const userMessage = lastUserMessage(input.messages);
            const message = String((userMessage === null || userMessage === void 0 ? void 0 : userMessage.content) || "").trim();
            if (GREETING_PATTERN.test(message)) {
                const text = "Hi! I'm the EduDrop Assistant. I can help you explore verified partner schools, open campus needs, and catalog supplies, or explain how EduDrop sponsorship works. What would you like to know?";
                emitMockChunks(text, input.onText, input.signal);
                return {
                    text,
                    toolCalls: [],
                    usage: { inputTokens: inputEstimate, outputTokens: estimateTokens(text) },
                    stopReason: "end_turn",
                };
            }
            const toolCalls = [];
            const addCall = (name, args) => {
                toolCalls.push({
                    id: `mock_${(0, crypto_1.randomUUID)().slice(0, 8)}`,
                    name,
                    input: args,
                });
            };
            const wantsSchool = SCHOOL_PATTERN.test(message);
            const wantsNeed = NEED_PATTERN.test(message);
            const wantsProduct = PRODUCT_PATTERN.test(message);
            const wantsKnowledge = KNOWLEDGE_PATTERN.test(message);
            if (wantsSchool) {
                addCall(publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchSchools, {
                    limit: publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxRecommendations,
                });
            }
            if (wantsNeed) {
                addCall(publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchUnmetNeeds, {
                    limit: publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxRecommendations,
                });
            }
            if (wantsProduct) {
                const keyword = extractKeyword(message, PRODUCT_PATTERN);
                addCall(publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchProducts, Object.assign(Object.assign({}, (keyword ? { query: keyword } : {})), { limit: publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxRecommendations }));
            }
            if (wantsKnowledge || toolCalls.length === 0) {
                addCall(publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchKnowledge, {
                    query: message.slice(0, 200),
                });
            }
            return {
                text: "",
                toolCalls: toolCalls.slice(0, publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxToolCallsPerRound),
                usage: { inputTokens: inputEstimate, outputTokens: 0 },
                stopReason: toolCalls.length > 0 ? "tool_use" : "end_turn",
            };
        });
    }
}
exports.MockPublicChatProvider = MockPublicChatProvider;
function mapMessagesToAnthropic(messages) {
    const output = [];
    for (const message of messages) {
        if (message.role === "assistant") {
            const blocks = [];
            if (message.content && message.content.trim()) {
                blocks.push({ type: "text", text: message.content });
            }
            for (const call of message.toolCalls || []) {
                blocks.push({
                    type: "tool_use",
                    id: call.id,
                    name: call.name,
                    input: call.input && typeof call.input === "object" ? call.input : {},
                });
            }
            output.push({
                role: "assistant",
                content: blocks.length > 0 ? blocks : message.content || " ",
            });
            continue;
        }
        if (Array.isArray(message.toolResults) && message.toolResults.length > 0) {
            output.push({
                role: "user",
                content: message.toolResults.map((result) => ({
                    type: "tool_result",
                    tool_use_id: result.tool_use_id,
                    content: result.content,
                    is_error: Boolean(result.is_error),
                })),
            });
            continue;
        }
        output.push({ role: "user", content: message.content });
    }
    return output;
}
/**
 * Claude adapter using the official Anthropic SDK Messages streaming API.
 * API keys are read server-side only and never logged or sent to the browser.
 */
class ClaudePublicChatProvider {
    constructor() {
        this.name = "claude";
        this.client = null;
        this.model = config_1.default.publicChat.claudeModel;
    }
    getClient() {
        if (!config_1.default.publicChat.anthropicApiKey) {
            throw new publicChat_errors_1.PublicChatError("NOT_CONFIGURED", "The assistant is not configured correctly on this server.", { retryable: false, httpStatus: 503 });
        }
        if (!this.client) {
            this.client = new sdk_1.default({
                apiKey: config_1.default.publicChat.anthropicApiKey,
                maxRetries: 0,
                timeout: publicChat_constants_1.PUBLIC_CHAT_LIMITS.providerTimeoutMs,
            });
        }
        return this.client;
    }
    completeTurn(input) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a, _b, _c, _d, _e;
            const client = this.getClient();
            const controller = new AbortController();
            let providerTimedOut = false;
            const timeout = setTimeout(() => {
                providerTimedOut = true;
                controller.abort();
            }, publicChat_constants_1.PUBLIC_CHAT_LIMITS.providerTimeoutMs);
            const onExternalAbort = () => controller.abort();
            if (input.signal) {
                if (input.signal.aborted)
                    controller.abort();
                else
                    input.signal.addEventListener("abort", onExternalAbort, { once: true });
            }
            try {
                const stream = client.messages.stream({
                    model: this.model,
                    max_tokens: Math.min(input.maxOutputTokens, publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxOutputTokens),
                    // Keep the fixed 700-token budget for the answer and tool arguments.
                    // Newer Claude models may otherwise spend it on hidden thinking and
                    // truncate a tool call before its arguments are complete.
                    thinking: { type: "disabled" },
                    system: input.system,
                    messages: mapMessagesToAnthropic(input.messages),
                    tools: input.tools.map((tool) => ({
                        name: tool.name,
                        description: tool.description,
                        input_schema: tool.input_schema,
                    })),
                }, { signal: controller.signal });
                let streamedText = "";
                stream.on("text", (delta) => {
                    if (!delta)
                        return;
                    streamedText += delta;
                    input.onText(delta);
                });
                const finalMessage = yield stream.finalMessage();
                const rawContent = Array.isArray(finalMessage === null || finalMessage === void 0 ? void 0 : finalMessage.content)
                    ? finalMessage.content
                    : [];
                const finalText = rawContent
                    .filter((block) => (block === null || block === void 0 ? void 0 : block.type) === "text" && typeof block.text === "string")
                    .map((block) => block.text)
                    .join("");
                const text = finalText || streamedText;
                if (!streamedText && text) {
                    input.onText(text);
                }
                const toolCalls = rawContent
                    .filter((block) => (block === null || block === void 0 ? void 0 : block.type) === "tool_use")
                    .map((block) => ({
                    id: String(block.id || (0, crypto_1.randomUUID)()),
                    name: String(block.name || ""),
                    input: block.input && typeof block.input === "object"
                        ? block.input
                        : {},
                }))
                    .filter((call) => Boolean(call.name));
                const usage = {
                    inputTokens: Math.max(0, Number(((_a = finalMessage === null || finalMessage === void 0 ? void 0 : finalMessage.usage) === null || _a === void 0 ? void 0 : _a.input_tokens) || 0) +
                        Number(((_b = finalMessage === null || finalMessage === void 0 ? void 0 : finalMessage.usage) === null || _b === void 0 ? void 0 : _b.cache_creation_input_tokens) || 0) +
                        Number(((_c = finalMessage === null || finalMessage === void 0 ? void 0 : finalMessage.usage) === null || _c === void 0 ? void 0 : _c.cache_read_input_tokens) || 0)),
                    outputTokens: Math.max(0, Number(((_d = finalMessage === null || finalMessage === void 0 ? void 0 : finalMessage.usage) === null || _d === void 0 ? void 0 : _d.output_tokens) || 0)),
                };
                return {
                    text,
                    toolCalls,
                    usage,
                    stopReason: (finalMessage === null || finalMessage === void 0 ? void 0 : finalMessage.stop_reason) || undefined,
                };
            }
            catch (error) {
                if (providerTimedOut) {
                    throw new publicChat_errors_1.PublicChatError("PROVIDER_TIMEOUT", "The assistant took too long to respond. Please try again.", { retryable: true, httpStatus: 504 });
                }
                if ((_e = input.signal) === null || _e === void 0 ? void 0 : _e.aborted)
                    throw error;
                throw (0, publicChat_errors_1.mapProviderError)(error);
            }
            finally {
                clearTimeout(timeout);
                if (input.signal) {
                    input.signal.removeEventListener("abort", onExternalAbort);
                }
            }
        });
    }
}
exports.ClaudePublicChatProvider = ClaudePublicChatProvider;
function createPublicChatProvider() {
    if (config_1.default.publicChat.provider === "claude") {
        return new ClaudePublicChatProvider();
    }
    return new MockPublicChatProvider();
}
exports.createPublicChatProvider = createPublicChatProvider;
