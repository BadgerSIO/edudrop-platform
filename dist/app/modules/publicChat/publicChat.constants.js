"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PUBLIC_CHAT_STAGE_LABELS = exports.PUBLIC_CHAT_TOOL_STAGES = exports.PUBLIC_CHAT_TOOL_NAMES = exports.PUBLIC_CHAT_LIMITS = exports.DEFAULT_CLAUDE_MODEL = exports.PUBLIC_CHAT_KINDS = exports.PUBLIC_CHAT_FEEDBACK_RATINGS = exports.PUBLIC_CHAT_RUN_STATUSES = exports.PUBLIC_CHAT_PROVIDERS = void 0;
exports.PUBLIC_CHAT_PROVIDERS = ["mock", "claude"];
exports.PUBLIC_CHAT_RUN_STATUSES = [
    "completed",
    "canceled",
    "error",
    "blocked",
];
exports.PUBLIC_CHAT_FEEDBACK_RATINGS = ["up", "down"];
exports.PUBLIC_CHAT_KINDS = ["product", "school", "need"];
exports.DEFAULT_CLAUDE_MODEL = "claude-haiku-5-5";
exports.PUBLIC_CHAT_LIMITS = {
    maxMessageLength: 1200,
    maxHistoryMessages: 8,
    maxHistoryMessageChars: 2000,
    maxToolRounds: 2,
    maxToolCallsPerRound: 4,
    maxRecommendations: 4,
    maxOutputTokens: 700,
    overallRunTimeoutMs: 45000,
    providerTimeoutMs: 40000,
    heartbeatMs: 12000,
    runningLabelMaxChars: 120,
    reasonMaxChars: 180,
    storedQuestionMaxChars: 300,
    retentionDays: 180,
    /** Conservative per-request input budget for spend reservation. */
    maxReservedInputTokens: 12000,
    rateLimits: {
        chatPerMinute: 8,
        // Tight demo caps: keep anonymous Claude spend minimal and blunt abuse.
        chatPerDay: 10,
        globalRunsPerDay: 50,
        feedbackPerMinute: 20,
        feedbackPerDay: 200,
    },
    defaultDailyBudgetUsd: 0.5,
    /** Pricing must stay aligned with Anthropic's published rates. */
    pricing: {
        "claude-haiku-5-5": {
            inputUsdPerMillionTokens: 0.1,
            outputUsdPerMillionTokens: 0.5,
        },
    },
};
exports.PUBLIC_CHAT_TOOL_NAMES = {
    searchProducts: "search_products",
    searchSchools: "search_schools",
    searchUnmetNeeds: "search_unmet_needs",
    getSchoolDetails: "get_school_details",
    searchKnowledge: "search_knowledge",
    recommendItems: "recommend_items",
};
/**
 * User-facing-only activity labels. The model's reasoning, if any, is never
 * forwarded to the browser.
 */
exports.PUBLIC_CHAT_TOOL_STAGES = {
    search_products: {
        stage: "searching_catalog",
        running: "Searching the product catalog…",
        done: "Catalog checked",
    },
    search_schools: {
        stage: "checking_schools",
        running: "Checking partner schools…",
        done: "Partner schools checked",
    },
    search_unmet_needs: {
        stage: "reviewing_needs",
        running: "Reviewing campus needs…",
        done: "Campus needs reviewed",
    },
    get_school_details: {
        stage: "checking_schools",
        running: "Reading school details…",
        done: "School details reviewed",
    },
    search_knowledge: {
        stage: "reading_knowledge",
        running: "Reading EduDrop policies…",
        done: "EduDrop information reviewed",
    },
    recommend_items: {
        stage: "preparing_cards",
        running: "Preparing verified cards…",
        done: "Verified cards ready",
    },
};
exports.PUBLIC_CHAT_STAGE_LABELS = {
    thinking: "Understanding your question…",
    composing: "Composing the answer…",
    fallback: "I couldn't find a grounded answer for that. Please check the relevant page on EduDrop or contact the team at /contact.",
};
