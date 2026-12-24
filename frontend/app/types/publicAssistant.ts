export type PublicAssistantRange = "7d" | "30d" | "all";

export type PublicAssistantRating = "up" | "down";

export type PublicAssistantCardKind = "product" | "school" | "need";

export interface PublicAssistantCardProgress {
  fulfilledQuantity: number;
  targetQuantity: number;
  remainingQuantity: number;
  percent: number;
}

export interface PublicAssistantCard {
  id: string;
  kind: PublicAssistantCardKind;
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
  progress?: PublicAssistantCardProgress;
  badges?: string[];
}

export interface PublicAssistantActivity {
  id: string;
  stage: string;
  label: string;
  tool?: string;
  status: "running" | "done" | "error";
}

export interface PublicAssistantMessageError {
  message: string;
  retryable: boolean;
  code?: string;
}

export interface PublicAssistantMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  runId?: string | null;
  cards?: PublicAssistantCard[];
  activity?: PublicAssistantActivity[];
  statusLabel?: string | null;
  feedback?: PublicAssistantRating | null;
  createdAt: string;
  streaming?: boolean;
  error?: PublicAssistantMessageError | null;
}

export interface PublicAssistantAdminOverview {
  generatedAt: string;
  range: {
    key: PublicAssistantRange;
    days: number | null;
    label: string;
  };
  health: {
    enabled: boolean;
    provider: "mock" | "claude";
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
  tools: Array<{
    name: string;
    count: number;
  }>;
  topQuestions: Array<{
    question: string;
    count: number;
  }>;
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
