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
Object.defineProperty(exports, "__esModule", { value: true });
exports.catalogForPrompt = exports.computeIntakeTotals = exports.buildIntakeDraftItem = exports.resolveExtractedIntakeMatch = exports.manualIntakeMatch = exports.unmatchedIntakeDecision = exports.loadIntakeCatalog = exports.formatIntakePrice = exports.intakeUnitLabel = void 0;
const category_model_1 = require("../category/category.model");
const product_model_1 = require("../product/product.model");
const ai_intake_constants_1 = require("./ai.intake.constants");
const STOP_WORDS = new Set([
    "a",
    "all",
    "an",
    "and",
    "any",
    "are",
    "at",
    "be",
    "by",
    "campus",
    "can",
    "classroom",
    "could",
    "each",
    "extra",
    "for",
    "from",
    "get",
    "in",
    "is",
    "item",
    "items",
    "more",
    "need",
    "needed",
    "needs",
    "new",
    "of",
    "on",
    "or",
    "order",
    "our",
    "please",
    "plus",
    "request",
    "requested",
    "school",
    "should",
    "some",
    "student",
    "students",
    "supplies",
    "supply",
    "teacher",
    "teachers",
    "the",
    "to",
    "us",
    "we",
    "with",
    "would",
]);
const PHRASE_SYNONYMS = [
    [/\bwater\s*coolers?\b/g, "water dispenser"],
    [/\bwater\s*fountains?\b/g, "water dispenser"],
    [/\bhand\s*sanitizers?\b/g, "surface sanitizer"],
    [/\bdisinfectants?\b/g, "surface sanitizer"],
    [/\bdisinfecting\s+wipes?\b/g, "surface sanitizer"],
    [/\bpaper\s*towels?\b/g, "paper towel"],
    [/\b(?:copy|printer)\s+paper\b/g, "printing paper"],
    [/\b(?:spring|bottled|drinking)\s+water\b/g, "spring water"],
    [/\bpaper\s+(?:cone\s+)?cups?\b/g, "cone cups"],
    [/\b(?:water|classroom)\s+jugs?\b/g, "water jug"],
    [/\bwater\s+bottles?\b/g, "water bottle"],
];
function roundMoney(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}
function formatCurrency(value) {
    const numeric = Number(value) || 0;
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(numeric);
}
function effectivePrice(product) {
    const price = Number((product === null || product === void 0 ? void 0 : product.price) || 0);
    const salePrice = Number(product === null || product === void 0 ? void 0 : product.salePrice);
    if ((product === null || product === void 0 ? void 0 : product.sale) && Number.isFinite(salePrice) && salePrice > 0) {
        return roundMoney(salePrice);
    }
    return roundMoney(price);
}
function isProductActive(product) {
    if (!product || product.isDeleted === true)
        return false;
    if (product.active === false)
        return false;
    const status = product.status;
    if (status && status !== "active")
        return false;
    return true;
}
function intakeUnitLabel(packagingType) {
    return packagingType === "Single" ? "item" : "case";
}
exports.intakeUnitLabel = intakeUnitLabel;
function formatIntakePrice(price, packagingType) {
    return `${formatCurrency(price)} / ${intakeUnitLabel(packagingType)}`;
}
exports.formatIntakePrice = formatIntakePrice;
function normalizePhrase(value) {
    return String(value || "")
        .toLowerCase()
        .replace(/&/g, " and ")
        .replace(/['’]/g, "")
        .replace(/[^a-z0-9.]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}
function singularizeToken(token) {
    if (token.length <= 3)
        return token;
    if (token.endsWith("ies") && token.length > 4) {
        return `${token.slice(0, -3)}y`;
    }
    if (/(?:xes|zes|ches|shes|sses)$/.test(token)) {
        return token.slice(0, -2);
    }
    if (token.endsWith("s") && !token.endsWith("ss")) {
        return token.slice(0, -1);
    }
    return token;
}
function expandTokenSet(text) {
    let phrase = normalizePhrase(text);
    for (const [pattern, replacement] of PHRASE_SYNONYMS) {
        phrase = phrase.replace(pattern, replacement);
    }
    phrase = phrase
        .replace(/(\d)([a-z])/g, "$1 $2")
        .replace(/([a-z])(\d)/g, "$1 $2");
    const tokens = phrase.match(/[a-z0-9]+(?:\.[0-9]+)?/g) || [];
    const result = new Set();
    for (const rawToken of tokens) {
        const token = singularizeToken(rawToken);
        if (!token || STOP_WORDS.has(token))
            continue;
        result.add(token);
    }
    return result;
}
function scoreTitleMatch(queryTokens, queryNormalized, entry) {
    if (queryTokens.size === 0 || entry.titleTokens.size === 0)
        return 0;
    let overlap = 0;
    for (const token of queryTokens) {
        if (entry.titleTokens.has(token))
            overlap += 1;
    }
    if (overlap === 0)
        return 0;
    const dice = (2 * overlap) / (queryTokens.size + entry.titleTokens.size);
    const coverage = overlap / queryTokens.size;
    let score = 0.55 * dice + 0.45 * coverage;
    if (queryNormalized.length >= 4 &&
        entry.normalizedTitle.includes(queryNormalized)) {
        score += 0.12;
    }
    else if (entry.normalizedTitle.length >= 4 &&
        queryNormalized.includes(entry.normalizedTitle)) {
        score += 0.12;
    }
    return Math.min(1, Math.max(0, score));
}
function loadIntakeCatalog() {
    return __awaiter(this, void 0, void 0, function* () {
        const [products, categories] = yield Promise.all([
            product_model_1.Product.find({ isDeleted: { $ne: true } })
                .sort({ title: 1 })
                .lean(),
            category_model_1.Category.find({}, { title: 1 }).lean(),
        ]);
        const categoryTitles = new Map();
        for (const category of categories) {
            if (category === null || category === void 0 ? void 0 : category._id) {
                categoryTitles.set(String(category._id), category.title || "");
            }
        }
        const entries = [];
        const bySlug = new Map();
        for (const product of products) {
            if (!isProductActive(product))
                continue;
            const slug = String(product.slug || "").trim().toLowerCase();
            const title = String(product.title || "").trim();
            const price = effectivePrice(product);
            if (!slug || !title || !Number.isFinite(price) || price < 0)
                continue;
            if (bySlug.has(slug))
                continue;
            const packagingType = String(product.packagingType || "Case");
            const quantityPerCaseValue = Number(product.quantityPerCase);
            const quantityPerCase = Number.isFinite(quantityPerCaseValue) && quantityPerCaseValue > 0
                ? Math.trunc(quantityPerCaseValue)
                : null;
            const option = {
                slug,
                title,
                price,
                priceLabel: formatIntakePrice(price, packagingType),
                category: categoryTitles.get(String(product.category || "")) || "Catalog",
                packagingType,
                quantityPerCase,
                productImage: typeof product.productImage === "string" && product.productImage.trim()
                    ? product.productImage
                    : null,
            };
            const entry = {
                option,
                normalizedTitle: normalizePhrase(title),
                titleTokens: expandTokenSet(title),
            };
            entries.push(entry);
            bySlug.set(slug, entry);
        }
        return {
            entries,
            bySlug,
            options: entries.map((entry) => entry.option),
        };
    });
}
exports.loadIntakeCatalog = loadIntakeCatalog;
function unmatchedIntakeDecision(reason = "No catalog product selected yet. Choose one to continue.") {
    return {
        catalogSlug: null,
        matchConfidence: "none",
        matchSource: "unmatched",
        needsReview: true,
        matchReason: reason,
    };
}
exports.unmatchedIntakeDecision = unmatchedIntakeDecision;
function manualIntakeMatch(catalogSlug, catalog, reason = "Catalog product selected manually.") {
    const slug = String(catalogSlug || "").trim().toLowerCase();
    const entry = slug ? catalog.bySlug.get(slug) : null;
    if (!entry)
        return unmatchedIntakeDecision();
    return {
        catalogSlug: entry.option.slug,
        matchConfidence: "high",
        matchSource: "manual",
        needsReview: false,
        matchReason: reason,
    };
}
exports.manualIntakeMatch = manualIntakeMatch;
function resolveExtractedIntakeMatch(description, suggestedSlug, catalog) {
    const queryTokens = expandTokenSet(description);
    const queryNormalized = normalizePhrase(description);
    const cleanedSuggestedSlug = String(suggestedSlug || "")
        .trim()
        .toLowerCase();
    const suggested = cleanedSuggestedSlug
        ? catalog.bySlug.get(cleanedSuggestedSlug)
        : undefined;
    if (suggested) {
        const score = scoreTitleMatch(queryTokens, queryNormalized, suggested);
        const percent = Math.round(score * 100);
        if (score >= 0.28) {
            return {
                catalogSlug: suggested.option.slug,
                matchConfidence: "high",
                matchSource: "ai_catalog",
                needsReview: false,
                matchReason: `AI matched this active catalog product (${percent}% title fit).`,
            };
        }
        return {
            catalogSlug: suggested.option.slug,
            matchConfidence: "medium",
            matchSource: "ai_catalog",
            needsReview: true,
            matchReason: score > 0
                ? `AI suggested this catalog product with limited wording overlap (${percent}%). Confirm or change it.`
                : "AI suggested this catalog product, but the wording differs. Confirm or change it.",
        };
    }
    if (queryTokens.size === 0 || catalog.entries.length === 0) {
        return unmatchedIntakeDecision("No catalog product matched confidently. Choose one to continue.");
    }
    let bestEntry = null;
    let bestScore = 0;
    for (const entry of catalog.entries) {
        const score = scoreTitleMatch(queryTokens, queryNormalized, entry);
        if (score > bestScore ||
            (score === bestScore &&
                bestEntry &&
                entry.titleTokens.size < bestEntry.titleTokens.size)) {
            bestScore = score;
            bestEntry = entry;
        }
    }
    const percent = Math.round(bestScore * 100);
    if (bestEntry && bestScore >= 0.6) {
        return {
            catalogSlug: bestEntry.option.slug,
            matchConfidence: "high",
            matchSource: "catalog_fallback",
            needsReview: false,
            matchReason: `Matched to the active catalog (${percent}% title fit).`,
        };
    }
    if (bestEntry && bestScore >= 0.34) {
        return {
            catalogSlug: bestEntry.option.slug,
            matchConfidence: "medium",
            matchSource: "catalog_fallback",
            needsReview: true,
            matchReason: `Possible catalog match (${percent}% title fit). Confirm or change it.`,
        };
    }
    return unmatchedIntakeDecision("No catalog product matched confidently. Choose one to continue.");
}
exports.resolveExtractedIntakeMatch = resolveExtractedIntakeMatch;
function buildIntakeDraftItem(input) {
    const { decision, catalog } = input;
    const entry = decision.catalogSlug
        ? catalog.bySlug.get(decision.catalogSlug)
        : undefined;
    const base = {
        id: input.id,
        description: input.description,
        quantity: input.quantity,
        unit: input.unit || "units",
        priority: input.priority,
        notes: input.notes || "",
    };
    if (!entry) {
        const unmatched = unmatchedIntakeDecision(decision.matchReason ||
            "No catalog product matched confidently. Choose one to continue.");
        return Object.assign(Object.assign({}, base), { catalogSlug: null, productTitle: null, productImage: null, category: null, packagingType: null, quantityPerCase: null, unitPrice: null, lineTotal: null, matchConfidence: unmatched.matchConfidence, matchSource: unmatched.matchSource, needsReview: unmatched.needsReview, matchReason: unmatched.matchReason });
    }
    const option = entry.option;
    const quantity = Math.max(1, Math.min(ai_intake_constants_1.AI_INTAKE_LIMITS.maxQuantity, input.quantity));
    return Object.assign(Object.assign({}, base), { quantity, catalogSlug: option.slug, productTitle: option.title, productImage: option.productImage, category: option.category, packagingType: option.packagingType, quantityPerCase: option.quantityPerCase, unitPrice: option.price, lineTotal: roundMoney(option.price * quantity), matchConfidence: decision.matchConfidence, matchSource: decision.matchSource, needsReview: decision.needsReview, matchReason: decision.matchReason });
}
exports.buildIntakeDraftItem = buildIntakeDraftItem;
function computeIntakeTotals(items) {
    let matchedItemCount = 0;
    let needsReviewCount = 0;
    let unmatchedItemCount = 0;
    let totalQuantity = 0;
    let estimatedTotal = 0;
    for (const item of items) {
        totalQuantity += Number(item.quantity) || 0;
        if (item.needsReview)
            needsReviewCount += 1;
        const matched = Boolean(item.catalogSlug) &&
            typeof item.unitPrice === "number" &&
            Number.isFinite(item.unitPrice);
        if (matched) {
            matchedItemCount += 1;
            const quantity = Number(item.quantity) || 0;
            estimatedTotal +=
                typeof item.lineTotal === "number" && Number.isFinite(item.lineTotal)
                    ? item.lineTotal
                    : item.unitPrice * quantity;
        }
        else {
            unmatchedItemCount += 1;
        }
    }
    return {
        itemCount: items.length,
        matchedItemCount,
        needsReviewCount,
        unmatchedItemCount,
        totalQuantity,
        estimatedTotal: roundMoney(estimatedTotal),
    };
}
exports.computeIntakeTotals = computeIntakeTotals;
function catalogForPrompt(options) {
    if (options.length === 0)
        return "(No active catalog products are available.)";
    return options
        .map((option) => {
        const caseInfo = option.packagingType === "Case" && option.quantityPerCase
            ? `, ${option.quantityPerCase} per case`
            : "";
        return `- ${option.slug} | ${option.title} | ${option.priceLabel} | ${option.category}${caseInfo}`;
    })
        .join("\n");
}
exports.catalogForPrompt = catalogForPrompt;
