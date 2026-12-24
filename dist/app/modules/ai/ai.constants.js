"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TOOL_NAMES = exports.TOOL_LABELS = exports.STATE_NAME_TO_CODE = exports.DEFAULT_GEMINI_MODEL = exports.AI_HARDENING = exports.AI_LIMITS = exports.AI_ROLES = exports.AI_FEEDBACK_RATINGS = exports.AI_RUN_STATUSES = exports.AI_RUN_MODES = exports.DONOR_RUN_MODES = void 0;
exports.DONOR_RUN_MODES = [
    "donor_search",
    "donor_impact",
    "general",
];
exports.AI_RUN_MODES = [
    ...exports.DONOR_RUN_MODES,
    "admin_ops",
];
exports.AI_RUN_STATUSES = [
    "running",
    "completed",
    "failed",
    "aborted",
];
exports.AI_FEEDBACK_RATINGS = ["up", "down"];
exports.AI_ROLES = ["donar", "bursar", "admin"];
exports.AI_LIMITS = {
    maxMessageLength: 2000,
    maxHistoryMessages: 14,
    maxStoredMessages: 40,
    maxRecommendations: 6,
    maxToolRounds: 5,
    providerTimeoutMs: 45000,
    overallRunTimeoutMs: 105000,
    heartbeatMs: 12000,
};
exports.AI_HARDENING = {
    auditRetentionDays: 180,
    staleRunThresholdMs: 165000,
    runSlotTtlMs: 120000,
    maxTrackedKeys: 5000,
    rateLimitSweepIntervalMs: 60000,
    maxRateLimitWindowMs: 5 * 60 * 1000,
    rateLimits: {
        donorRun: { limit: 12, windowMs: 60 * 1000 },
        donorRead: { limit: 60, windowMs: 60 * 1000 },
        feedback: { limit: 20, windowMs: 60 * 1000 },
        adminRun: { limit: 10, windowMs: 60 * 1000 },
        adminRead: { limit: 60, windowMs: 60 * 1000 },
        intakeExtract: { limit: 10, windowMs: 5 * 60 * 1000 },
        intakeRead: { limit: 60, windowMs: 60 * 1000 },
        intakeWrite: { limit: 30, windowMs: 60 * 1000 },
    },
};
exports.DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
exports.STATE_NAME_TO_CODE = {
    alabama: "AL",
    alaska: "AK",
    arizona: "AZ",
    arkansas: "AR",
    california: "CA",
    colorado: "CO",
    connecticut: "CT",
    delaware: "DE",
    "district of columbia": "DC",
    florida: "FL",
    georgia: "GA",
    hawaii: "HI",
    idaho: "ID",
    illinois: "IL",
    indiana: "IN",
    iowa: "IA",
    kansas: "KS",
    kentucky: "KY",
    louisiana: "LA",
    maine: "ME",
    maryland: "MD",
    massachusetts: "MA",
    michigan: "MI",
    minnesota: "MN",
    mississippi: "MS",
    missouri: "MO",
    montana: "MT",
    nebraska: "NE",
    nevada: "NV",
    "new hampshire": "NH",
    "new jersey": "NJ",
    "new mexico": "NM",
    "new york": "NY",
    "north carolina": "NC",
    "north dakota": "ND",
    ohio: "OH",
    oklahoma: "OK",
    oregon: "OR",
    pennsylvania: "PA",
    "rhode island": "RI",
    "south carolina": "SC",
    "south dakota": "SD",
    tennessee: "TN",
    texas: "TX",
    utah: "UT",
    vermont: "VT",
    virginia: "VA",
    washington: "WA",
    "west virginia": "WV",
    wisconsin: "WI",
    wyoming: "WY",
};
exports.TOOL_LABELS = {
    search_schools: "Searching partner schools",
    search_unmet_needs: "Checking unmet campus needs",
    search_products: "Searching the product catalog",
    get_school_details: "Reading school details",
    get_my_impact: "Reviewing your giving impact",
    emit_recommendations: "Preparing recommendation cards",
};
exports.TOOL_NAMES = {
    searchSchools: "search_schools",
    searchUnmetNeeds: "search_unmet_needs",
    searchProducts: "search_products",
    getSchoolDetails: "get_school_details",
    getMyImpact: "get_my_impact",
    emitRecommendations: "emit_recommendations",
};
