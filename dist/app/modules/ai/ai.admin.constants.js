"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ADMIN_LIMITS = exports.ADMIN_TOOL_LABELS = exports.ADMIN_TOOL_NAMES = exports.ADMIN_INSIGHT_KINDS = exports.ADMIN_OPS_RANGES = void 0;
exports.ADMIN_OPS_RANGES = ["7d", "30d", "all"];
exports.ADMIN_INSIGHT_KINDS = [
    "school",
    "need",
    "intake",
    "order",
    "run",
];
exports.ADMIN_TOOL_NAMES = {
    getAiOpsMetrics: "get_ai_ops_metrics",
    searchSchools: "search_admin_schools",
    searchNeeds: "search_admin_needs",
    listIntakeDrafts: "list_intake_drafts_admin",
    listRuns: "list_ai_runs_admin",
    listAuditEvents: "list_audit_events_admin",
    searchOrders: "search_admin_orders",
    emitAdminInsights: "emit_admin_insights",
};
exports.ADMIN_TOOL_LABELS = {
    [exports.ADMIN_TOOL_NAMES.getAiOpsMetrics]: "Reading AI operations metrics",
    [exports.ADMIN_TOOL_NAMES.searchSchools]: "Checking partner school operations",
    [exports.ADMIN_TOOL_NAMES.searchNeeds]: "Reviewing unmet campus needs",
    [exports.ADMIN_TOOL_NAMES.listIntakeDrafts]: "Checking bursar intake drafts",
    [exports.ADMIN_TOOL_NAMES.listRuns]: "Reviewing AI run history",
    [exports.ADMIN_TOOL_NAMES.listAuditEvents]: "Reading AI audit events",
    [exports.ADMIN_TOOL_NAMES.searchOrders]: "Checking sponsorship orders",
    [exports.ADMIN_TOOL_NAMES.emitAdminInsights]: "Preparing admin insight cards",
};
exports.ADMIN_LIMITS = {
    maxInsightItems: 6,
    maxRunListLimit: 15,
    maxTrendDays: 14,
    maxRecentRuns: 8,
    maxRecentFeedback: 6,
    maxRecentIntake: 6,
    maxRecentAudit: 10,
    maxToolUsage: 6,
    maxErrorMessageLength: 300,
};
