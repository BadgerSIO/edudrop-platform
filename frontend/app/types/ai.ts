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

/* ------------------------------------------------------------------ */
/* Bursar Intake Agent (Phase 2)                                       */
/* ------------------------------------------------------------------ */

export type AiIntakeSourceType = "image" | "pdf" | "text";

export type AiIntakeDocumentType =
  | "supply_request"
  | "purchase_order"
  | "wishlist"
  | "invoice"
  | "other";

export type AiIntakePriority = "high" | "medium" | "low";

export type AiIntakeStatus = "draft" | "approved";

export type AiIntakeMatchConfidence = "high" | "medium" | "low" | "none";

export type AiIntakeMatchSource =
  | "ai_catalog"
  | "catalog_fallback"
  | "manual"
  | "unmatched";

export interface AiIntakeCatalogOption {
  slug: string;
  title: string;
  price: number;
  priceLabel: string;
  category: string;
  packagingType: string;
  quantityPerCase: number | null;
  productImage: string | null;
}

export interface AiIntakeDraftItem {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  priority: AiIntakePriority;
  notes: string;
  catalogSlug: string | null;
  productTitle: string | null;
  productImage: string | null;
  category: string | null;
  packagingType: string | null;
  quantityPerCase: number | null;
  unitPrice: number | null;
  lineTotal: number | null;
  matchConfidence: AiIntakeMatchConfidence;
  matchSource: AiIntakeMatchSource;
  needsReview: boolean;
  matchReason: string | null;
}

export interface AiIntakeTotals {
  itemCount: number;
  matchedItemCount: number;
  needsReviewCount: number;
  unmatchedItemCount: number;
  totalQuantity: number;
  estimatedTotal: number;
}

export interface AiIntakeDraft {
  id: string;
  title: string;
  documentType: AiIntakeDocumentType;
  summary: string;
  requestedBy: string;
  neededBy: string;
  notes: string;
  status: AiIntakeStatus;
  reference: string | null;
  source: {
    type: AiIntakeSourceType;
    fileName: string | null;
    mimeType: string | null;
    sizeBytes: number | null;
    previewText: string | null;
  };
  school: {
    id: string;
    name: string;
    slug: string;
  };
  items: AiIntakeDraftItem[];
  totals: AiIntakeTotals;
  createdByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiIntakeDraftSummary {
  id: string;
  title: string;
  status: AiIntakeStatus;
  reference: string | null;
  documentType: AiIntakeDocumentType;
  summary: string;
  sourceType: AiIntakeSourceType;
  sourceFileName: string | null;
  schoolName: string;
  schoolSlug: string;
  itemCount: number;
  matchedItemCount: number;
  needsReviewCount: number;
  estimatedTotal: number;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
}

export interface AiIntakeUpdatePayload {
  title: string;
  requestedBy: string;
  neededBy: string;
  notes: string;
  items: Array<{
    id?: string;
    description: string;
    quantity: number;
    unit: string;
    priority: AiIntakePriority;
    notes: string;
    catalogSlug: string | null;
    matchConfirmed: boolean;
  }>;
}
