export const PUBLIC_CHAT_PROVIDERS = ["mock", "claude"] as const;

export type PublicChatProviderName = (typeof PUBLIC_CHAT_PROVIDERS)[number];

export const PUBLIC_CHAT_RUN_STATUSES = [
  "completed",
  "canceled",
  "error",
  "blocked",
] as const;

export type PublicChatRunStatus = (typeof PUBLIC_CHAT_RUN_STATUSES)[number];

export const PUBLIC_CHAT_FEEDBACK_RATINGS = ["up", "down"] as const;

export type PublicChatFeedbackRating =
  (typeof PUBLIC_CHAT_FEEDBACK_RATINGS)[number];

export const PUBLIC_CHAT_KINDS = ["product", "school", "need"] as const;

export type PublicChatCardKind = (typeof PUBLIC_CHAT_KINDS)[number];

export const DEFAULT_CLAUDE_MODEL = "claude-haiku-5-5";

export const PUBLIC_CHAT_LIMITS = {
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
  } as Record<
    string,
    { inputUsdPerMillionTokens: number; outputUsdPerMillionTokens: number }
  >,
} as const;

export const PUBLIC_CHAT_TOOL_NAMES = {
  searchProducts: "search_products",
  searchSchools: "search_schools",
  searchUnmetNeeds: "search_unmet_needs",
  getSchoolDetails: "get_school_details",
  searchKnowledge: "search_knowledge",
  recommendItems: "recommend_items",
} as const;

export type PublicChatToolName =
  (typeof PUBLIC_CHAT_TOOL_NAMES)[keyof typeof PUBLIC_CHAT_TOOL_NAMES];

/**
 * User-facing-only activity labels. The model's reasoning, if any, is never
 * forwarded to the browser.
 */
export const PUBLIC_CHAT_TOOL_STAGES: Record<
  string,
  { stage: string; running: string; done: string }
> = {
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

export const PUBLIC_CHAT_STAGE_LABELS = {
  thinking: "Understanding your question…",
  composing: "Composing the answer…",
  fallback:
    "I couldn't find a grounded answer for that. Please check the relevant page on EduDrop or contact the team at /contact.",
};
