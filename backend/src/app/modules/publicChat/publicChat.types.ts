import { Types } from "mongoose";
import {
  PublicChatCardKind,
  PublicChatFeedbackRating,
  PublicChatProviderName,
  PublicChatRunStatus,
} from "./publicChat.constants";

export interface PublicChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface PublicChatChatInput {
  sessionId: string;
  message: string;
  history: PublicChatHistoryMessage[];
}

export interface PublicChatFeedbackInput {
  runId: string;
  rating: PublicChatFeedbackRating;
}

export interface PublicChatCardProgress {
  fulfilledQuantity: number;
  targetQuantity: number;
  remainingQuantity: number;
  percent: number;
}

export interface PublicChatCard {
  id: string;
  kind: PublicChatCardKind;
  slug: string;
  schoolSlug?: string;
  title: string;
  subtitle: string;
  reason: string;
  href: string;
  hrefLabel: string;
  imageUrl?: string;
  price?: number;
  priceLabel?: string;
  category?: string;
  priority?: "high" | "medium" | "low";
  progress?: PublicChatCardProgress;
  badges?: string[];
}

export interface PublicChatToolCallRecord {
  name: string;
  label: string;
  status: "done" | "error";
  durationMs: number;
}

export interface PublicChatUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ProviderToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ProviderToolResult {
  tool_use_id: string;
  name?: string;
  content: string;
  is_error?: boolean;
}

export interface ProviderTurnMessage {
  role: "user" | "assistant";
  content: string;
  toolCalls?: ProviderToolCall[];
  toolResults?: ProviderToolResult[];
}

export interface PublicChatToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

export interface ProviderTurnInput {
  system: string;
  messages: ProviderTurnMessage[];
  tools: PublicChatToolDefinition[];
  maxOutputTokens: number;
  signal?: AbortSignal;
  onText: (delta: string) => void;
}

export interface ProviderTurnResult {
  text: string;
  toolCalls: ProviderToolCall[];
  usage: PublicChatUsage;
  stopReason?: string;
}

export interface PublicChatProvider {
  readonly name: PublicChatProviderName;
  readonly model: string;
  completeTurn(input: ProviderTurnInput): Promise<ProviderTurnResult>;
}

export interface PublicChatToolRunContext {
  signal?: AbortSignal;
}

export interface PublicChatToolExecution {
  output: unknown;
  cards?: PublicChatCard[];
}

/** Stored anonymous run telemetry (no assistant replies or full transcript). */
export interface IPublicChatRun {
  runId: string;
  sessionId: string;
  question: string;
  status: PublicChatRunStatus;
  provider: PublicChatProviderName;
  model: string;
  tools: PublicChatToolCallRecord[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  recommendationCount: number;
  errorCode?: string | null;
  createdAt: Date;
}

export interface IPublicChatFeedback {
  runId: string;
  rating: PublicChatFeedbackRating;
  createdAt: Date;
}

export interface IPublicChatBudget {
  dateKey: string;
  reservedUsd: number;
  spentUsd: number;
  reservedRuns: number;
  completedRuns: number;
  updatedAt: Date;
  createdAt: Date;
}

export type PublicChatAdminRange = "7d" | "30d" | "all";

export interface PublicChatAdminOverview {
  generatedAt: string;
  range: {
    key: PublicChatAdminRange;
    days: number | null;
    label: string;
  };
  health: {
    enabled: boolean;
    provider: PublicChatProviderName;
    model: string | null;
  };
  runs: {
    total: number;
    completed: number;
    canceled: number;
    error: number;
    blocked: number;
    successRate: number | null;
    avgLatencyMs: number | null;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    costUsd: number;
    recommendationCount: number;
  };
  feedback: {
    total: number;
    up: number;
    down: number;
    scorePercent: number | null;
  };
  tools: Array<{ name: string; count: number }>;
  topQuestions: Array<{ question: string; count: number }>;
  budget: {
    dateKey: string;
    capUsd: number;
    spentUsd: number;
    reservedUsd: number;
    remainingUsd: number;
    completedRunsToday: number;
    globalRunsPerDay: number;
  };
}

export interface StoredPublicChatRunInput {
  runId: string;
  sessionId: string;
  question: string;
  status: PublicChatRunStatus;
  provider: PublicChatProviderName;
  model: string;
  tools: PublicChatToolCallRecord[];
  usage: PublicChatUsage;
  costUsd: number;
  latencyMs: number;
  recommendationCount: number;
  errorCode?: string | null;
}

export type PublicChatObjectId = string | Types.ObjectId;
