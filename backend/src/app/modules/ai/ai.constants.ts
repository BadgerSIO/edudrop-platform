export const DONOR_RUN_MODES = [
  "donor_search",
  "donor_impact",
  "general",
] as const;

export type DonorRunMode = (typeof DONOR_RUN_MODES)[number];

export const AI_RUN_MODES = [
  ...DONOR_RUN_MODES,
  "admin_ops",
] as const;

export type AiRunMode = (typeof AI_RUN_MODES)[number];

export const AI_RUN_STATUSES = [
  "running",
  "completed",
  "failed",
  "aborted",
] as const;

export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];

export const AI_FEEDBACK_RATINGS = ["up", "down"] as const;

export type AiFeedbackRating = (typeof AI_FEEDBACK_RATINGS)[number];

export const AI_ROLES = ["donar", "bursar", "admin"] as const;

export const AI_LIMITS = {
  maxMessageLength: 2000,
  maxHistoryMessages: 14,
  maxStoredMessages: 40,
  maxRecommendations: 6,
  maxToolRounds: 5,
  providerTimeoutMs: 45000,
  overallRunTimeoutMs: 105000,
  heartbeatMs: 12000,
} as const;

export const AI_HARDENING = {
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
} as const;

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const STATE_NAME_TO_CODE: Record<string, string> = {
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

export const TOOL_LABELS: Record<string, string> = {
  search_schools: "Searching partner schools",
  search_unmet_needs: "Checking unmet campus needs",
  search_products: "Searching the product catalog",
  get_school_details: "Reading school details",
  get_my_impact: "Reviewing your giving impact",
  emit_recommendations: "Preparing recommendation cards",
};

export const TOOL_NAMES = {
  searchSchools: "search_schools",
  searchUnmetNeeds: "search_unmet_needs",
  searchProducts: "search_products",
  getSchoolDetails: "get_school_details",
  getMyImpact: "get_my_impact",
  emitRecommendations: "emit_recommendations",
} as const;
