"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AI_INTAKE_LIMITS = exports.AI_INTAKE_ALLOWED_MIME_TYPES = exports.AI_INTAKE_MATCH_SOURCES = exports.AI_INTAKE_MATCH_CONFIDENCES = exports.AI_INTAKE_STATUSES = exports.AI_INTAKE_PRIORITIES = exports.AI_INTAKE_DOCUMENT_TYPES = exports.AI_INTAKE_SOURCE_TYPES = void 0;
exports.AI_INTAKE_SOURCE_TYPES = ["image", "pdf", "text"];
exports.AI_INTAKE_DOCUMENT_TYPES = [
    "supply_request",
    "purchase_order",
    "wishlist",
    "invoice",
    "other",
];
exports.AI_INTAKE_PRIORITIES = ["high", "medium", "low"];
exports.AI_INTAKE_STATUSES = ["draft", "approved"];
exports.AI_INTAKE_MATCH_CONFIDENCES = [
    "high",
    "medium",
    "low",
    "none",
];
exports.AI_INTAKE_MATCH_SOURCES = [
    "ai_catalog",
    "catalog_fallback",
    "manual",
    "unmatched",
];
exports.AI_INTAKE_ALLOWED_MIME_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
];
exports.AI_INTAKE_LIMITS = {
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
};
