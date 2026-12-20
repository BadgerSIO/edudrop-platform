import { Schema, model } from "mongoose";
import {
  AI_INTAKE_DOCUMENT_TYPES,
  AI_INTAKE_MATCH_CONFIDENCES,
  AI_INTAKE_MATCH_SOURCES,
  AI_INTAKE_PRIORITIES,
  AI_INTAKE_SOURCE_TYPES,
  AI_INTAKE_STATUSES,
} from "./ai.intake.constants";
import {
  AiIntakeDraftModel,
  IAiIntakeDraft,
} from "./ai.intake.types";

const AiIntakeSourceSchema = new Schema(
  {
    type: { type: String, enum: AI_INTAKE_SOURCE_TYPES, required: true },
    fileName: { type: String, default: null },
    mimeType: { type: String, default: null },
    sizeBytes: { type: Number, default: null },
    previewText: { type: String, default: null },
  },
  { _id: false }
);

const AiIntakeDraftItemSchema = new Schema(
  {
    id: { type: String, required: true },
    description: { type: String, required: true },
    quantity: { type: Number, required: true },
    unit: { type: String, required: true, default: "units" },
    priority: {
      type: String,
      enum: AI_INTAKE_PRIORITIES,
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
      enum: AI_INTAKE_MATCH_CONFIDENCES,
      required: true,
      default: "none",
    },
    matchSource: {
      type: String,
      enum: AI_INTAKE_MATCH_SOURCES,
      required: true,
      default: "unmatched",
    },
    needsReview: { type: Boolean, required: true, default: true },
    matchReason: { type: String, default: null },
  },
  { _id: false }
);

const AiIntakeTotalsSchema = new Schema(
  {
    itemCount: { type: Number, default: 0 },
    matchedItemCount: { type: Number, default: 0 },
    needsReviewCount: { type: Number, default: 0 },
    unmatchedItemCount: { type: Number, default: 0 },
    totalQuantity: { type: Number, default: 0 },
    estimatedTotal: { type: Number, default: 0 },
  },
  { _id: false }
);

const AiIntakeDraftSchema = new Schema<IAiIntakeDraft>(
  {
    bursar: {
      type: Schema.Types.ObjectId,
      ref: "Bursar",
      required: true,
      index: true,
    },
    school: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    schoolName: { type: String, required: true },
    schoolSlug: { type: String, default: "" },
    createdByName: { type: String, default: null },
    title: { type: String, required: true },
    documentType: {
      type: String,
      enum: AI_INTAKE_DOCUMENT_TYPES,
      required: true,
      default: "other",
    },
    summary: { type: String, default: "" },
    requestedBy: { type: String, default: "" },
    neededBy: { type: String, default: "" },
    notes: { type: String, default: "" },
    status: {
      type: String,
      enum: AI_INTAKE_STATUSES,
      required: true,
      default: "draft",
      index: true,
    },
    reference: { type: String },
    source: { type: AiIntakeSourceSchema, required: true },
    items: { type: [AiIntakeDraftItemSchema], default: [] },
    totals: { type: AiIntakeTotalsSchema, default: () => ({}) },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedByName: { type: String, default: null },
  },
  { timestamps: true }
);

AiIntakeDraftSchema.index({ bursar: 1, school: 1, updatedAt: -1 });
AiIntakeDraftSchema.index({ school: 1, status: 1, createdAt: -1 });
AiIntakeDraftSchema.index({ reference: 1 }, { unique: true, sparse: true });

export const AiIntakeDraft = model<IAiIntakeDraft>(
  "AiIntakeDraft",
  AiIntakeDraftSchema
) as AiIntakeDraftModel;
