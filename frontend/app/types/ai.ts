export type AiRunMode = "donor_search" | "donor_impact" | "general";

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

export type AiToolStatus = "running" | "done" | "error";

export interface AiToolCall {
  id: string;
  name: string;
  label: string;
  status: AiToolStatus;
  summary?: string;
  argsSummary?: string;
  durationMs?: number;
}

export interface AiStep {
  id: string;
  label: string;
  status: "running" | "done";
}

export interface AiFeedback {
  rating: "up" | "down";
  comment?: string | null;
}

export interface AiMessageError {
  message: string;
  retryable?: boolean;
  code?: string;
}

export interface AiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  runId?: string | null;
  artifact?: RecommendationArtifact | null;
  tools?: AiToolCall[];
  feedback?: AiFeedback | null;
  createdAt?: string | null;
  /** Client-only streaming state */
  streaming?: boolean;
  steps?: AiStep[];
  error?: AiMessageError | null;
}
