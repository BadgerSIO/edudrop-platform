import path from "path";
import { randomBytes, randomUUID } from "crypto";
import httpStatus from "http-status";
import { z } from "zod";
import config from "../../../config";
import ApiError from "../../../error/ApiError";
import { Bursar } from "../bursar/bursar.model";
import { School } from "../school/school.model";
import { SchoolInfo } from "../schoolInfo/schoolInfo.model";
import {
  AI_INTAKE_DOCUMENT_TYPES,
  AI_INTAKE_LIMITS,
  AI_INTAKE_PRIORITIES,
  AiIntakePriority,
} from "./ai.intake.constants";
import {
  buildIntakeDraftItem,
  computeIntakeTotals,
  IntakeMatchDecision,
  loadIntakeCatalog,
  manualIntakeMatch,
  resolveExtractedIntakeMatch,
  unmatchedIntakeDecision,
} from "./ai.intake.catalog";
import { AiIntakeDraft } from "./ai.intake.models";
import {
  buildIntakeExtractionPrompt,
  INTAKE_RESPONSE_SCHEMA,
  INTAKE_SYSTEM_PROMPT,
} from "./ai.intake.prompts";
import {
  AiIntakeCatalogOption,
  AiIntakeDraftDto,
  AiIntakeDraftItem,
  AiIntakeDraftSummaryDto,
  AiIntakeTotals,
} from "./ai.intake.types";
import { normalizeIntakeMime } from "./ai.intake.upload";
import {
  AiProviderError,
  generateGeminiStructured,
  isAiConfigured,
} from "./ai.provider";
import { logAudit } from "./ai.service";

interface BursarIntakeContext {
  userId: string;
  bursarId: string;
  bursarName: string;
  schoolId: string;
  schoolName: string;
  schoolSlug: string;
  schoolLocation: string;
  campusNeeds: Array<{
    itemTitle?: string;
    productSlug?: string;
    priority?: string;
    targetQuantity?: number;
    fulfilledQuantity?: number;
  }>;
}

export interface UpdateIntakeDraftInput {
  user: any;
  draftId: string;
  payload: {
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
  };
}

const extractedItemSchema = z.object({
  description: z.string().catch(""),
  quantity: z.coerce.number().catch(1),
  unit: z.string().catch(""),
  priority: z.enum(AI_INTAKE_PRIORITIES).catch("medium"),
  notes: z.string().catch(""),
  suggestedCatalogSlug: z.string().catch(""),
});

const extractedDraftSchema = z.object({
  documentType: z.enum(AI_INTAKE_DOCUMENT_TYPES).catch("other"),
  title: z.string().catch(""),
  requestedBy: z.string().catch(""),
  neededBy: z.string().catch(""),
  summary: z.string().catch(""),
  notes: z.string().catch(""),
  items: z.array(extractedItemSchema).catch([]),
});

function collapseWhitespace(value: unknown): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateText(value: unknown, maxLength: number): string {
  const normalized = collapseWhitespace(value);
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function normalizeExtractedDate(value: unknown): string {
  const raw = collapseWhitespace(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== raw
  ) {
    return "";
  }
  return raw;
}

function clampQuantity(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(
    AI_INTAKE_LIMITS.maxQuantity,
    Math.max(1, Math.round(numeric))
  );
}

function sanitizeFileName(value: unknown): string | null {
  const base = path
    .basename(String(value || "").replace(/\\/g, "/"))
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  if (!base) return null;
  return base.slice(0, AI_INTAKE_LIMITS.maxFileNameLength);
}

function toIsoString(value: unknown): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString();
}

function buildReference(now: Date): string {
  const datePart = `${now.getUTCFullYear()}${String(
    now.getUTCMonth() + 1
  ).padStart(2, "0")}${String(now.getUTCDate()).padStart(2, "0")}`;
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `INT-${datePart}-${suffix}`;
}

async function resolveBursarIntakeContext(
  user: any
): Promise<BursarIntakeContext> {
  if (!user?._id || user.role !== "bursar") {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      "Forbidden: Intake Agent is available to bursar accounts only"
    );
  }
  if (!user.bursar) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      "No campus is linked to this bursar account."
    );
  }

  const bursar = (await Bursar.findById(user.bursar)
    .select("name school")
    .lean()) as any;
  if (!bursar) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      "No campus is linked to this bursar account."
    );
  }

  const schoolInfo = (await SchoolInfo.findOne({ bursar: bursar._id }).lean()) as any;
  if (!schoolInfo) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      "No school profile is linked to this bursar account yet."
    );
  }

  const schoolId = String(schoolInfo.school || bursar.school || "");
  if (!schoolId) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      "No campus is linked to this bursar account."
    );
  }

  const school = (await School.findById(schoolId, {
    name: 1,
    slug: 1,
    address: 1,
  }).lean()) as any;

  const bursarName =
    collapseWhitespace(
      [bursar.name?.firstName, bursar.name?.lastName].filter(Boolean).join(" ")
    ) || "Campus Bursar";
  const city = collapseWhitespace(school?.address?.city);
  const state = collapseWhitespace(school?.address?.state);

  return {
    userId: String(user._id),
    bursarId: String(bursar._id),
    bursarName,
    schoolId,
    schoolName:
      collapseWhitespace(schoolInfo.schoolName || school?.name) ||
      "Partner school",
    schoolSlug: collapseWhitespace(schoolInfo.slug || school?.slug),
    schoolLocation: [city, state].filter(Boolean).join(", "),
    campusNeeds: Array.isArray(schoolInfo.campusNeeds)
      ? schoolInfo.campusNeeds
      : [],
  };
}

function serializeIntakeItem(item: any): AiIntakeDraftItem {
  const numericOrNull = (value: unknown): number | null =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  return {
    id: String(item?.id || ""),
    description: String(item?.description || ""),
    quantity: Number(item?.quantity) || 0,
    unit: String(item?.unit || "units"),
    priority: (item?.priority || "medium") as AiIntakePriority,
    notes: String(item?.notes || ""),
    catalogSlug: item?.catalogSlug || null,
    productTitle: item?.productTitle || null,
    productImage: item?.productImage || null,
    category: item?.category || null,
    packagingType: item?.packagingType || null,
    quantityPerCase: numericOrNull(item?.quantityPerCase),
    unitPrice: numericOrNull(item?.unitPrice),
    lineTotal: numericOrNull(item?.lineTotal),
    matchConfidence: item?.matchConfidence || "none",
    matchSource: item?.matchSource || "unmatched",
    needsReview: Boolean(item?.needsReview),
    matchReason: item?.matchReason || null,
  };
}

function resolveTotals(doc: any, items: AiIntakeDraftItem[]): AiIntakeTotals {
  const stored = doc?.totals;
  if (
    stored &&
    typeof stored.itemCount === "number" &&
    typeof stored.estimatedTotal === "number"
  ) {
    return {
      itemCount: stored.itemCount,
      matchedItemCount: stored.matchedItemCount || 0,
      needsReviewCount: stored.needsReviewCount || 0,
      unmatchedItemCount: stored.unmatchedItemCount || 0,
      totalQuantity: stored.totalQuantity || 0,
      estimatedTotal: stored.estimatedTotal || 0,
    };
  }
  return computeIntakeTotals(items);
}

export function serializeIntakeDraft(doc: any): AiIntakeDraftDto {
  const items = Array.isArray(doc?.items)
    ? doc.items.map(serializeIntakeItem)
    : [];
  return {
    id: String(doc?._id || ""),
    title: String(doc?.title || "Supply request draft"),
    documentType: doc?.documentType || "other",
    summary: String(doc?.summary || ""),
    requestedBy: String(doc?.requestedBy || ""),
    neededBy: String(doc?.neededBy || ""),
    notes: String(doc?.notes || ""),
    status: doc?.status === "approved" ? "approved" : "draft",
    reference: doc?.reference || null,
    source: {
      type: doc?.source?.type || "text",
      fileName: doc?.source?.fileName || null,
      mimeType: doc?.source?.mimeType || null,
      sizeBytes:
        typeof doc?.source?.sizeBytes === "number"
          ? doc.source.sizeBytes
          : null,
      previewText: doc?.source?.previewText || null,
    },
    school: {
      id: String(doc?.school || ""),
      name: String(doc?.schoolName || "Partner school"),
      slug: String(doc?.schoolSlug || ""),
    },
    items,
    totals: resolveTotals(doc, items),
    createdByName: doc?.createdByName || null,
    approvedByName: doc?.approvedByName || null,
    approvedAt: doc?.approvedAt ? toIsoString(doc.approvedAt) : null,
    createdAt: toIsoString(doc?.createdAt),
    updatedAt: toIsoString(doc?.updatedAt),
  };
}

function serializeIntakeSummary(doc: any): AiIntakeDraftSummaryDto {
  const draft = serializeIntakeDraft(doc);
  return {
    id: draft.id,
    title: draft.title,
    status: draft.status,
    reference: draft.reference,
    documentType: draft.documentType,
    summary: draft.summary,
    sourceType: draft.source.type,
    sourceFileName: draft.source.fileName,
    schoolName: draft.school.name,
    schoolSlug: draft.school.slug,
    itemCount: draft.totals.itemCount,
    matchedItemCount: draft.totals.matchedItemCount,
    needsReviewCount: draft.totals.needsReviewCount,
    estimatedTotal: draft.totals.estimatedTotal,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
    approvedAt: draft.approvedAt,
  };
}

export async function listBursarIntakeDrafts(user: any): Promise<{
  drafts: AiIntakeDraftSummaryDto[];
  catalog: AiIntakeCatalogOption[];
}> {
  const context = await resolveBursarIntakeContext(user);
  const [docs, catalog] = await Promise.all([
    AiIntakeDraft.find({
      bursar: context.bursarId,
      school: context.schoolId,
    })
      .sort({ updatedAt: -1 })
      .limit(AI_INTAKE_LIMITS.maxListedDrafts)
      .lean() as Promise<any[]>,
    loadIntakeCatalog(),
  ]);

  return {
    drafts: docs.map(serializeIntakeSummary),
    catalog: catalog.options,
  };
}

export async function getBursarIntakeDraft(input: {
  user: any;
  draftId: string;
}): Promise<AiIntakeDraftDto> {
  const context = await resolveBursarIntakeContext(input.user);
  const draft = (await AiIntakeDraft.findOne({
    _id: input.draftId,
    bursar: context.bursarId,
    school: context.schoolId,
  }).lean()) as any;
  if (!draft) {
    throw new ApiError(httpStatus.NOT_FOUND, "Intake draft not found");
  }
  return serializeIntakeDraft(draft);
}

export async function extractBursarIntakeDraft(input: {
  user: any;
  file?: Express.Multer.File;
  text?: string;
  notes?: string;
}): Promise<{ draft: AiIntakeDraftDto; catalog: AiIntakeCatalogOption[] }> {
  const context = await resolveBursarIntakeContext(input.user);
  if (!isAiConfigured()) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      "Intake Agent is not configured on this server. Add GEMINI_API_KEY to the backend environment to enable it."
    );
  }

  const file = input.file;
  const pastedText = String(input.text || "")
    .replace(/\r\n?/g, "\n")
    .trim();
  const bursarNotes = truncateText(
    input.notes,
    AI_INTAKE_LIMITS.maxBursarNotesLength
  );

  if (file && pastedText) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Upload a document or paste a supply list, not both."
    );
  }
  if (!file && !pastedText) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Upload a document or paste a supply list first."
    );
  }
  if (file && file.size <= 0) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "The uploaded document is empty. Try another file."
    );
  }
  if (file && file.size > AI_INTAKE_LIMITS.maxFileBytes) {
    throw new ApiError(
      httpStatus.REQUEST_ENTITY_TOO_LARGE,
      "Document is too large. Upload an image or PDF up to 8 MB."
    );
  }

  const catalog = await loadIntakeCatalog();
  const mimeType = file ? normalizeIntakeMime(file.mimetype) : null;
  const sourceType = file
    ? mimeType === "application/pdf"
      ? "pdf"
      : "image"
    : "text";
  const sourceFileName = file ? sanitizeFileName(file.originalname) : null;
  const prompt = buildIntakeExtractionPrompt({
    schoolName: context.schoolName,
    schoolLocation: context.schoolLocation,
    campusNeeds: context.campusNeeds,
    catalogOptions: catalog.options,
    bursarNotes: bursarNotes || undefined,
    sourceType,
    sourceFileName,
    sourceText: pastedText,
  });

  const startedAt = Date.now();
  let structured;
  try {
    structured = await generateGeminiStructured({
      systemPrompt: INTAKE_SYSTEM_PROMPT,
      prompt,
      responseSchema: INTAKE_RESPONSE_SCHEMA,
      maxOutputTokens: AI_INTAKE_LIMITS.maxOutputTokens,
      ...(file
        ? {
            inlineDocument: {
              mimeType: mimeType || "image/jpeg",
              data: file.buffer.toString("base64"),
            },
          }
        : {}),
    });
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const code = error instanceof AiProviderError ? error.code : "AI_ERROR";
    void logAudit({
      actor: context.userId,
      actorRole: "bursar",
      action: "ai.intake.extract_failed",
      entityType: "AiIntakeDraft",
      entityId: null,
      metadata: { sourceType, code, latencyMs, model: config.gemini.model },
    });
    if (error instanceof AiProviderError) {
      const statusCode =
        error.statusCode >= 400 && error.statusCode < 600
          ? error.statusCode
          : httpStatus.BAD_GATEWAY;
      throw new ApiError(statusCode, error.message);
    }
    throw error;
  }

  const parsed = extractedDraftSchema.safeParse(structured.data);
  if (!parsed.success) {
    console.error(
      "[AI] Intake extraction did not match the expected schema:",
      parsed.error.issues.map((issue) => issue.path.join(".") || "root")
    );
    throw new ApiError(
      httpStatus.BAD_GATEWAY,
      "The document extraction came back in an unexpected format. Please try again."
    );
  }

  const extracted = parsed.data;
  const cleanedRawItems = extracted.items
    .map((item) => ({
      description: truncateText(
        item.description,
        AI_INTAKE_LIMITS.maxDescriptionLength
      ),
      quantity: clampQuantity(item.quantity),
      unit:
        truncateText(item.unit, AI_INTAKE_LIMITS.maxUnitLength) || "units",
      priority: item.priority,
      notes: truncateText(item.notes, AI_INTAKE_LIMITS.maxItemNotesLength),
      suggestedCatalogSlug: collapseWhitespace(
        item.suggestedCatalogSlug
      ).toLowerCase(),
    }))
    .filter((item) => item.description.length > 0);

  if (cleanedRawItems.length === 0) {
    throw new ApiError(
      httpStatus.UNPROCESSABLE_ENTITY,
      "No supply items could be read from that document. Try a clearer image, a text-based PDF, or paste the list as text."
    );
  }
  if (cleanedRawItems.length > AI_INTAKE_LIMITS.maxItems) {
    throw new ApiError(
      httpStatus.UNPROCESSABLE_ENTITY,
      `That document lists more than ${AI_INTAKE_LIMITS.maxItems} line items. Split it into smaller requests.`
    );
  }

  const draftItems: AiIntakeDraftItem[] = cleanedRawItems.map((item) => {
    const decision = resolveExtractedIntakeMatch(
      item.description,
      item.suggestedCatalogSlug,
      catalog
    );
    return buildIntakeDraftItem({
      id: randomUUID(),
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      priority: item.priority,
      notes: item.notes,
      decision,
      catalog,
    });
  });
  const totals = computeIntakeTotals(draftItems);

  const summary =
    truncateText(extracted.summary, 320) ||
    `Extracted ${draftItems.length} line item${
      draftItems.length === 1 ? "" : "s"
    } from the ${sourceType === "text" ? "pasted list" : "document"}.`;
  const title =
    truncateText(extracted.title, AI_INTAKE_LIMITS.maxTitleLength) ||
    `${context.schoolName} supply request`;
  const notes = truncateText(
    extracted.notes,
    AI_INTAKE_LIMITS.maxDraftNotesLength
  );
  const requestedBy = truncateText(
    extracted.requestedBy,
    AI_INTAKE_LIMITS.maxRequestedByLength
  );
  const neededBy = normalizeExtractedDate(extracted.neededBy);

  const created = await AiIntakeDraft.create({
    bursar: context.bursarId,
    school: context.schoolId,
    createdBy: context.userId,
    schoolName: context.schoolName,
    schoolSlug: context.schoolSlug,
    createdByName: context.bursarName,
    title,
    documentType: extracted.documentType,
    summary,
    requestedBy,
    neededBy,
    notes,
    status: "draft",
    source: {
      type: sourceType,
      fileName: sourceFileName,
      mimeType,
      sizeBytes: file ? file.size : null,
      previewText:
        sourceType === "text"
          ? truncateText(pastedText, AI_INTAKE_LIMITS.maxStoredPreviewLength)
          : null,
    },
    items: draftItems,
    totals,
  });
  const latencyMs = Date.now() - startedAt;

  void logAudit({
    actor: context.userId,
    actorRole: "bursar",
    action: "ai.intake.extracted",
    entityType: "AiIntakeDraft",
    entityId: String(created._id),
    metadata: {
      sourceType,
      documentType: extracted.documentType,
      itemCount: totals.itemCount,
      matchedItemCount: totals.matchedItemCount,
      needsReviewCount: totals.needsReviewCount,
      estimatedTotal: totals.estimatedTotal,
      totalTokens: structured.usage.totalTokens,
      latencyMs,
      model: config.gemini.model,
    },
  });

  return {
    draft: serializeIntakeDraft(created.toObject()),
    catalog: catalog.options,
  };
}

export async function updateBursarIntakeDraft(
  input: UpdateIntakeDraftInput
): Promise<AiIntakeDraftDto> {
  const context = await resolveBursarIntakeContext(input.user);
  const existing = (await AiIntakeDraft.findOne({
    _id: input.draftId,
    bursar: context.bursarId,
    school: context.schoolId,
  }).lean()) as any;
  if (!existing) {
    throw new ApiError(httpStatus.NOT_FOUND, "Intake draft not found");
  }
  if (existing.status === "approved") {
    throw new ApiError(
      httpStatus.CONFLICT,
      "This request has already been approved and can no longer be edited."
    );
  }

  const catalog = await loadIntakeCatalog();
  const existingById = new Map<string, any>();
  for (const item of Array.isArray(existing.items) ? existing.items : []) {
    if (item?.id) existingById.set(String(item.id), item);
  }

  const seenIds = new Set<string>();
  const nextItems: AiIntakeDraftItem[] = [];

  for (const rawItem of input.payload.items) {
    let itemId = rawItem.id?.trim() || randomUUID();
    while (!rawItem.id?.trim() && seenIds.has(itemId)) {
      itemId = randomUUID();
    }
    if (seenIds.has(itemId)) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        "Each line item must have a unique identifier."
      );
    }
    seenIds.add(itemId);

    const existingItem = existingById.get(itemId);
    const requestedSlug = rawItem.catalogSlug
      ? rawItem.catalogSlug.trim().toLowerCase()
      : null;
    let decision: IntakeMatchDecision;

    if (!requestedSlug) {
      decision = unmatchedIntakeDecision(
        "Choose a catalog product so this item can be approved."
      );
    } else {
      const entry = catalog.bySlug.get(requestedSlug);
      if (!entry) {
        throw new ApiError(
          httpStatus.BAD_REQUEST,
          `The selected catalog product "${requestedSlug}" is not in the active catalog anymore. Choose another product.`
        );
      }

      const previousSlug = String(existingItem?.catalogSlug || "")
        .trim()
        .toLowerCase();
      if (!existingItem) {
        decision = manualIntakeMatch(
          requestedSlug,
          catalog,
          "Catalog product selected manually."
        );
      } else if (previousSlug !== requestedSlug) {
        decision = manualIntakeMatch(
          requestedSlug,
          catalog,
          "Catalog product changed manually."
        );
      } else if (existingItem.needsReview) {
        decision = rawItem.matchConfirmed
          ? manualIntakeMatch(
              requestedSlug,
              catalog,
              "Catalog match confirmed by you."
            )
          : {
              catalogSlug: requestedSlug,
              matchConfidence: existingItem.matchConfidence || "medium",
              matchSource: existingItem.matchSource || "ai_catalog",
              needsReview: true,
              matchReason:
                existingItem.matchReason ||
                "Review this catalog match before approving.",
            };
      } else {
        decision = {
          catalogSlug: requestedSlug,
          matchConfidence: existingItem.matchConfidence || "high",
          matchSource: existingItem.matchSource || "manual",
          needsReview: false,
          matchReason:
            existingItem.matchReason || "Catalog match verified.",
        };
      }
    }

    const quantity = clampQuantity(rawItem.quantity);
    nextItems.push(
      buildIntakeDraftItem({
        id: itemId,
        description: truncateText(
          rawItem.description,
          AI_INTAKE_LIMITS.maxDescriptionLength
        ),
        quantity,
        unit:
          truncateText(rawItem.unit, AI_INTAKE_LIMITS.maxUnitLength) ||
          "units",
        priority: rawItem.priority,
        notes: truncateText(
          rawItem.notes,
          AI_INTAKE_LIMITS.maxItemNotesLength
        ),
        decision,
        catalog,
      })
    );
  }

  const totals = computeIntakeTotals(nextItems);
  const updates = {
    title: truncateText(
      input.payload.title,
      AI_INTAKE_LIMITS.maxTitleLength
    ),
    requestedBy: truncateText(
      input.payload.requestedBy,
      AI_INTAKE_LIMITS.maxRequestedByLength
    ),
    neededBy: normalizeExtractedDate(input.payload.neededBy),
    notes: truncateText(
      input.payload.notes,
      AI_INTAKE_LIMITS.maxDraftNotesLength
    ),
    items: nextItems,
    totals,
  };

  const updated = (await AiIntakeDraft.findOneAndUpdate(
    {
      _id: existing._id,
      bursar: context.bursarId,
      school: context.schoolId,
      status: "draft",
    },
    { $set: updates },
    { new: true, runValidators: true }
  ).lean()) as any;

  if (!updated) {
    const latest = (await AiIntakeDraft.findById(existing._id)
      .select("status")
      .lean()) as any;
    if (latest?.status === "approved") {
      throw new ApiError(
        httpStatus.CONFLICT,
        "This request has just been approved and can no longer be edited."
      );
    }
    throw new ApiError(httpStatus.NOT_FOUND, "Intake draft not found");
  }

  void logAudit({
    actor: context.userId,
    actorRole: "bursar",
    action: "ai.intake.updated",
    entityType: "AiIntakeDraft",
    entityId: String(updated._id),
    metadata: {
      itemCount: totals.itemCount,
      matchedItemCount: totals.matchedItemCount,
      needsReviewCount: totals.needsReviewCount,
      estimatedTotal: totals.estimatedTotal,
    },
  });

  return serializeIntakeDraft(updated);
}

export async function approveBursarIntakeDraft(input: {
  user: any;
  draftId: string;
}): Promise<AiIntakeDraftDto> {
  const context = await resolveBursarIntakeContext(input.user);
  const existing = (await AiIntakeDraft.findOne({
    _id: input.draftId,
    bursar: context.bursarId,
    school: context.schoolId,
  }).lean()) as any;
  if (!existing) {
    throw new ApiError(httpStatus.NOT_FOUND, "Intake draft not found");
  }
  if (existing.status === "approved") {
    throw new ApiError(
      httpStatus.CONFLICT,
      "This request has already been approved."
    );
  }

  const existingItems = Array.isArray(existing.items) ? existing.items : [];
  if (existingItems.length === 0) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Add at least one line item before approving."
    );
  }

  const catalog = await loadIntakeCatalog();
  const blockingCount = existingItems.filter((item: any) => {
    const slug = String(item?.catalogSlug || "")
      .trim()
      .toLowerCase();
    return !slug || item?.needsReview || !catalog.bySlug.has(slug);
  }).length;
  if (blockingCount > 0) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      blockingCount === 1
        ? "1 line item still needs a catalog match or confirmation before approval."
        : `${blockingCount} line items still need a catalog match or confirmation before approval.`
    );
  }

  const refreshedItems = existingItems.map((item: any) => {
    const slug = String(item.catalogSlug).trim().toLowerCase();
    const decision: IntakeMatchDecision = {
      catalogSlug: slug,
      matchConfidence: item.matchConfidence || "high",
      matchSource: item.matchSource || "manual",
      needsReview: false,
      matchReason: item.matchReason || "Catalog match verified.",
    };
    return buildIntakeDraftItem({
      id: String(item.id),
      description: String(item.description || ""),
      quantity: clampQuantity(item.quantity),
      unit: String(item.unit || "units"),
      priority: (item.priority || "medium") as AiIntakePriority,
      notes: String(item.notes || ""),
      decision,
      catalog,
    });
  });
  const totals = computeIntakeTotals(refreshedItems);
  const now = new Date();
  const reference = buildReference(now);

  const approved = (await AiIntakeDraft.findOneAndUpdate(
    {
      _id: existing._id,
      bursar: context.bursarId,
      school: context.schoolId,
      status: "draft",
    },
    {
      $set: {
        status: "approved",
        reference,
        items: refreshedItems,
        totals,
        approvedAt: now,
        approvedBy: context.userId,
        approvedByName: context.bursarName,
      },
    },
    { new: true, runValidators: true }
  ).lean()) as any;

  if (!approved) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "This request was already approved by another session."
    );
  }

  void logAudit({
    actor: context.userId,
    actorRole: "bursar",
    action: "ai.intake.approved",
    entityType: "AiIntakeDraft",
    entityId: String(approved._id),
    metadata: {
      reference,
      itemCount: totals.itemCount,
      matchedItemCount: totals.matchedItemCount,
      estimatedTotal: totals.estimatedTotal,
      schoolSlug: context.schoolSlug,
      model: config.gemini.model,
    },
  });

  return serializeIntakeDraft(approved);
}
