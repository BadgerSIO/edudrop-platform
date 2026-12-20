export const ADMIN_OPS_RANGES = ["7d", "30d", "all"] as const;

export type AdminOpsRange = (typeof ADMIN_OPS_RANGES)[number];

export const ADMIN_INSIGHT_KINDS = [
  "school",
  "need",
  "intake",
  "order",
  "run",
] as const;

export type AdminInsightKind = (typeof ADMIN_INSIGHT_KINDS)[number];

export const ADMIN_TOOL_NAMES = {
  getAiOpsMetrics: "get_ai_ops_metrics",
  searchSchools: "search_admin_schools",
  searchNeeds: "search_admin_needs",
  listIntakeDrafts: "list_intake_drafts_admin",
  listRuns: "list_ai_runs_admin",
  listAuditEvents: "list_audit_events_admin",
  searchOrders: "search_admin_orders",
  emitAdminInsights: "emit_admin_insights",
} as const;

export const ADMIN_TOOL_LABELS: Record<string, string> = {
  [ADMIN_TOOL_NAMES.getAiOpsMetrics]: "Reading AI operations metrics",
  [ADMIN_TOOL_NAMES.searchSchools]: "Checking partner school operations",
  [ADMIN_TOOL_NAMES.searchNeeds]: "Reviewing unmet campus needs",
  [ADMIN_TOOL_NAMES.listIntakeDrafts]: "Checking bursar intake drafts",
  [ADMIN_TOOL_NAMES.listRuns]: "Reviewing AI run history",
  [ADMIN_TOOL_NAMES.listAuditEvents]: "Reading AI audit events",
  [ADMIN_TOOL_NAMES.searchOrders]: "Checking sponsorship orders",
  [ADMIN_TOOL_NAMES.emitAdminInsights]: "Preparing admin insight cards",
};

export const ADMIN_LIMITS = {
  maxInsightItems: 6,
  maxRunListLimit: 15,
  maxTrendDays: 14,
  maxRecentRuns: 8,
  maxRecentFeedback: 6,
  maxRecentIntake: 6,
  maxRecentAudit: 10,
  maxToolUsage: 6,
  maxErrorMessageLength: 300,
} as const;
