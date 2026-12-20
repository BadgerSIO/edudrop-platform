export const AI_INTAKE_SOURCE_TYPES = ["image", "pdf", "text"] as const;

export type AiIntakeSourceType = (typeof AI_INTAKE_SOURCE_TYPES)[number];

export const AI_INTAKE_DOCUMENT_TYPES = [
  "supply_request",
  "purchase_order",
  "wishlist",
  "invoice",
  "other",
] as const;

export type AiIntakeDocumentType = (typeof AI_INTAKE_DOCUMENT_TYPES)[number];

export const AI_INTAKE_PRIORITIES = ["high", "medium", "low"] as const;

export type AiIntakePriority = (typeof AI_INTAKE_PRIORITIES)[number];

export const AI_INTAKE_STATUSES = ["draft", "approved"] as const;

export type AiIntakeStatus = (typeof AI_INTAKE_STATUSES)[number];

export const AI_INTAKE_MATCH_CONFIDENCES = [
  "high",
  "medium",
  "low",
  "none",
] as const;

export type AiIntakeMatchConfidence =
  (typeof AI_INTAKE_MATCH_CONFIDENCES)[number];

export const AI_INTAKE_MATCH_SOURCES = [
  "ai_catalog",
  "catalog_fallback",
  "manual",
  "unmatched",
] as const;

export type AiIntakeMatchSource = (typeof AI_INTAKE_MATCH_SOURCES)[number];

export const AI_INTAKE_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type AiIntakeAllowedMimeType =
  (typeof AI_INTAKE_ALLOWED_MIME_TYPES)[number];

export const AI_INTAKE_LIMITS = {
  maxFileBytes: 8 * 1024 * 1024,
  maxTextLength: 8000,
  maxBursarNotesLength: 1000,
  maxItems: 40,
  maxTitleLength: 120,
  maxRequestedByLength: 100,
  maxDraftNotesLength: 1200,
  maxDescriptionLength: 300,
  maxUnitLength: 24,
  maxItemNotesLength: 300,
  maxQuantity: 9999,
  maxFileNameLength: 160,
  maxStoredPreviewLength: 280,
  maxListedDrafts: 20,
  maxOutputTokens: 4096,
} as const;
