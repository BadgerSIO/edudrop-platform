import { AdminInsightKind, AdminOpsRange } from "./ai.admin.constants";

export interface AdminInsightItem {
  id: string;
  kind: AdminInsightKind;
  ref: string;
  title: string;
  subtitle: string;
  reason: string;
  href: string;
  hrefLabel: string;
  badges: string[];
}

export interface AdminInsightArtifact {
  id: string;
  kind: "admin_ops";
  intro: string;
  items: AdminInsightItem[];
  generatedAt: string;
}

export interface AdminOpsHealthDto {
  configured: boolean;
  provider: string;
  model: string | null;
}

export interface AdminOpsRunsDto {
  total: number;
  completed: number;
  failed: number;
  aborted: number;
  running: number;
  successRate: number | null;
  totalTokens: number;
  promptTokens: number;
  completionTokens: number;
  avgLatencyMs: number | null;
  toolCallCount: number;
}

export interface AdminOpsFeedbackDto {
  total: number;
  up: number;
  down: number;
  scorePercent: number | null;
}

export interface AdminOpsIntakeDto {
  total: number;
  draft: number;
  approved: number;
  estimatedTotal: number;
}

export interface AdminOpsModeUsageDto {
  mode: string;
  runs: number;
  tokens: number;
}

export interface AdminOpsToolUsageDto {
  name: string;
  label: string;
  count: number;
}

export interface AdminOpsTrendPointDto {
  date: string;
  runs: number;
  failures: number;
  tokens: number;
}

export interface AdminOpsRecentRunDto {
  id: string;
  mode: string;
  role: string;
  status: string;
  userEmail: string | null;
  totalTokens: number;
  latencyMs: number | null;
  toolCallCount: number;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string | null;
  feedback: "up" | "down" | null;
}

export interface AdminOpsRecentFeedbackDto {
  id: string;
  rating: "up" | "down";
  comment: string | null;
  runId: string | null;
  runMode: string | null;
  runStatus: string | null;
  actorEmail: string | null;
  createdAt: string | null;
}

export interface AdminOpsRecentIntakeDto {
  id: string;
  title: string;
  status: "draft" | "approved";
  reference: string | null;
  schoolName: string;
  documentType: string;
  itemCount: number;
  matchedItemCount: number;
  needsReviewCount: number;
  estimatedTotal: number;
  sourceType: string;
  updatedAt: string | null;
  approvedAt: string | null;
}

export interface AdminOpsAuditEventDto {
  id: string;
  action: string;
  actorRole: string | null;
  actorEmail: string | null;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string | null;
}

export interface AdminOpsOverviewDto {
  generatedAt: string;
  range: {
    key: AdminOpsRange;
    days: number | null;
    label: string;
  };
  health: AdminOpsHealthDto;
  runs: AdminOpsRunsDto;
  feedback: AdminOpsFeedbackDto;
  intake: AdminOpsIntakeDto;
  modes: AdminOpsModeUsageDto[];
  tools: AdminOpsToolUsageDto[];
  trend: AdminOpsTrendPointDto[];
  recentRuns: AdminOpsRecentRunDto[];
  recentFeedback: AdminOpsRecentFeedbackDto[];
  recentIntake: AdminOpsRecentIntakeDto[];
  audit: AdminOpsAuditEventDto[];
}
