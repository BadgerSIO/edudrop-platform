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
exports.executePublicChatTool = exports.PUBLIC_CHAT_TOOL_DEFINITIONS = void 0;
const publicChat_constants_1 = require("./publicChat.constants");
const publicChat_knowledge_1 = require("./publicChat.knowledge");
const publicChat_validation_1 = require("./publicChat.validation");
const product_model_1 = require("../product/product.model");
const category_model_1 = require("../category/category.model");
const school_model_1 = require("../school/school.model");
const schoolInfo_model_1 = require("../schoolInfo/schoolInfo.model");
exports.PUBLIC_CHAT_TOOL_DEFINITIONS = [
    {
        name: publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchProducts,
        description: "Search active products in the public EduDrop catalog. Returns product slugs, titles, effective prices, packaging, and short descriptions. Use exact slugs from the results when recommending products.",
        input_schema: {
            type: "object",
            properties: {
                query: {
                    type: "string",
                    description: "Optional keyword such as water dispenser, spring water, sanitizer, or paper towels.",
                },
                limit: {
                    type: "integer",
                    minimum: 1,
                    maximum: 8,
                    description: "Maximum products to return (default 4).",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchSchools,
        description: "Search active verified EduDrop partner schools by name, city, state, or keyword. Returns exact school slugs, locations, short descriptions, and unmet campus need counts.",
        input_schema: {
            type: "object",
            properties: {
                query: {
                    type: "string",
                    description: "Optional keyword matched against school name, city, state, and short description.",
                },
                limit: {
                    type: "integer",
                    minimum: 1,
                    maximum: 8,
                    description: "Maximum schools to return (default 4).",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchUnmetNeeds,
        description: "Find open campus needs where fulfilled quantity is below target quantity. Optionally filter by school slug, keyword, or priority. Returns exact school slugs, product slugs, quantities, and progress.",
        input_schema: {
            type: "object",
            properties: {
                schoolSlug: {
                    type: "string",
                    description: "Optional exact school slug from search_schools.",
                },
                query: {
                    type: "string",
                    description: "Optional item or product keyword.",
                },
                priority: {
                    type: "string",
                    enum: ["high", "medium", "low"],
                    description: "Optional priority filter.",
                },
                limit: {
                    type: "integer",
                    minimum: 1,
                    maximum: 8,
                    description: "Maximum unmet needs to return (default 4).",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.getSchoolDetails,
        description: "Get details for one active partner school by its exact slug: location, short description, stats, achievements, and campus needs with progress.",
        input_schema: {
            type: "object",
            properties: {
                slug: {
                    type: "string",
                    description: "Exact school slug returned by search_schools.",
                },
            },
            required: ["slug"],
            additionalProperties: false,
        },
    },
    {
        name: publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchKnowledge,
        description: "Search EduDrop's public FAQ, policies, transparency, sponsorship, payment, delivery, and contact information. Use this for how-it-works, shipping, payment, or general questions.",
        input_schema: {
            type: "object",
            properties: {
                query: {
                    type: "string",
                    description: "The visitor's question or keywords.",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.recommendItems,
        description: "Render server-verified recommendation cards for up to 4 relevant schools, products, or unmet campus needs. Only use identifiers returned by other tools in this conversation; never guess slugs.",
        input_schema: {
            type: "object",
            properties: {
                items: {
                    type: "array",
                    minItems: 1,
                    maxItems: publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxRecommendations,
                    items: {
                        type: "object",
                        properties: {
                            kind: {
                                type: "string",
                                enum: ["product", "school", "need"],
                            },
                            slug: {
                                type: "string",
                                description: "For product: the product slug. For school: the school slug. For need: the school slug.",
                            },
                            productSlug: {
                                type: "string",
                                description: "For need only: the exact productSlug of the campus need.",
                            },
                            itemTitle: {
                                type: "string",
                                description: "For need only, when productSlug is unavailable: the exact campus need itemTitle.",
                            },
                            reason: {
                                type: "string",
                                description: "One short factual sentence explaining why it fits, based only on tool results.",
                            },
                        },
                        required: ["kind", "slug"],
                        additionalProperties: false,
                    },
                },
            },
            required: ["items"],
            additionalProperties: false,
        },
    },
];
const MAX_TOOL_OUTPUT_CHARS = 7000;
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
function truncate(value, max) {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    if (text.length <= max)
        return text;
    return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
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
function isSchoolActive(school) {
    if (!school || school.isDeleted === true)
        return false;
    if (school.active === false)
        return false;
    if (school.status === "archived" || school.status === "suspended")
        return false;
    return true;
}
function isNeedUnmet(need) {
    const target = Number((need === null || need === void 0 ? void 0 : need.targetQuantity) || 0);
    const fulfilled = Number((need === null || need === void 0 ? void 0 : need.fulfilledQuantity) || 0);
    return target > 0 && fulfilled < target;
}
function normalizePriority(value) {
    return value === "high" || value === "low" ? value : "medium";
}
function priorityRank(priority) {
    const normalized = normalizePriority(priority);
    if (normalized === "high")
        return 0;
    if (normalized === "medium")
        return 1;
    return 2;
}
function tokenize(query) {
    return String(query || "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 2);
}
function schoolLocation(school) {
    var _a, _b;
    return {
        city: String(((_a = school === null || school === void 0 ? void 0 : school.address) === null || _a === void 0 ? void 0 : _a.city) || "").trim(),
        state: String(((_b = school === null || school === void 0 ? void 0 : school.address) === null || _b === void 0 ? void 0 : _b.state) || "").trim(),
    };
}
function productUnitLabel(product) {
    return (product === null || product === void 0 ? void 0 : product.packagingType) === "Single" ? "item" : "case";
}
function parseToolArgs(schema, rawArgs) {
    const parsed = schema.safeParse(rawArgs && typeof rawArgs === "object" ? rawArgs : {});
    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return {
            ok: false,
            output: {
                error: issue
                    ? `Invalid tool arguments: ${issue.path.join(".") || "input"} ${issue.message}`
                    : "Invalid tool arguments",
            },
        };
    }
    return { ok: true, data: parsed.data };
}
function clampOutput(payload) {
    try {
        const serialized = JSON.stringify(payload);
        if (serialized.length <= MAX_TOOL_OUTPUT_CHARS)
            return payload;
        return {
            truncated: true,
            preview: serialized.slice(0, MAX_TOOL_OUTPUT_CHARS),
        };
    }
    catch (_a) {
        return { error: "Tool output could not be serialized" };
    }
}
function loadActiveProducts() {
    return __awaiter(this, void 0, void 0, function* () {
        const products = (yield product_model_1.Product.find({ isDeleted: { $ne: true } })
            .sort({ title: 1 })
            .lean());
        return products.filter(isProductActive);
    });
}
function loadCategories() {
    return __awaiter(this, void 0, void 0, function* () {
        const categories = (yield category_model_1.Category.find({}).lean());
        const map = new Map();
        for (const category of categories) {
            map.set(String(category._id), category);
        }
        return map;
    });
}
function loadActiveSchools() {
    return __awaiter(this, void 0, void 0, function* () {
        const schools = (yield school_model_1.School.find({ isDeleted: { $ne: true } })
            .sort({ name: 1 })
            .lean());
        return schools.filter(isSchoolActive);
    });
}
function loadSchoolInfos() {
    return __awaiter(this, void 0, void 0, function* () {
        return (yield schoolInfo_model_1.SchoolInfo.find({}).lean());
    });
}
function getInfoForSchool(school, infos) {
    const bySchoolId = new Map();
    const bySlug = new Map();
    for (const info of infos) {
        if (info === null || info === void 0 ? void 0 : info.school)
            bySchoolId.set(String(info.school), info);
        if (info === null || info === void 0 ? void 0 : info.slug)
            bySlug.set(String(info.slug).toLowerCase(), info);
    }
    return (bySchoolId.get(String(school._id)) ||
        bySlug.get(String(school.slug || "").toLowerCase()) ||
        null);
}
function buildSchoolNeedSummary(school, info) {
    const needs = Array.isArray(info === null || info === void 0 ? void 0 : info.campusNeeds) ? info.campusNeeds : [];
    const unmet = needs.filter(isNeedUnmet);
    return {
        school: Object.assign(Object.assign({ slug: school.slug, name: school.name }, schoolLocation(school)), { shortDescription: truncate(info === null || info === void 0 ? void 0 : info.shortDescription, 240) || null, unmetNeedsCount: unmet.length, remainingQuantity: unmet.reduce((sum, need) => sum +
                Math.max(0, Number((need === null || need === void 0 ? void 0 : need.targetQuantity) || 0) -
                    Number((need === null || need === void 0 ? void 0 : need.fulfilledQuantity) || 0)), 0) }),
        unmetNeeds: unmet,
    };
}
function buildNeedRecord(school, need, product) {
    const target = Number((need === null || need === void 0 ? void 0 : need.targetQuantity) || 0);
    const fulfilled = Number((need === null || need === void 0 ? void 0 : need.fulfilledQuantity) || 0);
    const remaining = Math.max(0, target - fulfilled);
    const unitPrice = product ? effectivePrice(product) : null;
    const productSlug = String((need === null || need === void 0 ? void 0 : need.productSlug) || (product === null || product === void 0 ? void 0 : product.slug) || "").trim();
    return {
        school: Object.assign({ slug: school.slug, name: school.name }, schoolLocation(school)),
        need: {
            itemTitle: (need === null || need === void 0 ? void 0 : need.itemTitle) || (product === null || product === void 0 ? void 0 : product.title) || "Campus need",
            productSlug,
            targetQuantity: target,
            fulfilledQuantity: fulfilled,
            remainingQuantity: remaining,
            priority: normalizePriority(need === null || need === void 0 ? void 0 : need.priority),
            progressPercent: target > 0 ? Math.min(100, Math.round((fulfilled / target) * 100)) : 0,
        },
        product: product
            ? {
                slug: product.slug,
                title: product.title,
                price: unitPrice,
                packagingType: product.packagingType || "Case",
                imageUrl: product.productImage || null,
            }
            : null,
        estimatedCostToFulfill: unitPrice !== null ? roundMoney(unitPrice * remaining) : null,
    };
}
function searchProducts(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const parsed = parseToolArgs(publicChat_validation_1.PublicChatValidation.toolSchemas.searchProducts, rawArgs);
        if (!parsed.ok)
            return { ok: false, output: parsed.output };
        const args = parsed.data;
        const limit = (_a = args.limit) !== null && _a !== void 0 ? _a : 4;
        const tokens = tokenize(args.query || "");
        const [products, categories] = yield Promise.all([
            loadActiveProducts(),
            loadCategories(),
        ]);
        const matches = products.filter((product) => {
            if (tokens.length === 0)
                return true;
            const category = categories.get(String(product.category));
            const haystack = [
                product.title,
                product.slug,
                product.description,
                category === null || category === void 0 ? void 0 : category.title,
                category === null || category === void 0 ? void 0 : category.slug,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return tokens.some((token) => haystack.includes(token));
        });
        const results = matches.slice(0, limit).map((product) => {
            const category = categories.get(String(product.category));
            const price = effectivePrice(product);
            return {
                slug: product.slug,
                title: product.title,
                category: (category === null || category === void 0 ? void 0 : category.title) || null,
                price,
                priceLabel: `${formatCurrency(price)} / ${productUnitLabel(product)}`,
                packagingType: product.packagingType || "Case",
                shortDescription: truncate(product.description, 220) || null,
                imageUrl: product.productImage || null,
            };
        });
        return {
            ok: true,
            output: clampOutput(Object.assign({ count: results.length, totalMatches: matches.length, products: results }, (results.length === 0
                ? {
                    note: "No active catalog products matched that keyword. Try a broader keyword or check the catalog at /products.",
                }
                : {}))),
        };
    });
}
function searchSchools(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const parsed = parseToolArgs(publicChat_validation_1.PublicChatValidation.toolSchemas.searchSchools, rawArgs);
        if (!parsed.ok)
            return { ok: false, output: parsed.output };
        const args = parsed.data;
        const limit = (_a = args.limit) !== null && _a !== void 0 ? _a : 4;
        const tokens = tokenize(args.query || "");
        const [schools, infos] = yield Promise.all([
            loadActiveSchools(),
            loadSchoolInfos(),
        ]);
        const matches = schools.filter((school) => {
            if (tokens.length === 0)
                return true;
            const info = getInfoForSchool(school, infos);
            const location = schoolLocation(school);
            const haystack = [
                school.name,
                school.slug,
                location.city,
                location.state,
                info === null || info === void 0 ? void 0 : info.shortDescription,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return tokens.some((token) => haystack.includes(token));
        });
        const results = matches
            .slice(0, limit)
            .map((school) => buildSchoolNeedSummary(school, getInfoForSchool(school, infos)).school);
        return {
            ok: true,
            output: clampOutput(Object.assign({ count: results.length, totalMatches: matches.length, schools: results }, (results.length === 0
                ? {
                    note: "No active partner schools matched that keyword. Try a broader keyword or browse /schools.",
                }
                : {}))),
        };
    });
}
function searchUnmetNeeds(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b;
        const parsed = parseToolArgs(publicChat_validation_1.PublicChatValidation.toolSchemas.searchUnmetNeeds, rawArgs);
        if (!parsed.ok)
            return { ok: false, output: parsed.output };
        const args = parsed.data;
        const limit = (_a = args.limit) !== null && _a !== void 0 ? _a : 4;
        const tokens = tokenize(args.query || "");
        const schoolSlugFilter = ((_b = args.schoolSlug) === null || _b === void 0 ? void 0 : _b.trim().toLowerCase()) || "";
        const [schools, infos, products] = yield Promise.all([
            loadActiveSchools(),
            loadSchoolInfos(),
            loadActiveProducts(),
        ]);
        const productBySlug = new Map();
        for (const product of products) {
            productBySlug.set(String(product.slug).toLowerCase(), product);
        }
        const records = [];
        for (const school of schools) {
            if (schoolSlugFilter && String(school.slug || "").toLowerCase() !== schoolSlugFilter) {
                continue;
            }
            const info = getInfoForSchool(school, infos);
            const needs = Array.isArray(info === null || info === void 0 ? void 0 : info.campusNeeds) ? info.campusNeeds : [];
            for (const need of needs) {
                if (!isNeedUnmet(need))
                    continue;
                if (args.priority && normalizePriority(need.priority) !== args.priority) {
                    continue;
                }
                const productSlug = String(need.productSlug || "").trim().toLowerCase();
                const product = productSlug ? productBySlug.get(productSlug) || null : null;
                if (tokens.length > 0) {
                    const haystack = [
                        need.itemTitle,
                        productSlug,
                        product === null || product === void 0 ? void 0 : product.title,
                        product === null || product === void 0 ? void 0 : product.description,
                        school.name,
                    ]
                        .filter(Boolean)
                        .join(" ")
                        .toLowerCase();
                    if (!tokens.some((token) => haystack.includes(token)))
                        continue;
                }
                records.push({ school, need, product });
            }
        }
        records.sort((a, b) => {
            const priorityDiff = priorityRank(a.need.priority) - priorityRank(b.need.priority);
            if (priorityDiff !== 0)
                return priorityDiff;
            return (Number(b.need.targetQuantity || 0) -
                Number(b.need.fulfilledQuantity || 0) -
                (Number(a.need.targetQuantity || 0) - Number(a.need.fulfilledQuantity || 0)));
        });
        const needs = records
            .slice(0, limit)
            .map(({ school, need, product }) => buildNeedRecord(school, need, product));
        return {
            ok: true,
            output: clampOutput(Object.assign({ count: needs.length, totalMatches: records.length, needs }, (needs.length === 0
                ? {
                    note: "No open campus needs matched those filters. Try a broader keyword or another priority.",
                }
                : {}))),
        };
    });
}
function getSchoolDetails(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        const parsed = parseToolArgs(publicChat_validation_1.PublicChatValidation.toolSchemas.getSchoolDetails, rawArgs);
        if (!parsed.ok)
            return { ok: false, output: parsed.output };
        const slug = parsed.data.slug.toLowerCase();
        const [schools, infos, products] = yield Promise.all([
            loadActiveSchools(),
            loadSchoolInfos(),
            loadActiveProducts(),
        ]);
        const school = schools.find((item) => String(item.slug || "").toLowerCase() === slug);
        if (!school) {
            return {
                ok: false,
                output: {
                    error: "School not found among active partner schools. Use search_schools to find a valid slug.",
                },
            };
        }
        const info = getInfoForSchool(school, infos);
        const productBySlug = new Map();
        for (const product of products) {
            productBySlug.set(String(product.slug || "").toLowerCase(), product);
        }
        const needs = Array.isArray(info === null || info === void 0 ? void 0 : info.campusNeeds) ? info.campusNeeds : [];
        const enriched = needs.map((need) => buildNeedRecord(school, need, (need === null || need === void 0 ? void 0 : need.productSlug)
            ? productBySlug.get(String(need.productSlug).toLowerCase()) || null
            : null));
        const location = schoolLocation(school);
        return {
            ok: true,
            output: clampOutput({
                school: {
                    slug: school.slug,
                    name: school.name,
                    city: location.city,
                    state: location.state,
                    shortDescription: truncate(info === null || info === void 0 ? void 0 : info.shortDescription, 500) || null,
                    stats: Array.isArray(info === null || info === void 0 ? void 0 : info.schoolStats)
                        ? info.schoolStats
                            .slice(0, 6)
                            .map((stat) => stat === null || stat === void 0 ? void 0 : stat.title)
                            .filter(Boolean)
                        : [],
                    achievements: Array.isArray(info === null || info === void 0 ? void 0 : info.achievements)
                        ? info.achievements
                            .slice(0, 5)
                            .map((item) => item === null || item === void 0 ? void 0 : item.title)
                            .filter(Boolean)
                        : [],
                    unmetNeedsCount: enriched.filter((record) => record.need.remainingQuantity > 0)
                        .length,
                },
                unmetNeeds: enriched
                    .filter((record) => record.need.remainingQuantity > 0)
                    .slice(0, 10),
            }),
        };
    });
}
function searchKnowledge(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        const parsed = parseToolArgs(publicChat_validation_1.PublicChatValidation.toolSchemas.searchKnowledge, rawArgs);
        if (!parsed.ok)
            return { ok: false, output: parsed.output };
        const entries = yield (0, publicChat_knowledge_1.searchPublicChatKnowledge)(parsed.data.query || "", 4);
        return {
            ok: true,
            output: clampOutput({
                count: entries.length,
                entries: entries.map((entry) => ({
                    title: truncate(entry.title, 140),
                    text: truncate(entry.text, 700),
                    source: entry.source,
                })),
            }),
        };
    });
}
function findActiveSchool(schools, slug) {
    return (schools.find((school) => String(school.slug || "").toLowerCase() === slug) || null);
}
function resolveCard(item, context) {
    const reason = truncate(item.reason, publicChat_constants_1.PUBLIC_CHAT_LIMITS.reasonMaxChars) ||
        "Matches your question based on live EduDrop data.";
    const slug = String(item.slug || "").trim().toLowerCase();
    if (item.kind === "product") {
        const product = context.products.find((candidate) => String(candidate.slug || "").toLowerCase() === slug);
        if (!product) {
            return {
                rejection: {
                    kind: item.kind,
                    slug: item.slug,
                    reason: "No active product exists with that slug.",
                },
            };
        }
        const category = context.categories.get(String(product.category));
        const price = effectivePrice(product);
        return {
            card: {
                id: `product:${product.slug}`,
                kind: "product",
                slug: product.slug,
                title: truncate(product.title, 120),
                subtitle: truncate([category === null || category === void 0 ? void 0 : category.title, product.packagingType].filter(Boolean).join(" · ") ||
                    "Catalog product", 140),
                reason,
                href: `/products/${product.slug}`,
                hrefLabel: "View product",
                imageUrl: product.productImage || undefined,
                price,
                priceLabel: `${formatCurrency(price)} / ${productUnitLabel(product)}`,
                category: (category === null || category === void 0 ? void 0 : category.title) || "Catalog product",
                badges: product.sale ? ["On sale"] : undefined,
            },
        };
    }
    if (item.kind === "school") {
        const school = findActiveSchool(context.schools, slug);
        if (!school) {
            return {
                rejection: {
                    kind: item.kind,
                    slug: item.slug,
                    reason: "No active partner school exists with that slug.",
                },
            };
        }
        const info = getInfoForSchool(school, context.infos);
        const summary = buildSchoolNeedSummary(school, info);
        const location = schoolLocation(school);
        return {
            card: {
                id: `school:${school.slug}`,
                kind: "school",
                slug: school.slug,
                title: truncate(school.name, 120),
                subtitle: truncate([location.city, location.state].filter(Boolean).join(", "), 140) ||
                    "Partner school",
                reason,
                href: `/schools/${school.slug}`,
                hrefLabel: "View school",
                imageUrl: (info === null || info === void 0 ? void 0 : info.featuredImage) || (info === null || info === void 0 ? void 0 : info.schoolLogo) || undefined,
                category: "Partner school",
                badges: [
                    summary.school.unmetNeedsCount > 0
                        ? `${summary.school.unmetNeedsCount} unmet campus need${summary.school.unmetNeedsCount === 1 ? "" : "s"}`
                        : "All listed needs met",
                ],
            },
        };
    }
    // kind === "need": slug is the school slug; productSlug/itemTitle identifies the need.
    const school = findActiveSchool(context.schools, slug);
    if (!school) {
        return {
            rejection: {
                kind: item.kind,
                slug: item.slug,
                reason: "No active partner school exists with that school slug.",
            },
        };
    }
    const info = getInfoForSchool(school, context.infos);
    const needs = Array.isArray(info === null || info === void 0 ? void 0 : info.campusNeeds) ? info.campusNeeds : [];
    const requestedProductSlug = String(item.productSlug || "")
        .trim()
        .toLowerCase();
    const requestedItemTitle = String(item.itemTitle || "")
        .trim()
        .toLowerCase();
    const need = needs.find((candidate) => {
        if (!isNeedUnmet(candidate))
            return false;
        const candidateProductSlug = String((candidate === null || candidate === void 0 ? void 0 : candidate.productSlug) || "")
            .trim()
            .toLowerCase();
        const candidateTitle = String((candidate === null || candidate === void 0 ? void 0 : candidate.itemTitle) || "")
            .trim()
            .toLowerCase();
        if (requestedProductSlug && candidateProductSlug) {
            return candidateProductSlug === requestedProductSlug;
        }
        if (requestedItemTitle)
            return candidateTitle === requestedItemTitle;
        return false;
    });
    if (!need) {
        return {
            rejection: {
                kind: item.kind,
                slug: item.slug,
                productSlug: item.productSlug,
                itemTitle: item.itemTitle,
                reason: "That school has no open campus need matching that item.",
            },
        };
    }
    const resolvedProductSlug = String(need.productSlug || requestedProductSlug || "")
        .trim()
        .toLowerCase();
    const product = resolvedProductSlug
        ? context.products.find((candidate) => String(candidate.slug || "").toLowerCase() === resolvedProductSlug) || null
        : null;
    if (!product) {
        return {
            rejection: {
                kind: item.kind,
                slug: item.slug,
                productSlug: item.productSlug,
                reason: "The product for that campus need is not in the active catalog.",
            },
        };
    }
    const target = Number(need.targetQuantity || 0);
    const fulfilled = Number(need.fulfilledQuantity || 0);
    const remaining = Math.max(0, target - fulfilled);
    const price = effectivePrice(product);
    const category = context.categories.get(String(product.category));
    const location = schoolLocation(school);
    return {
        card: {
            id: `need:${school.slug}:${product.slug}`,
            kind: "need",
            slug: product.slug,
            schoolSlug: school.slug,
            title: truncate(need.itemTitle || product.title, 120),
            subtitle: truncate([school.name, location.city, location.state].filter(Boolean).join(" · "), 140),
            reason,
            href: `/schools/${school.slug}`,
            hrefLabel: "View campus need",
            imageUrl: product.productImage || (info === null || info === void 0 ? void 0 : info.featuredImage) || undefined,
            price,
            priceLabel: `${formatCurrency(price)} / ${productUnitLabel(product)}`,
            category: (category === null || category === void 0 ? void 0 : category.title) || "Campus need",
            priority: normalizePriority(need.priority),
            progress: {
                fulfilledQuantity: fulfilled,
                targetQuantity: target,
                remainingQuantity: remaining,
                percent: target > 0
                    ? Math.min(100, Math.max(0, Math.round((fulfilled / target) * 100)))
                    : 0,
            },
        },
    };
}
function recommendItems(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        const parsed = parseToolArgs(publicChat_validation_1.PublicChatValidation.toolSchemas.recommendItems, rawArgs);
        if (!parsed.ok)
            return { ok: false, output: parsed.output };
        const items = parsed.data.items;
        const [schools, infos, products, categories] = yield Promise.all([
            loadActiveSchools(),
            loadSchoolInfos(),
            loadActiveProducts(),
            loadCategories(),
        ]);
        const cards = [];
        const rejected = [];
        const seen = new Set();
        for (const item of items) {
            if (cards.length >= publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxRecommendations)
                break;
            const resolved = resolveCard(item, { schools, infos, products, categories });
            if (resolved.rejection) {
                rejected.push(resolved.rejection);
                continue;
            }
            if (resolved.card && !seen.has(resolved.card.id)) {
                seen.add(resolved.card.id);
                cards.push(resolved.card);
            }
        }
        return {
            ok: cards.length > 0 || rejected.length === 0,
            output: Object.assign({ recommendedCount: cards.length, rejected }, (cards.length === 0
                ? {
                    note: "No cards were rendered. Only recommend items returned by search tools using exact slugs.",
                }
                : {})),
            cards,
        };
    });
}
function executePublicChatTool(name, rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        switch (name) {
            case publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchProducts:
                return searchProducts(rawArgs);
            case publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchSchools:
                return searchSchools(rawArgs);
            case publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchUnmetNeeds:
                return searchUnmetNeeds(rawArgs);
            case publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.getSchoolDetails:
                return getSchoolDetails(rawArgs);
            case publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.searchKnowledge:
                return searchKnowledge(rawArgs);
            case publicChat_constants_1.PUBLIC_CHAT_TOOL_NAMES.recommendItems:
                return recommendItems(rawArgs);
            default:
                return {
                    ok: false,
                    output: { error: `Unknown tool: ${name}` },
                };
        }
    });
}
exports.executePublicChatTool = executePublicChatTool;
