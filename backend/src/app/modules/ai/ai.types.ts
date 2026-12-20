import { Types } from "mongoose";
import { AdminInsightArtifact } from "./ai.admin.types";
import {
  AiFeedbackRating,
  AiRunMode,
  AiRunStatus,
} from "./ai.constants";

export type RecommendationKind = "school" | "product" | "need";

export interface RecommendationProgress {
  fulfilledQuantity: number;
  targetQuantity: number;
  remainingQuantity: number;
  percent: number;
}

export interface RecommendationItem {
  id: string;
  kind: RecommendationKind;
  slug: string;
  schoolSlug?: string;
  title: string;
  subtitle: string;
  description?: string;
  reason: string;
  href: string;
  hrefLabel: string;
  imageUrl?: string;
  price?: number;
  priceLabel?: string;
  estimatedCost?: number;
  category?: string;
  priority?: "high" | "medium" | "low";
  progress?: RecommendationProgress;
  badges?: string[];
}

export interface RecommendationArtifact {
  id: string;
  kind: "recommendations";
  intro: string;
  items: RecommendationItem[];
  generatedAt: string;
}

export interface AiStoredToolCall {
  id: string;
  name: string;
  label: string;
  status: "done" | "error";
  summary?: string;
  durationMs?: number;
}

export interface AiStoredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  runId?: string | null;
  artifact?: RecommendationArtifact | AdminInsightArtifact | null;
  tools?: AiStoredToolCall[];
  createdAt: Date;
}

export interface IAiConversation {
  _id?: Types.ObjectId;
  user: Types.ObjectId;
  role: string;
  mode: AiRunMode;
  title: string;
  messages: AiStoredMessage[];
  lastMessageAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IAiRun {
  _id?: Types.ObjectId;
  user: Types.ObjectId;
  role: string;
  mode: AiRunMode;
  conversationId: Types.ObjectId | string;
  userMessage: string;
  status: AiRunStatus;
  model: string;
  toolCalls: AiStoredToolCall[];
  artifact?: RecommendationArtifact | AdminInsightArtifact | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs?: number | null;
  startedAt: Date;
  completedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IAiFeedback {
  _id?: Types.ObjectId;
  run: Types.ObjectId | string;
  user: Types.ObjectId | string;
  rating: AiFeedbackRating;
  comment?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IAiAuditLog {
  _id?: Types.ObjectId;
  actor?: Types.ObjectId | string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
}
