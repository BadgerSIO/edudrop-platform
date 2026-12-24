"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.approveBursarIntakeDraft = exports.updateBursarIntakeDraft = exports.extractBursarIntakeDraft = exports.getBursarIntakeDraft = exports.listBursarIntakeDrafts = exports.serializeIntakeDraft = void 0;
const path_1 = __importDefault(require("path"));
const crypto_1 = require("crypto");
const http_status_1 = __importDefault(require("http-status"));
const zod_1 = require("zod");
const config_1 = __importDefault(require("../../../config"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const bursar_model_1 = require("../bursar/bursar.model");
const school_model_1 = require("../school/school.model");
const schoolInfo_model_1 = require("../schoolInfo/schoolInfo.model");
const ai_intake_constants_1 = require("./ai.intake.constants");
const ai_intake_catalog_1 = require("./ai.intake.catalog");
const ai_intake_models_1 = require("./ai.intake.models");
const ai_intake_prompts_1 = require("./ai.intake.prompts");
const ai_intake_upload_1 = require("./ai.intake.upload");
const ai_provider_1 = require("./ai.provider");
const ai_service_1 = require("./ai.service");
const extractedItemSchema = zod_1.z.object({
    description: zod_1.z.string().catch(""),
    quantity: zod_1.z.coerce.number().catch(1),
    unit: zod_1.z.string().catch(""),
    priority: zod_1.z.enum(ai_intake_constants_1.AI_INTAKE_PRIORITIES).catch("medium"),
    notes: zod_1.z.string().catch(""),
    suggestedCatalogSlug: zod_1.z.string().catch(""),
});
const extractedDraftSchema = zod_1.z.object({
    documentType: zod_1.z.enum(ai_intake_constants_1.AI_INTAKE_DOCUMENT_TYPES).catch("other"),
    title: zod_1.z.string().catch(""),
    requestedBy: zod_1.z.string().catch(""),
    neededBy: zod_1.z.string().catch(""),
    summary: zod_1.z.string().catch(""),
    notes: zod_1.z.string().catch(""),
    items: zod_1.z.array(extractedItemSchema).catch([]),
});
function collapseWhitespace(value) {
    return String(value !== null && value !== void 0 ? value : "")
        .replace(/\s+/g, " ")
        .trim();
}
function truncateText(value, maxLength) {
    const normalized = collapseWhitespace(value);
    if (normalized.length <= maxLength)
        return normalized;
    return `${normalized.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}
function normalizeExtractedDate(value) {
    const raw = collapseWhitespace(value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw))
        return "";
    const parsed = new Date(`${raw}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== raw) {
        return "";
    }
    return raw;
}
function clampQuantity(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric))
        return 1;
    return Math.min(ai_intake_constants_1.AI_INTAKE_LIMITS.maxQuantity, Math.max(1, Math.round(numeric)));
}
function sanitizeFileName(value) {
    const base = path_1.default
        .basename(String(value || "").replace(/\\/g, "/"))
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim();
    if (!base)
        return null;
    return base.slice(0, ai_intake_constants_1.AI_INTAKE_LIMITS.maxFileNameLength);
}
function toIsoString(value) {
    if (!value)
        return "";
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime()))
        return "";
    return date.toISOString();
}
function buildReference(now) {
    const datePart = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}${String(now.getUTCDate()).padStart(2, "0")}`;
    const suffix = (0, crypto_1.randomBytes)(3).toString("hex").toUpperCase();
    return `INT-${datePart}-${suffix}`;
}
function resolveBursarIntakeContext(user) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b, _c, _d;
        if (!(user === null || user === void 0 ? void 0 : user._id) || user.role !== "bursar") {
            throw new ApiError_1.default(http_status_1.default.FORBIDDEN, "Forbidden: Intake Agent is available to bursar accounts only");
        }
        if (!user.bursar) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "No campus is linked to this bursar account.");
        }
        const bursar = (yield bursar_model_1.Bursar.findById(user.bursar)
            .select("name school")
            .lean());
        if (!bursar) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "No campus is linked to this bursar account.");
        }
        const schoolInfo = (yield schoolInfo_model_1.SchoolInfo.findOne({ bursar: bursar._id }).lean());
        if (!schoolInfo) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "No school profile is linked to this bursar account yet.");
        }
        const schoolId = String(schoolInfo.school || bursar.school || "");
        if (!schoolId) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "No campus is linked to this bursar account.");
        }
        const school = (yield school_model_1.School.findById(schoolId, {
            name: 1,
            slug: 1,
            address: 1,
        }).lean());
        const bursarName = collapseWhitespace([(_a = bursar.name) === null || _a === void 0 ? void 0 : _a.firstName, (_b = bursar.name) === null || _b === void 0 ? void 0 : _b.lastName].filter(Boolean).join(" ")) || "Campus Bursar";
        const city = collapseWhitespace((_c = school === null || school === void 0 ? void 0 : school.address) === null || _c === void 0 ? void 0 : _c.city);
        const state = collapseWhitespace((_d = school === null || school === void 0 ? void 0 : school.address) === null || _d === void 0 ? void 0 : _d.state);
        return {
            userId: String(user._id),
            bursarId: String(bursar._id),
            bursarName,
            schoolId,
            schoolName: collapseWhitespace(schoolInfo.schoolName || (school === null || school === void 0 ? void 0 : school.name)) ||
                "Partner school",
            schoolSlug: collapseWhitespace(schoolInfo.slug || (school === null || school === void 0 ? void 0 : school.slug)),
            schoolLocation: [city, state].filter(Boolean).join(", "),
            campusNeeds: Array.isArray(schoolInfo.campusNeeds)
                ? schoolInfo.campusNeeds
                : [],
        };
    });
}
function serializeIntakeItem(item) {
    const numericOrNull = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
    return {
        id: String((item === null || item === void 0 ? void 0 : item.id) || ""),
        description: String((item === null || item === void 0 ? void 0 : item.description) || ""),
        quantity: Number(item === null || item === void 0 ? void 0 : item.quantity) || 0,
        unit: String((item === null || item === void 0 ? void 0 : item.unit) || "units"),
        priority: ((item === null || item === void 0 ? void 0 : item.priority) || "medium"),
        notes: String((item === null || item === void 0 ? void 0 : item.notes) || ""),
        catalogSlug: (item === null || item === void 0 ? void 0 : item.catalogSlug) || null,
        productTitle: (item === null || item === void 0 ? void 0 : item.productTitle) || null,
        productImage: (item === null || item === void 0 ? void 0 : item.productImage) || null,
        category: (item === null || item === void 0 ? void 0 : item.category) || null,
        packagingType: (item === null || item === void 0 ? void 0 : item.packagingType) || null,
        quantityPerCase: numericOrNull(item === null || item === void 0 ? void 0 : item.quantityPerCase),
        unitPrice: numericOrNull(item === null || item === void 0 ? void 0 : item.unitPrice),
        lineTotal: numericOrNull(item === null || item === void 0 ? void 0 : item.lineTotal),
        matchConfidence: (item === null || item === void 0 ? void 0 : item.matchConfidence) || "none",
        matchSource: (item === null || item === void 0 ? void 0 : item.matchSource) || "unmatched",
        needsReview: Boolean(item === null || item === void 0 ? void 0 : item.needsReview),
        matchReason: (item === null || item === void 0 ? void 0 : item.matchReason) || null,
    };
}
function resolveTotals(doc, items) {
    const stored = doc === null || doc === void 0 ? void 0 : doc.totals;
    if (stored &&
        typeof stored.itemCount === "number" &&
        typeof stored.estimatedTotal === "number") {
        return {
            itemCount: stored.itemCount,
            matchedItemCount: stored.matchedItemCount || 0,
            needsReviewCount: stored.needsReviewCount || 0,
            unmatchedItemCount: stored.unmatchedItemCount || 0,
            totalQuantity: stored.totalQuantity || 0,
            estimatedTotal: stored.estimatedTotal || 0,
        };
    }
    return (0, ai_intake_catalog_1.computeIntakeTotals)(items);
}
function serializeIntakeDraft(doc) {
    var _a, _b, _c, _d, _e;
    const items = Array.isArray(doc === null || doc === void 0 ? void 0 : doc.items)
        ? doc.items.map(serializeIntakeItem)
        : [];
    return {
        id: String((doc === null || doc === void 0 ? void 0 : doc._id) || ""),
        title: String((doc === null || doc === void 0 ? void 0 : doc.title) || "Supply request draft"),
        documentType: (doc === null || doc === void 0 ? void 0 : doc.documentType) || "other",
        summary: String((doc === null || doc === void 0 ? void 0 : doc.summary) || ""),
        requestedBy: String((doc === null || doc === void 0 ? void 0 : doc.requestedBy) || ""),
        neededBy: String((doc === null || doc === void 0 ? void 0 : doc.neededBy) || ""),
        notes: String((doc === null || doc === void 0 ? void 0 : doc.notes) || ""),
        status: (doc === null || doc === void 0 ? void 0 : doc.status) === "approved" ? "approved" : "draft",
        reference: (doc === null || doc === void 0 ? void 0 : doc.reference) || null,
        source: {
            type: ((_a = doc === null || doc === void 0 ? void 0 : doc.source) === null || _a === void 0 ? void 0 : _a.type) || "text",
            fileName: ((_b = doc === null || doc === void 0 ? void 0 : doc.source) === null || _b === void 0 ? void 0 : _b.fileName) || null,
            mimeType: ((_c = doc === null || doc === void 0 ? void 0 : doc.source) === null || _c === void 0 ? void 0 : _c.mimeType) || null,
            sizeBytes: typeof ((_d = doc === null || doc === void 0 ? void 0 : doc.source) === null || _d === void 0 ? void 0 : _d.sizeBytes) === "number"
                ? doc.source.sizeBytes
                : null,
            previewText: ((_e = doc === null || doc === void 0 ? void 0 : doc.source) === null || _e === void 0 ? void 0 : _e.previewText) || null,
        },
        school: {
            id: String((doc === null || doc === void 0 ? void 0 : doc.school) || ""),
            name: String((doc === null || doc === void 0 ? void 0 : doc.schoolName) || "Partner school"),
            slug: String((doc === null || doc === void 0 ? void 0 : doc.schoolSlug) || ""),
        },
        items,
        totals: resolveTotals(doc, items),
        createdByName: (doc === null || doc === void 0 ? void 0 : doc.createdByName) || null,
        approvedByName: (doc === null || doc === void 0 ? void 0 : doc.approvedByName) || null,
        approvedAt: (doc === null || doc === void 0 ? void 0 : doc.approvedAt) ? toIsoString(doc.approvedAt) : null,
        createdAt: toIsoString(doc === null || doc === void 0 ? void 0 : doc.createdAt),
        updatedAt: toIsoString(doc === null || doc === void 0 ? void 0 : doc.updatedAt),
    };
}
exports.serializeIntakeDraft = serializeIntakeDraft;
function serializeIntakeSummary(doc) {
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
function listBursarIntakeDrafts(user) {
    return __awaiter(this, void 0, void 0, function* () {
        const context = yield resolveBursarIntakeContext(user);
        const [docs, catalog] = yield Promise.all([
            ai_intake_models_1.AiIntakeDraft.find({
                bursar: context.bursarId,
                school: context.schoolId,
            })
                .sort({ updatedAt: -1 })
                .limit(ai_intake_constants_1.AI_INTAKE_LIMITS.maxListedDrafts)
                .lean(),
            (0, ai_intake_catalog_1.loadIntakeCatalog)(),
        ]);
        return {
            drafts: docs.map(serializeIntakeSummary),
            catalog: catalog.options,
        };
    });
}
exports.listBursarIntakeDrafts = listBursarIntakeDrafts;
function getBursarIntakeDraft(input) {
    return __awaiter(this, void 0, void 0, function* () {
        const context = yield resolveBursarIntakeContext(input.user);
        const draft = (yield ai_intake_models_1.AiIntakeDraft.findOne({
            _id: input.draftId,
            bursar: context.bursarId,
            school: context.schoolId,
        }).lean());
        if (!draft) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "Intake draft not found");
        }
        return serializeIntakeDraft(draft);
    });
}
exports.getBursarIntakeDraft = getBursarIntakeDraft;
function extractBursarIntakeDraft(input) {
    return __awaiter(this, void 0, void 0, function* () {
        const context = yield resolveBursarIntakeContext(input.user);
        if (!(0, ai_provider_1.isAiConfigured)()) {
            throw new ApiError_1.default(http_status_1.default.SERVICE_UNAVAILABLE, "Intake Agent is not configured on this server. Add GEMINI_API_KEY to the backend environment to enable it.");
        }
        const file = input.file;
        const pastedText = String(input.text || "")
            .replace(/\r\n?/g, "\n")
            .trim();
        const bursarNotes = truncateText(input.notes, ai_intake_constants_1.AI_INTAKE_LIMITS.maxBursarNotesLength);
        if (file && pastedText) {
            throw new ApiError_1.default(http_status_1.default.BAD_REQUEST, "Upload a document or paste a supply list, not both.");
        }
        if (!file && !pastedText) {
            throw new ApiError_1.default(http_status_1.default.BAD_REQUEST, "Upload a document or paste a supply list first.");
        }
        if (file && file.size <= 0) {
            throw new ApiError_1.default(http_status_1.default.BAD_REQUEST, "The uploaded document is empty. Try another file.");
        }
        if (file && file.size > ai_intake_constants_1.AI_INTAKE_LIMITS.maxFileBytes) {
            throw new ApiError_1.default(http_status_1.default.REQUEST_ENTITY_TOO_LARGE, "Document is too large. Upload an image or PDF up to 8 MB.");
        }
        const catalog = yield (0, ai_intake_catalog_1.loadIntakeCatalog)();
        const mimeType = file ? (0, ai_intake_upload_1.normalizeIntakeMime)(file.mimetype) : null;
        const sourceType = file
            ? mimeType === "application/pdf"
                ? "pdf"
                : "image"
            : "text";
        const sourceFileName = file ? sanitizeFileName(file.originalname) : null;
        const prompt = (0, ai_intake_prompts_1.buildIntakeExtractionPrompt)({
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
            structured = yield (0, ai_provider_1.generateGeminiStructured)(Object.assign({ systemPrompt: ai_intake_prompts_1.INTAKE_SYSTEM_PROMPT, prompt, responseSchema: ai_intake_prompts_1.INTAKE_RESPONSE_SCHEMA, maxOutputTokens: ai_intake_constants_1.AI_INTAKE_LIMITS.maxOutputTokens }, (file
                ? {
                    inlineDocument: {
                        mimeType: mimeType || "image/jpeg",
                        data: file.buffer.toString("base64"),
                    },
                }
                : {})));
        }
        catch (error) {
            const latencyMs = Date.now() - startedAt;
            const code = error instanceof ai_provider_1.AiProviderError ? error.code : "AI_ERROR";
            void (0, ai_service_1.logAudit)({
                actor: context.userId,
                actorRole: "bursar",
                action: "ai.intake.extract_failed",
                entityType: "AiIntakeDraft",
                entityId: null,
                metadata: { sourceType, code, latencyMs, model: config_1.default.gemini.model },
            });
            if (error instanceof ai_provider_1.AiProviderError) {
                const statusCode = error.statusCode >= 400 && error.statusCode < 600
                    ? error.statusCode
                    : http_status_1.default.BAD_GATEWAY;
                throw new ApiError_1.default(statusCode, error.message);
            }
            throw error;
        }
        const parsed = extractedDraftSchema.safeParse(structured.data);
        if (!parsed.success) {
            console.error("[AI] Intake extraction did not match the expected schema:", parsed.error.issues.map((issue) => issue.path.join(".") || "root"));
            throw new ApiError_1.default(http_status_1.default.BAD_GATEWAY, "The document extraction came back in an unexpected format. Please try again.");
        }
        const extracted = parsed.data;
        const cleanedRawItems = extracted.items
            .map((item) => ({
            description: truncateText(item.description, ai_intake_constants_1.AI_INTAKE_LIMITS.maxDescriptionLength),
            quantity: clampQuantity(item.quantity),
            unit: truncateText(item.unit, ai_intake_constants_1.AI_INTAKE_LIMITS.maxUnitLength) || "units",
            priority: item.priority,
            notes: truncateText(item.notes, ai_intake_constants_1.AI_INTAKE_LIMITS.maxItemNotesLength),
            suggestedCatalogSlug: collapseWhitespace(item.suggestedCatalogSlug).toLowerCase(),
        }))
            .filter((item) => item.description.length > 0);
        if (cleanedRawItems.length === 0) {
            throw new ApiError_1.default(http_status_1.default.UNPROCESSABLE_ENTITY, "No supply items could be read from that document. Try a clearer image, a text-based PDF, or paste the list as text.");
        }
        if (cleanedRawItems.length > ai_intake_constants_1.AI_INTAKE_LIMITS.maxItems) {
            throw new ApiError_1.default(http_status_1.default.UNPROCESSABLE_ENTITY, `That document lists more than ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxItems} line items. Split it into smaller requests.`);
        }
        const draftItems = cleanedRawItems.map((item) => {
            const decision = (0, ai_intake_catalog_1.resolveExtractedIntakeMatch)(item.description, item.suggestedCatalogSlug, catalog);
            return (0, ai_intake_catalog_1.buildIntakeDraftItem)({
                id: (0, crypto_1.randomUUID)(),
                description: item.description,
                quantity: item.quantity,
                unit: item.unit,
                priority: item.priority,
                notes: item.notes,
                decision,
                catalog,
            });
        });
        const totals = (0, ai_intake_catalog_1.computeIntakeTotals)(draftItems);
        const summary = truncateText(extracted.summary, 320) ||
            `Extracted ${draftItems.length} line item${draftItems.length === 1 ? "" : "s"} from the ${sourceType === "text" ? "pasted list" : "document"}.`;
        const title = truncateText(extracted.title, ai_intake_constants_1.AI_INTAKE_LIMITS.maxTitleLength) ||
            `${context.schoolName} supply request`;
        const notes = truncateText(extracted.notes, ai_intake_constants_1.AI_INTAKE_LIMITS.maxDraftNotesLength);
        const requestedBy = truncateText(extracted.requestedBy, ai_intake_constants_1.AI_INTAKE_LIMITS.maxRequestedByLength);
        const neededBy = normalizeExtractedDate(extracted.neededBy);
        const created = yield ai_intake_models_1.AiIntakeDraft.create({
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
                previewText: sourceType === "text"
                    ? truncateText(pastedText, ai_intake_constants_1.AI_INTAKE_LIMITS.maxStoredPreviewLength)
                    : null,
            },
            items: draftItems,
            totals,
        });
        const latencyMs = Date.now() - startedAt;
        void (0, ai_service_1.logAudit)({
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
                model: config_1.default.gemini.model,
            },
        });
        return {
            draft: serializeIntakeDraft(created.toObject()),
            catalog: catalog.options,
        };
    });
}
exports.extractBursarIntakeDraft = extractBursarIntakeDraft;
function updateBursarIntakeDraft(input) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b;
        const context = yield resolveBursarIntakeContext(input.user);
        const existing = (yield ai_intake_models_1.AiIntakeDraft.findOne({
            _id: input.draftId,
            bursar: context.bursarId,
            school: context.schoolId,
        }).lean());
        if (!existing) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "Intake draft not found");
        }
        if (existing.status === "approved") {
            throw new ApiError_1.default(http_status_1.default.CONFLICT, "This request has already been approved and can no longer be edited.");
        }
        const catalog = yield (0, ai_intake_catalog_1.loadIntakeCatalog)();
        const existingById = new Map();
        for (const item of Array.isArray(existing.items) ? existing.items : []) {
            if (item === null || item === void 0 ? void 0 : item.id)
                existingById.set(String(item.id), item);
        }
        const seenIds = new Set();
        const nextItems = [];
        for (const rawItem of input.payload.items) {
            let itemId = ((_a = rawItem.id) === null || _a === void 0 ? void 0 : _a.trim()) || (0, crypto_1.randomUUID)();
            while (!((_b = rawItem.id) === null || _b === void 0 ? void 0 : _b.trim()) && seenIds.has(itemId)) {
                itemId = (0, crypto_1.randomUUID)();
            }
            if (seenIds.has(itemId)) {
                throw new ApiError_1.default(http_status_1.default.BAD_REQUEST, "Each line item must have a unique identifier.");
            }
            seenIds.add(itemId);
            const existingItem = existingById.get(itemId);
            const requestedSlug = rawItem.catalogSlug
                ? rawItem.catalogSlug.trim().toLowerCase()
                : null;
            let decision;
            if (!requestedSlug) {
                decision = (0, ai_intake_catalog_1.unmatchedIntakeDecision)("Choose a catalog product so this item can be approved.");
            }
            else {
                const entry = catalog.bySlug.get(requestedSlug);
                if (!entry) {
                    throw new ApiError_1.default(http_status_1.default.BAD_REQUEST, `The selected catalog product "${requestedSlug}" is not in the active catalog anymore. Choose another product.`);
                }
                const previousSlug = String((existingItem === null || existingItem === void 0 ? void 0 : existingItem.catalogSlug) || "")
                    .trim()
                    .toLowerCase();
                if (!existingItem) {
                    decision = (0, ai_intake_catalog_1.manualIntakeMatch)(requestedSlug, catalog, "Catalog product selected manually.");
                }
                else if (previousSlug !== requestedSlug) {
                    decision = (0, ai_intake_catalog_1.manualIntakeMatch)(requestedSlug, catalog, "Catalog product changed manually.");
                }
                else if (existingItem.needsReview) {
                    decision = rawItem.matchConfirmed
                        ? (0, ai_intake_catalog_1.manualIntakeMatch)(requestedSlug, catalog, "Catalog match confirmed by you.")
                        : {
                            catalogSlug: requestedSlug,
                            matchConfidence: existingItem.matchConfidence || "medium",
                            matchSource: existingItem.matchSource || "ai_catalog",
                            needsReview: true,
                            matchReason: existingItem.matchReason ||
                                "Review this catalog match before approving.",
                        };
                }
                else {
                    decision = {
                        catalogSlug: requestedSlug,
                        matchConfidence: existingItem.matchConfidence || "high",
                        matchSource: existingItem.matchSource || "manual",
                        needsReview: false,
                        matchReason: existingItem.matchReason || "Catalog match verified.",
                    };
                }
            }
            const quantity = clampQuantity(rawItem.quantity);
            nextItems.push((0, ai_intake_catalog_1.buildIntakeDraftItem)({
                id: itemId,
                description: truncateText(rawItem.description, ai_intake_constants_1.AI_INTAKE_LIMITS.maxDescriptionLength),
                quantity,
                unit: truncateText(rawItem.unit, ai_intake_constants_1.AI_INTAKE_LIMITS.maxUnitLength) ||
                    "units",
                priority: rawItem.priority,
                notes: truncateText(rawItem.notes, ai_intake_constants_1.AI_INTAKE_LIMITS.maxItemNotesLength),
                decision,
                catalog,
            }));
        }
        const totals = (0, ai_intake_catalog_1.computeIntakeTotals)(nextItems);
        const updates = {
            title: truncateText(input.payload.title, ai_intake_constants_1.AI_INTAKE_LIMITS.maxTitleLength),
            requestedBy: truncateText(input.payload.requestedBy, ai_intake_constants_1.AI_INTAKE_LIMITS.maxRequestedByLength),
            neededBy: normalizeExtractedDate(input.payload.neededBy),
            notes: truncateText(input.payload.notes, ai_intake_constants_1.AI_INTAKE_LIMITS.maxDraftNotesLength),
            items: nextItems,
            totals,
        };
        const updated = (yield ai_intake_models_1.AiIntakeDraft.findOneAndUpdate({
            _id: existing._id,
            bursar: context.bursarId,
            school: context.schoolId,
            status: "draft",
        }, { $set: updates }, { new: true, runValidators: true }).lean());
        if (!updated) {
            const latest = (yield ai_intake_models_1.AiIntakeDraft.findById(existing._id)
                .select("status")
                .lean());
            if ((latest === null || latest === void 0 ? void 0 : latest.status) === "approved") {
                throw new ApiError_1.default(http_status_1.default.CONFLICT, "This request has just been approved and can no longer be edited.");
            }
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "Intake draft not found");
        }
        void (0, ai_service_1.logAudit)({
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
    });
}
exports.updateBursarIntakeDraft = updateBursarIntakeDraft;
function approveBursarIntakeDraft(input) {
    return __awaiter(this, void 0, void 0, function* () {
        const context = yield resolveBursarIntakeContext(input.user);
        const existing = (yield ai_intake_models_1.AiIntakeDraft.findOne({
            _id: input.draftId,
            bursar: context.bursarId,
            school: context.schoolId,
        }).lean());
        if (!existing) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "Intake draft not found");
        }
        if (existing.status === "approved") {
            throw new ApiError_1.default(http_status_1.default.CONFLICT, "This request has already been approved.");
        }
        const existingItems = Array.isArray(existing.items) ? existing.items : [];
        if (existingItems.length === 0) {
            throw new ApiError_1.default(http_status_1.default.BAD_REQUEST, "Add at least one line item before approving.");
        }
        const catalog = yield (0, ai_intake_catalog_1.loadIntakeCatalog)();
        const blockingCount = existingItems.filter((item) => {
            const slug = String((item === null || item === void 0 ? void 0 : item.catalogSlug) || "")
                .trim()
                .toLowerCase();
            return !slug || (item === null || item === void 0 ? void 0 : item.needsReview) || !catalog.bySlug.has(slug);
        }).length;
        if (blockingCount > 0) {
            throw new ApiError_1.default(http_status_1.default.BAD_REQUEST, blockingCount === 1
                ? "1 line item still needs a catalog match or confirmation before approval."
                : `${blockingCount} line items still need a catalog match or confirmation before approval.`);
        }
        const refreshedItems = existingItems.map((item) => {
            const slug = String(item.catalogSlug).trim().toLowerCase();
            const decision = {
                catalogSlug: slug,
                matchConfidence: item.matchConfidence || "high",
                matchSource: item.matchSource || "manual",
                needsReview: false,
                matchReason: item.matchReason || "Catalog match verified.",
            };
            return (0, ai_intake_catalog_1.buildIntakeDraftItem)({
                id: String(item.id),
                description: String(item.description || ""),
                quantity: clampQuantity(item.quantity),
                unit: String(item.unit || "units"),
                priority: (item.priority || "medium"),
                notes: String(item.notes || ""),
                decision,
                catalog,
            });
        });
        const totals = (0, ai_intake_catalog_1.computeIntakeTotals)(refreshedItems);
        const now = new Date();
        const reference = buildReference(now);
        const approved = (yield ai_intake_models_1.AiIntakeDraft.findOneAndUpdate({
            _id: existing._id,
            bursar: context.bursarId,
            school: context.schoolId,
            status: "draft",
        }, {
            $set: {
                status: "approved",
                reference,
                items: refreshedItems,
                totals,
                approvedAt: now,
                approvedBy: context.userId,
                approvedByName: context.bursarName,
            },
        }, { new: true, runValidators: true }).lean());
        if (!approved) {
            throw new ApiError_1.default(http_status_1.default.CONFLICT, "This request was already approved by another session.");
        }
        void (0, ai_service_1.logAudit)({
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
                model: config_1.default.gemini.model,
            },
        });
        return serializeIntakeDraft(approved);
    });
}
exports.approveBursarIntakeDraft = approveBursarIntakeDraft;
