"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiIntakeDraft = void 0;
const mongoose_1 = require("mongoose");
const ai_intake_constants_1 = require("./ai.intake.constants");
const AiIntakeSourceSchema = new mongoose_1.Schema({
    type: { type: String, enum: ai_intake_constants_1.AI_INTAKE_SOURCE_TYPES, required: true },
    fileName: { type: String, default: null },
    mimeType: { type: String, default: null },
    sizeBytes: { type: Number, default: null },
    previewText: { type: String, default: null },
}, { _id: false });
const AiIntakeDraftItemSchema = new mongoose_1.Schema({
    id: { type: String, required: true },
    description: { type: String, required: true },
    quantity: { type: Number, required: true },
    unit: { type: String, required: true, default: "units" },
    priority: {
        type: String,
        enum: ai_intake_constants_1.AI_INTAKE_PRIORITIES,
        required: true,
        default: "medium",
    },
    notes: { type: String, default: "" },
    catalogSlug: { type: String, default: null },
    productTitle: { type: String, default: null },
    productImage: { type: String, default: null },
    category: { type: String, default: null },
    packagingType: { type: String, default: null },
    quantityPerCase: { type: Number, default: null },
    unitPrice: { type: Number, default: null },
    lineTotal: { type: Number, default: null },
    matchConfidence: {
        type: String,
        enum: ai_intake_constants_1.AI_INTAKE_MATCH_CONFIDENCES,
        required: true,
        default: "none",
    },
    matchSource: {
        type: String,
        enum: ai_intake_constants_1.AI_INTAKE_MATCH_SOURCES,
        required: true,
        default: "unmatched",
    },
    needsReview: { type: Boolean, required: true, default: true },
    matchReason: { type: String, default: null },
}, { _id: false });
const AiIntakeTotalsSchema = new mongoose_1.Schema({
    itemCount: { type: Number, default: 0 },
    matchedItemCount: { type: Number, default: 0 },
    needsReviewCount: { type: Number, default: 0 },
    unmatchedItemCount: { type: Number, default: 0 },
    totalQuantity: { type: Number, default: 0 },
    estimatedTotal: { type: Number, default: 0 },
}, { _id: false });
const AiIntakeDraftSchema = new mongoose_1.Schema({
    bursar: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: "Bursar",
        required: true,
        index: true,
    },
    school: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: "School",
        required: true,
        index: true,
    },
    createdBy: { type: mongoose_1.Schema.Types.ObjectId, ref: "User", required: true },
    schoolName: { type: String, required: true },
    schoolSlug: { type: String, default: "" },
    createdByName: { type: String, default: null },
    title: { type: String, required: true },
    documentType: {
        type: String,
        enum: ai_intake_constants_1.AI_INTAKE_DOCUMENT_TYPES,
        required: true,
        default: "other",
    },
    summary: { type: String, default: "" },
    requestedBy: { type: String, default: "" },
    neededBy: { type: String, default: "" },
    notes: { type: String, default: "" },
    status: {
        type: String,
        enum: ai_intake_constants_1.AI_INTAKE_STATUSES,
        required: true,
        default: "draft",
        index: true,
    },
    reference: { type: String },
    source: { type: AiIntakeSourceSchema, required: true },
    items: { type: [AiIntakeDraftItemSchema], default: [] },
    totals: { type: AiIntakeTotalsSchema, default: () => ({}) },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: mongoose_1.Schema.Types.ObjectId, ref: "User", default: null },
    approvedByName: { type: String, default: null },
}, { timestamps: true });
AiIntakeDraftSchema.index({ bursar: 1, school: 1, updatedAt: -1 });
AiIntakeDraftSchema.index({ school: 1, status: 1, createdAt: -1 });
AiIntakeDraftSchema.index({ reference: 1 }, { unique: true, sparse: true });
exports.AiIntakeDraft = (0, mongoose_1.model)("AiIntakeDraft", AiIntakeDraftSchema);
