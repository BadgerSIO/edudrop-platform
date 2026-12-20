import { Model, Types } from "mongoose";
import {
  AiIntakeDocumentType,
  AiIntakeMatchConfidence,
  AiIntakeMatchSource,
  AiIntakePriority,
  AiIntakeSourceType,
  AiIntakeStatus,
} from "./ai.intake.constants";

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

export interface AiIntakeSource {
  type: AiIntakeSourceType;
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  previewText?: string | null;
}

export interface AiIntakeDraftItem {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  priority: AiIntakePriority;
  notes?: string;
  catalogSlug: string | null;
  productTitle?: string | null;
  productImage?: string | null;
  category?: string | null;
  packagingType?: string | null;
  quantityPerCase?: number | null;
  unitPrice?: number | null;
  lineTotal?: number | null;
  matchConfidence: AiIntakeMatchConfidence;
  matchSource: AiIntakeMatchSource;
  needsReview: boolean;
  matchReason?: string | null;
}

export interface AiIntakeTotals {
  itemCount: number;
  matchedItemCount: number;
  needsReviewCount: number;
  unmatchedItemCount: number;
  totalQuantity: number;
  estimatedTotal: number;
}

export interface IAiIntakeDraft {
  _id?: Types.ObjectId | string;
  bursar: Types.ObjectId | string;
  school: Types.ObjectId | string;
  createdBy: Types.ObjectId | string;
  schoolName: string;
  schoolSlug: string;
  createdByName?: string | null;
  title: string;
  documentType: AiIntakeDocumentType;
  summary: string;
  requestedBy: string;
  neededBy: string;
  notes: string;
  status: AiIntakeStatus;
  reference?: string | null;
  source: AiIntakeSource;
  items: AiIntakeDraftItem[];
  totals: AiIntakeTotals;
  approvedAt?: Date | null;
  approvedBy?: Types.ObjectId | string | null;
  approvedByName?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type AiIntakeDraftModel = Model<IAiIntakeDraft>;

export interface AiIntakeDraftDto {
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

export interface AiIntakeDraftSummaryDto {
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
