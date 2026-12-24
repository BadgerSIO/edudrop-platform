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
exports.executeAdminTool = exports.summarizeAdminToolArgs = exports.getAdminToolLabel = exports.ADMIN_TOOL_DECLARATIONS = void 0;
const crypto_1 = require("crypto");
const mongoose_1 = require("mongoose");
const zod_1 = require("zod");
const ai_admin_constants_1 = require("./ai.admin.constants");
const ai_admin_service_1 = require("./ai.admin.service");
const ai_constants_1 = require("./ai.constants");
const ai_models_1 = require("./ai.models");
const ai_intake_models_1 = require("./ai.intake.models");
const school_model_1 = require("../school/school.model");
const schoolInfo_model_1 = require("../schoolInfo/schoolInfo.model");
const bursar_model_1 = require("../bursar/bursar.model");
const product_model_1 = require("../product/product.model");
const order_model_1 = require("../order/order.model");
const user_model_1 = require("../user/user.model");
function toolError(message) {
    return {
        ok: false,
        result: { error: message },
        summary: "Lookup failed",
    };
}
function truncate(value, max) {
    const text = String(value !== null && value !== void 0 ? value : "")
        .replace(/\s+/g, " ")
        .trim();
    if (text.length <= max)
        return text;
    return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function toIso(value) {
    if (!value)
        return null;
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime()))
        return null;
    return date.toISOString();
}
function roundMoney(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}
function formatUsd(value) {
    const numeric = Number(value) || 0;
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(numeric);
}
function effectivePrice(product) {
    const salePrice = Number(product === null || product === void 0 ? void 0 : product.salePrice);
    if ((product === null || product === void 0 ? void 0 : product.sale) && Number.isFinite(salePrice) && salePrice > 0) {
        return roundMoney(salePrice);
    }
    return roundMoney(Number(product === null || product === void 0 ? void 0 : product.price) || 0);
}
function remainingOf(need) {
    return Math.max(0, (Number(need === null || need === void 0 ? void 0 : need.targetQuantity) || 0) -
        (Number(need === null || need === void 0 ? void 0 : need.fulfilledQuantity) || 0));
}
function priorityRank(priority) {
    const value = String(priority || "medium").toLowerCase();
    if (value === "high")
        return 0;
    if (value === "medium")
        return 1;
    return 2;
}
function normalizePriority(value) {
    const normalized = String(value || "").toLowerCase();
    if (normalized === "high" || normalized === "low")
        return normalized;
    return "medium";
}
function locationOf(school) {
    var _a, _b;
    return {
        city: String(((_a = school === null || school === void 0 ? void 0 : school.address) === null || _a === void 0 ? void 0 : _a.city) || "").trim(),
        state: String(((_b = school === null || school === void 0 ? void 0 : school.address) === null || _b === void 0 ? void 0 : _b.state) || "").trim(),
    };
}
function stateVariants(input) {
    var _a;
    const cleaned = String(input || "").trim();
    if (!cleaned)
        return [];
    const lower = cleaned.toLowerCase();
    const codeFromName = ai_constants_1.STATE_NAME_TO_CODE[lower];
    const nameFromCode = (_a = Object.entries(ai_constants_1.STATE_NAME_TO_CODE).find(([, code]) => code === cleaned.toUpperCase())) === null || _a === void 0 ? void 0 : _a[0];
    const variants = new Set();
    for (const value of [cleaned, codeFromName, nameFromCode]) {
        if (value && value.trim())
            variants.add(value.trim());
    }
    return Array.from(variants);
}
function parseArgs(schema, rawArgs) {
    const parsed = schema.safeParse(rawArgs !== null && rawArgs !== void 0 ? rawArgs : {});
    if (parsed.success)
        return { ok: true, data: parsed.data };
    const first = parsed.error.issues[0];
    return {
        ok: false,
        message: first
            ? `${first.path.join(".") || "arguments"}: ${first.message}`
            : "Invalid tool arguments",
    };
}
const optionalLimit = (max, fallback) => zod_1.z.coerce.number().int().min(1).max(max).optional().default(fallback);
const ADMIN_TOOL_DECLARATIONS_INTERNAL = {
    getAiOpsMetrics: {
        name: ai_admin_constants_1.ADMIN_TOOL_NAMES.getAiOpsMetrics,
        description: "Get AI operations metrics for a time range: run counts, completion and failure rates, token usage, average latency, tool calls, feedback totals, bursar intake counts, usage by mode, and top tools. Use this before answering questions about AI usage, reliability, feedback, or platform AI activity.",
        parameters: {
            type: "OBJECT",
            properties: {
                range: {
                    type: "STRING",
                    enum: [...ai_admin_constants_1.ADMIN_OPS_RANGES],
                    description: "Time range: 7d, 30d, or all. Defaults to 30d.",
                },
            },
        },
    },
    searchSchools: {
        name: ai_admin_constants_1.ADMIN_TOOL_NAMES.searchSchools,
        description: "Search partner schools across the platform by keyword, state, city, bursar activation status, or whether they have unmet campus needs. Returns exact school slugs, activation and bursar status, and unmet-need counts.",
        parameters: {
            type: "OBJECT",
            properties: {
                query: {
                    type: "STRING",
                    description: "Keyword matched against school name or slug.",
                },
                state: {
                    type: "STRING",
                    description: "US state name or two-letter code, e.g. Texas or TX.",
                },
                city: { type: "STRING", description: "City name filter." },
                bursarActive: {
                    type: "BOOLEAN",
                    description: "When true, only schools with an active bursar; when false, only inactive bursars.",
                },
                hasUnmetNeeds: {
                    type: "BOOLEAN",
                    description: "When true, only schools with at least one unmet campus need.",
                },
                limit: {
                    type: "INTEGER",
                    description: "Maximum schools to return (1-10).",
                },
            },
        },
    },
    searchNeeds: {
        name: ai_admin_constants_1.ADMIN_TOOL_NAMES.searchNeeds,
        description: "Find open unmet campus needs across all schools, ordered by priority and remaining quantity. Optionally filter by state, city, item keyword, or priority. Returns exact school slugs and product slugs for insight cards.",
        parameters: {
            type: "OBJECT",
            properties: {
                query: {
                    type: "STRING",
                    description: "Item keyword such as water, dispenser, paper, or sanitizer.",
                },
                state: {
                    type: "STRING",
                    description: "US state name or two-letter code, e.g. Texas or TX.",
                },
                city: { type: "STRING", description: "City name filter." },
                priority: {
                    type: "STRING",
                    enum: ["high", "medium", "low"],
                    description: "Optional campus need priority filter.",
                },
                limit: {
                    type: "INTEGER",
                    description: "Maximum needs to return (1-12).",
                },
            },
        },
    },
    listIntakeDrafts: {
        name: ai_admin_constants_1.ADMIN_TOOL_NAMES.listIntakeDrafts,
        description: "List recent bursar intake draft and approved records across schools. Optionally filter by status (draft or approved) or keyword matching title, school name, or INT reference.",
        parameters: {
            type: "OBJECT",
            properties: {
                status: {
                    type: "STRING",
                    enum: ["draft", "approved"],
                    description: "Filter by intake status.",
                },
                query: {
                    type: "STRING",
                    description: "Keyword for title, school name, or reference.",
                },
                limit: {
                    type: "INTEGER",
                    description: "Maximum drafts to return (1-15).",
                },
            },
        },
    },
    listRuns: {
        name: ai_admin_constants_1.ADMIN_TOOL_NAMES.listRuns,
        description: "List recent AI runs across all roles with status, user email, token usage, latency, tool call count, error code, and feedback rating. Optionally filter by status or mode.",
        parameters: {
            type: "OBJECT",
            properties: {
                status: {
                    type: "STRING",
                    enum: [...ai_constants_1.AI_RUN_STATUSES],
                    description: "Filter by run status.",
                },
                mode: {
                    type: "STRING",
                    enum: [...ai_constants_1.AI_RUN_MODES],
                    description: "Filter by run mode.",
                },
                limit: {
                    type: "INTEGER",
                    description: "Maximum runs to return (1-15).",
                },
            },
        },
    },
    listAuditEvents: {
        name: ai_admin_constants_1.ADMIN_TOOL_NAMES.listAuditEvents,
        description: "List recent AI audit events by action prefix, actor role, and limit. Useful for verifying approvals, feedback, intake actions, and admin operations.",
        parameters: {
            type: "OBJECT",
            properties: {
                actionPrefix: {
                    type: "STRING",
                    description: "Action prefix filter such as ai.intake, ai.run, ai.feedback, or ai.admin_run.",
                },
                role: {
                    type: "STRING",
                    enum: [...ai_constants_1.AI_ROLES],
                    description: "Filter by actor role.",
                },
                limit: {
                    type: "INTEGER",
                    description: "Maximum audit events to return (1-15).",
                },
            },
        },
    },
    searchOrders: {
        name: ai_admin_constants_1.ADMIN_TOOL_NAMES.searchOrders,
        description: "Search sponsorship orders by order status, payment status, or keyword matching order number or donor email. Also returns overall order pipeline counts by status and unpaid count.",
        parameters: {
            type: "OBJECT",
            properties: {
                status: {
                    type: "STRING",
                    enum: ["pending", "processing", "on the way", "received"],
                    description: "Filter by order fulfillment status.",
                },
                paymentStatus: {
                    type: "BOOLEAN",
                    description: "Filter paid (true) or unpaid (false) orders.",
                },
                query: {
                    type: "STRING",
                    description: "Keyword matched against order number or donor email.",
                },
                limit: {
                    type: "INTEGER",
                    description: "Maximum orders to return (1-12).",
                },
            },
        },
    },
    emitAdminInsights: {
        name: ai_admin_constants_1.ADMIN_TOOL_NAMES.emitAdminInsights,
        description: "Render canonical clickable admin insight cards in the Admin Copilot UI. Call after researching schools, needs, intake drafts, orders, or AI runs. Use exact identifiers returned by your tools; never invent data.",
        parameters: {
            type: "OBJECT",
            properties: {
                intro: {
                    type: "STRING",
                    description: "One short introductory sentence for the cards.",
                },
                items: {
                    type: "ARRAY",
                    description: "Up to 6 admin insight cards.",
                    items: {
                        type: "OBJECT",
                        properties: {
                            kind: {
                                type: "STRING",
                                enum: [...ai_admin_constants_1.ADMIN_INSIGHT_KINDS],
                                description: "Use 'school' for a partner school, 'need' for an open campus need, 'intake' for a bursar intake draft, 'order' for a sponsorship order, or 'run' for an AI run.",
                            },
                            ref: {
                                type: "STRING",
                                description: "School slug for kind=school; productSlug or item title for kind=need; intake draft id or INT reference for kind=intake; orderId or id for kind=order; run id for kind=run.",
                            },
                            schoolSlug: {
                                type: "STRING",
                                description: "Required when kind=need: exact school slug for that campus need.",
                            },
                            reason: {
                                type: "STRING",
                                description: "One concise factual sentence explaining why this item matters for the admin's question.",
                            },
                        },
                        required: ["kind", "ref", "reason"],
                    },
                },
            },
            required: ["intro", "items"],
        },
    },
};
exports.ADMIN_TOOL_DECLARATIONS = Object.values(ADMIN_TOOL_DECLARATIONS_INTERNAL);
function getAdminToolLabel(name) {
    return ai_admin_constants_1.ADMIN_TOOL_LABELS[name] || "Using an admin tool";
}
exports.getAdminToolLabel = getAdminToolLabel;
function summarizeAdminToolArgs(name, args) {
    const safeArgs = args && typeof args === "object" ? args : {};
    const parts = [];
    const push = (key, label) => {
        const value = safeArgs[key];
        if (typeof value === "string" && value.trim()) {
            parts.push(`${label}: ${value.trim().slice(0, 48)}`);
        }
        else if (typeof value === "number") {
            parts.push(`${label}: ${value}`);
        }
        else if (typeof value === "boolean") {
            parts.push(`${label}: ${value ? "yes" : "no"}`);
        }
    };
    if (name === ai_admin_constants_1.ADMIN_TOOL_NAMES.getAiOpsMetrics) {
        push("range", "Range");
    }
    else if (name === ai_admin_constants_1.ADMIN_TOOL_NAMES.searchSchools) {
        push("state", "State");
        push("city", "City");
        push("query", "Keyword");
        push("bursarActive", "Bursar active");
        push("hasUnmetNeeds", "Has needs");
    }
    else if (name === ai_admin_constants_1.ADMIN_TOOL_NAMES.searchNeeds) {
        push("state", "State");
        push("city", "City");
        push("query", "Keyword");
        push("priority", "Priority");
    }
    else if (name === ai_admin_constants_1.ADMIN_TOOL_NAMES.listIntakeDrafts) {
        push("status", "Status");
        push("query", "Keyword");
    }
    else if (name === ai_admin_constants_1.ADMIN_TOOL_NAMES.listRuns) {
        push("status", "Status");
        push("mode", "Mode");
    }
    else if (name === ai_admin_constants_1.ADMIN_TOOL_NAMES.listAuditEvents) {
        push("actionPrefix", "Action");
        push("role", "Role");
    }
    else if (name === ai_admin_constants_1.ADMIN_TOOL_NAMES.searchOrders) {
        push("status", "Status");
        push("paymentStatus", "Paid");
        push("query", "Keyword");
    }
    else if (name === ai_admin_constants_1.ADMIN_TOOL_NAMES.emitAdminInsights) {
        const count = Array.isArray(safeArgs.items) ? safeArgs.items.length : 0;
        parts.push(`${count} card${count === 1 ? "" : "s"}`);
    }
    return parts.join(" · ").slice(0, 140);
}
exports.summarizeAdminToolArgs = summarizeAdminToolArgs;
const metricsArgsSchema = zod_1.z.object({
    range: zod_1.z.enum(ai_admin_constants_1.ADMIN_OPS_RANGES).optional().catch(undefined),
});
function getAiOpsMetrics(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        const parsed = parseArgs(metricsArgsSchema, rawArgs);
        if (!parsed.ok)
            return toolError(parsed.message);
        const range = parsed.data.range || "30d";
        const overview = yield (0, ai_admin_service_1.getAdminAiOpsOverview)(range);
        const failures = overview.recentRuns
            .filter((run) => run.status === "failed" || run.status === "aborted")
            .slice(0, 3)
            .map((run) => ({
            id: run.id,
            mode: run.mode,
            status: run.status,
            errorCode: run.errorCode,
            errorMessage: run.errorMessage,
            createdAt: run.createdAt,
        }));
        return {
            ok: true,
            result: {
                range: overview.range,
                health: overview.health,
                runs: overview.runs,
                feedback: overview.feedback,
                intake: overview.intake,
                modes: overview.modes,
                tools: overview.tools,
                recentFailures: failures,
            },
            summary: `${overview.runs.total} run${overview.runs.total === 1 ? "" : "s"} · ${overview.runs.successRate === null
                ? "no finished runs"
                : `${overview.runs.successRate}% success`}`,
        };
    });
}
const schoolsArgsSchema = zod_1.z.object({
    query: zod_1.z.string().trim().max(120).optional(),
    state: zod_1.z.string().trim().max(60).optional(),
    city: zod_1.z.string().trim().max(80).optional(),
    bursarActive: zod_1.z.boolean().optional().catch(undefined),
    hasUnmetNeeds: zod_1.z.boolean().optional().catch(undefined),
    limit: optionalLimit(10, 6),
});
function buildSchoolLocationQuery(args) {
    var _a;
    const clauses = [];
    const variants = stateVariants(args.state);
    if (variants.length > 0) {
        clauses.push({
            $or: variants.map((variant) => ({
                "address.state": {
                    $regex: `^${escapeRegex(variant)}$`,
                    $options: "i",
                },
            })),
        });
    }
    if ((_a = args.city) === null || _a === void 0 ? void 0 : _a.trim()) {
        clauses.push({
            "address.city": {
                $regex: escapeRegex(args.city.trim()),
                $options: "i",
            },
        });
    }
    return clauses;
}
function searchAdminSchools(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const parsed = parseArgs(schoolsArgsSchema, rawArgs);
        if (!parsed.ok)
            return toolError(parsed.message);
        const args = parsed.data;
        const clauses = buildSchoolLocationQuery(args);
        if ((_a = args.query) === null || _a === void 0 ? void 0 : _a.trim()) {
            const pattern = escapeRegex(args.query.trim());
            clauses.push({
                $or: [
                    { name: { $regex: pattern, $options: "i" } },
                    { slug: { $regex: pattern, $options: "i" } },
                ],
            });
        }
        const query = { isDeleted: { $ne: true } };
        if (clauses.length === 1)
            Object.assign(query, clauses[0]);
        else if (clauses.length > 1)
            query.$and = clauses;
        const needsDerivedFilter = args.bursarActive !== undefined || args.hasUnmetNeeds !== undefined;
        const schools = (yield school_model_1.School.find(query)
            .sort({ name: 1 })
            .limit(needsDerivedFilter ? 60 : args.limit)
            .select("name slug address active status bursar isDeleted")
            .lean());
        if (schools.length === 0) {
            return {
                ok: true,
                result: { count: 0, schools: [] },
                summary: "No schools matched those filters",
            };
        }
        const schoolIds = schools.map((school) => school._id);
        const bursarIds = schools
            .map((school) => school.bursar)
            .filter((value) => value && mongoose_1.Types.ObjectId.isValid(String(value)));
        const [infos, bursars] = yield Promise.all([
            schoolInfo_model_1.SchoolInfo.find({ school: { $in: schoolIds } })
                .select("school slug schoolName campusNeeds")
                .lean(),
            bursarIds.length > 0
                ? bursar_model_1.Bursar.find({ _id: { $in: bursarIds } })
                    .select("name active enabled school")
                    .lean()
                : Promise.resolve([]),
        ]);
        const infoBySchoolId = new Map();
        const infoBySlug = new Map();
        for (const info of infos) {
            if (info === null || info === void 0 ? void 0 : info.school)
                infoBySchoolId.set(String(info.school), info);
            if (info === null || info === void 0 ? void 0 : info.slug)
                infoBySlug.set(String(info.slug).toLowerCase(), info);
        }
        const bursarById = new Map();
        for (const bursar of bursars) {
            if (bursar === null || bursar === void 0 ? void 0 : bursar._id)
                bursarById.set(String(bursar._id), bursar);
        }
        const rows = schools.map((school) => {
            var _a, _b;
            const info = infoBySchoolId.get(String(school._id)) ||
                infoBySlug.get(String(school.slug || "").toLowerCase());
            const needs = Array.isArray(info === null || info === void 0 ? void 0 : info.campusNeeds) ? info.campusNeeds : [];
            const openNeeds = needs.filter((need) => remainingOf(need) > 0);
            const urgentNeeds = openNeeds.filter((need) => normalizePriority(need.priority) === "high");
            const remainingQuantity = openNeeds.reduce((sum, need) => sum + remainingOf(need), 0);
            const bursar = school.bursar
                ? bursarById.get(String(school.bursar))
                : undefined;
            const bursarName = bursar
                ? [(_a = bursar.name) === null || _a === void 0 ? void 0 : _a.firstName, (_b = bursar.name) === null || _b === void 0 ? void 0 : _b.lastName]
                    .filter(Boolean)
                    .join(" ")
                : "";
            const location = locationOf(school);
            return {
                name: String(school.name || ""),
                slug: String(school.slug || ""),
                city: location.city,
                state: location.state,
                active: Boolean(school.active),
                status: String(school.status || (school.active ? "active" : "pending")),
                bursarActive: Boolean((bursar === null || bursar === void 0 ? void 0 : bursar.active) === true || (bursar === null || bursar === void 0 ? void 0 : bursar.enabled) === true),
                bursarName: bursarName || null,
                openNeedCount: openNeeds.length,
                urgentNeedCount: urgentNeeds.length,
                remainingQuantity,
            };
        });
        const filtered = rows.filter((row) => {
            if (args.bursarActive !== undefined && row.bursarActive !== args.bursarActive) {
                return false;
            }
            if (args.hasUnmetNeeds !== undefined &&
                (row.openNeedCount > 0) !== args.hasUnmetNeeds) {
                return false;
            }
            return true;
        });
        const limited = filtered.slice(0, args.limit);
        return {
            ok: true,
            result: { count: limited.length, schools: limited },
            summary: `${limited.length} school${limited.length === 1 ? "" : "s"} found`,
        };
    });
}
const needsArgsSchema = zod_1.z.object({
    query: zod_1.z.string().trim().max(120).optional(),
    state: zod_1.z.string().trim().max(60).optional(),
    city: zod_1.z.string().trim().max(80).optional(),
    priority: zod_1.z
        .enum(["high", "medium", "low"])
        .optional()
        .catch(undefined),
    limit: optionalLimit(12, 8),
});
function searchAdminNeeds(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const parsed = parseArgs(needsArgsSchema, rawArgs);
        if (!parsed.ok)
            return toolError(parsed.message);
        const args = parsed.data;
        const clauses = buildSchoolLocationQuery(args);
        const schoolQuery = { isDeleted: { $ne: true } };
        if (clauses.length === 1)
            Object.assign(schoolQuery, clauses[0]);
        else if (clauses.length > 1)
            schoolQuery.$and = clauses;
        const schools = (yield school_model_1.School.find(schoolQuery)
            .sort({ name: 1 })
            .limit(80)
            .select("name slug address active status")
            .lean());
        if (schools.length === 0) {
            return {
                ok: true,
                result: { count: 0, needs: [] },
                summary: "No schools matched those filters",
            };
        }
        const schoolIds = schools.map((school) => school._id);
        const [infos, products] = yield Promise.all([
            schoolInfo_model_1.SchoolInfo.find({ school: { $in: schoolIds } })
                .select("school slug campusNeeds")
                .lean(),
            product_model_1.Product.find({ isDeleted: { $ne: true } })
                .select("slug title price sale salePrice packagingType")
                .lean(),
        ]);
        const infoBySchoolId = new Map();
        const infoBySlug = new Map();
        for (const info of infos) {
            if (info === null || info === void 0 ? void 0 : info.school)
                infoBySchoolId.set(String(info.school), info);
            if (info === null || info === void 0 ? void 0 : info.slug)
                infoBySlug.set(String(info.slug).toLowerCase(), info);
        }
        const productBySlug = new Map();
        for (const product of products) {
            if (product === null || product === void 0 ? void 0 : product.slug) {
                productBySlug.set(String(product.slug).toLowerCase(), product);
            }
        }
        const keyword = ((_a = args.query) === null || _a === void 0 ? void 0 : _a.trim().toLowerCase()) || "";
        const rows = [];
        for (const school of schools) {
            const info = infoBySchoolId.get(String(school._id)) ||
                infoBySlug.get(String(school.slug || "").toLowerCase());
            const needs = Array.isArray(info === null || info === void 0 ? void 0 : info.campusNeeds) ? info.campusNeeds : [];
            const location = locationOf(school);
            for (const need of needs) {
                const remaining = remainingOf(need);
                if (remaining <= 0)
                    continue;
                const priority = normalizePriority(need.priority);
                if (args.priority && priority !== args.priority)
                    continue;
                const itemTitle = String(need.itemTitle || "Campus need");
                const productSlug = String(need.productSlug || "")
                    .trim()
                    .toLowerCase();
                if (keyword) {
                    const product = productSlug ? productBySlug.get(productSlug) : null;
                    const haystack = `${itemTitle} ${productSlug} ${(product === null || product === void 0 ? void 0 : product.title) || ""}`.toLowerCase();
                    if (!haystack.includes(keyword))
                        continue;
                }
                const product = productSlug ? productBySlug.get(productSlug) : null;
                const unitPrice = product ? effectivePrice(product) : null;
                rows.push({
                    schoolName: String(school.name || ""),
                    schoolSlug: String(school.slug || ""),
                    city: location.city,
                    state: location.state,
                    itemTitle,
                    productSlug: productSlug || null,
                    productTitle: (product === null || product === void 0 ? void 0 : product.title) || null,
                    priority,
                    targetQuantity: Number(need.targetQuantity) || 0,
                    fulfilledQuantity: Number(need.fulfilledQuantity) || 0,
                    remainingQuantity: remaining,
                    unitPrice,
                    estimatedRemainingCost: unitPrice !== null ? roundMoney(unitPrice * remaining) : null,
                });
            }
        }
        rows.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) ||
            b.remainingQuantity - a.remainingQuantity);
        const needs = rows.slice(0, args.limit);
        return {
            ok: true,
            result: { count: needs.length, needs },
            summary: `${needs.length} open need${needs.length === 1 ? "" : "s"} found`,
        };
    });
}
const intakeArgsSchema = zod_1.z.object({
    status: zod_1.z
        .enum(["draft", "approved"])
        .optional()
        .catch(undefined),
    query: zod_1.z.string().trim().max(120).optional(),
    limit: optionalLimit(15, 6),
});
function listIntakeDraftsAdmin(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const parsed = parseArgs(intakeArgsSchema, rawArgs);
        if (!parsed.ok)
            return toolError(parsed.message);
        const args = parsed.data;
        const query = {};
        if (args.status)
            query.status = args.status;
        if ((_a = args.query) === null || _a === void 0 ? void 0 : _a.trim()) {
            const pattern = escapeRegex(args.query.trim());
            query.$or = [
                { title: { $regex: pattern, $options: "i" } },
                { schoolName: { $regex: pattern, $options: "i" } },
                { reference: { $regex: pattern, $options: "i" } },
            ];
        }
        const docs = (yield ai_intake_models_1.AiIntakeDraft.find(query)
            .sort({ updatedAt: -1 })
            .limit(args.limit)
            .select("title status reference schoolName documentType source.type totals updatedAt approvedAt")
            .lean());
        const drafts = docs.map((draft) => {
            var _a;
            const totals = draft.totals || {};
            return {
                id: String(draft._id),
                title: String(draft.title || "Supply request draft"),
                status: draft.status === "approved" ? "approved" : "draft",
                reference: draft.reference || null,
                schoolName: String(draft.schoolName || "Partner school"),
                documentType: String(draft.documentType || "other"),
                sourceType: String(((_a = draft.source) === null || _a === void 0 ? void 0 : _a.type) || "text"),
                itemCount: Number(totals.itemCount) || 0,
                matchedItemCount: Number(totals.matchedItemCount) || 0,
                needsReviewCount: Number(totals.needsReviewCount) || 0,
                estimatedTotal: Number(totals.estimatedTotal) || 0,
                updatedAt: toIso(draft.updatedAt),
                approvedAt: toIso(draft.approvedAt),
            };
        });
        return {
            ok: true,
            result: { count: drafts.length, drafts },
            summary: `${drafts.length} intake draft${drafts.length === 1 ? "" : "s"} found`,
        };
    });
}
const runsArgsSchema = zod_1.z.object({
    status: zod_1.z
        .enum(ai_constants_1.AI_RUN_STATUSES)
        .optional()
        .catch(undefined),
    mode: zod_1.z
        .enum(ai_constants_1.AI_RUN_MODES)
        .optional()
        .catch(undefined),
    limit: optionalLimit(ai_admin_constants_1.ADMIN_LIMITS.maxRunListLimit, 8),
});
function listRunsAdmin(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        const parsed = parseArgs(runsArgsSchema, rawArgs);
        if (!parsed.ok)
            return toolError(parsed.message);
        const args = parsed.data;
        const query = {};
        if (args.status)
            query.status = args.status;
        if (args.mode)
            query.mode = args.mode;
        const docs = (yield ai_models_1.AiRun.find(query)
            .sort({ createdAt: -1 })
            .limit(args.limit)
            .select("user role mode status totalTokens latencyMs toolCalls errorCode errorMessage createdAt")
            .lean());
        const userIds = Array.from(new Set(docs
            .map((run) => (run.user ? String(run.user) : ""))
            .filter((id) => mongoose_1.Types.ObjectId.isValid(id))));
        const runIds = docs.map((run) => run._id);
        const [users, feedbackDocs] = yield Promise.all([
            userIds.length > 0
                ? user_model_1.User.find({ _id: { $in: userIds } })
                    .select("email")
                    .lean()
                : Promise.resolve([]),
            runIds.length > 0
                ? ai_models_1.AiFeedback.find({ run: { $in: runIds } })
                    .select("run rating")
                    .lean()
                : Promise.resolve([]),
        ]);
        const userEmailMap = new Map();
        for (const user of users) {
            if (user === null || user === void 0 ? void 0 : user._id)
                userEmailMap.set(String(user._id), String(user.email || ""));
        }
        const feedbackByRun = new Map();
        for (const feedback of feedbackDocs) {
            if ((feedback === null || feedback === void 0 ? void 0 : feedback.run) && (feedback.rating === "up" || feedback.rating === "down")) {
                feedbackByRun.set(String(feedback.run), feedback.rating);
            }
        }
        const runs = docs.map((run) => ({
            id: String(run._id),
            mode: String(run.mode || "unknown"),
            role: String(run.role || "unknown"),
            status: String(run.status || "unknown"),
            userEmail: run.user ? userEmailMap.get(String(run.user)) || null : null,
            totalTokens: Number(run.totalTokens) || 0,
            latencyMs: typeof run.latencyMs === "number" && Number.isFinite(run.latencyMs)
                ? Math.round(run.latencyMs)
                : null,
            toolCallCount: Array.isArray(run.toolCalls) ? run.toolCalls.length : 0,
            errorCode: run.errorCode || null,
            errorMessage: run.errorMessage
                ? truncate(run.errorMessage, ai_admin_constants_1.ADMIN_LIMITS.maxErrorMessageLength)
                : null,
            createdAt: toIso(run.createdAt),
            feedback: feedbackByRun.get(String(run._id)) || null,
        }));
        return {
            ok: true,
            result: { count: runs.length, runs },
            summary: `${runs.length} AI run${runs.length === 1 ? "" : "s"} found`,
        };
    });
}
const auditArgsSchema = zod_1.z.object({
    actionPrefix: zod_1.z.string().trim().max(80).optional(),
    role: zod_1.z
        .enum(ai_constants_1.AI_ROLES)
        .optional()
        .catch(undefined),
    limit: optionalLimit(15, 10),
});
function listAuditEventsAdmin(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const parsed = parseArgs(auditArgsSchema, rawArgs);
        if (!parsed.ok)
            return toolError(parsed.message);
        const args = parsed.data;
        const query = {};
        if ((_a = args.actionPrefix) === null || _a === void 0 ? void 0 : _a.trim()) {
            query.action = {
                $regex: `^${escapeRegex(args.actionPrefix.trim())}`,
                $options: "i",
            };
        }
        if (args.role)
            query.actorRole = args.role;
        const docs = (yield ai_models_1.AiAuditLog.find(query)
            .sort({ createdAt: -1 })
            .limit(args.limit)
            .select("actor actorRole action entityType entityId metadata createdAt")
            .lean());
        const actorIds = Array.from(new Set(docs
            .map((entry) => (entry.actor ? String(entry.actor) : ""))
            .filter((id) => mongoose_1.Types.ObjectId.isValid(id))));
        const actors = actorIds.length > 0
            ? (yield user_model_1.User.find({ _id: { $in: actorIds } })
                .select("email")
                .lean())
            : [];
        const actorEmailMap = new Map();
        for (const actor of actors) {
            if (actor === null || actor === void 0 ? void 0 : actor._id) {
                actorEmailMap.set(String(actor._id), String(actor.email || ""));
            }
        }
        const events = docs.map((entry) => ({
            id: String(entry._id),
            action: String(entry.action || "unknown"),
            actorRole: entry.actorRole || null,
            actorEmail: entry.actor
                ? actorEmailMap.get(String(entry.actor)) || null
                : null,
            entityType: String(entry.entityType || ""),
            entityId: entry.entityId || null,
            metadata: (0, ai_admin_service_1.sanitizeAuditMetadata)(entry.metadata),
            createdAt: toIso(entry.createdAt),
        }));
        return {
            ok: true,
            result: { count: events.length, events },
            summary: `${events.length} audit event${events.length === 1 ? "" : "s"} found`,
        };
    });
}
// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
const ordersArgsSchema = zod_1.z.object({
    status: zod_1.z
        .enum(["pending", "processing", "on the way", "received"])
        .optional()
        .catch(undefined),
    paymentStatus: zod_1.z.boolean().optional().catch(undefined),
    query: zod_1.z.string().trim().max(120).optional(),
    limit: optionalLimit(12, 8),
});
function searchAdminOrders(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const parsed = parseArgs(ordersArgsSchema, rawArgs);
        if (!parsed.ok)
            return toolError(parsed.message);
        const args = parsed.data;
        const query = {};
        if (args.status)
            query.orderStatus = args.status;
        if (args.paymentStatus !== undefined) {
            query.paymentStatus = args.paymentStatus;
        }
        if ((_a = args.query) === null || _a === void 0 ? void 0 : _a.trim()) {
            const pattern = escapeRegex(args.query.trim());
            query.$or = [
                { orderId: { $regex: pattern, $options: "i" } },
                { email: { $regex: pattern, $options: "i" } },
                { transactionId: { $regex: pattern, $options: "i" } },
            ];
        }
        const docs = (yield order_model_1.Order.find(query)
            .sort({ createdAt: -1 })
            .limit(args.limit)
            .select("orderId email name schoolId orderStatus paymentStatus totalAmount payMonthly products createdAt")
            .lean());
        const schoolIds = Array.from(new Set(docs
            .map((order) => (order.schoolId ? String(order.schoolId) : ""))
            .filter((id) => mongoose_1.Types.ObjectId.isValid(id))));
        const [schools, pipelineRows] = yield Promise.all([
            schoolIds.length > 0
                ? school_model_1.School.find({ _id: { $in: schoolIds } })
                    .select("name slug")
                    .lean()
                : Promise.resolve([]),
            order_model_1.Order.aggregate([
                {
                    $group: {
                        _id: "$orderStatus",
                        count: { $sum: 1 },
                        unpaid: {
                            $sum: { $cond: [{ $eq: ["$paymentStatus", false] }, 1, 0] },
                        },
                    },
                },
            ]),
        ]);
        const schoolMap = new Map();
        for (const school of schools) {
            if (school === null || school === void 0 ? void 0 : school._id)
                schoolMap.set(String(school._id), school);
        }
        const orders = docs.map((order) => {
            var _a, _b;
            const school = order.schoolId
                ? schoolMap.get(String(order.schoolId))
                : null;
            const donorName = [(_a = order.name) === null || _a === void 0 ? void 0 : _a.firstName, (_b = order.name) === null || _b === void 0 ? void 0 : _b.lastName]
                .filter(Boolean)
                .join(" ");
            return {
                id: String(order._id),
                orderId: String(order.orderId || ""),
                donorEmail: String(order.email || ""),
                donorName,
                schoolName: school ? String(school.name || "") : "Partner school",
                schoolSlug: (school === null || school === void 0 ? void 0 : school.slug) ? String(school.slug) : null,
                orderStatus: String(order.orderStatus || "pending"),
                paymentStatus: Boolean(order.paymentStatus),
                totalAmount: roundMoney(Number(order.totalAmount) || 0),
                payMonthly: order.payMonthly === "yes",
                itemCount: Array.isArray(order.products) ? order.products.length : 0,
                createdAt: toIso(order.createdAt),
            };
        });
        const pipeline = ["pending", "processing", "on the way", "received"].map((status) => {
            const row = pipelineRows.find((entry) => entry._id === status);
            return {
                status,
                count: Number(row === null || row === void 0 ? void 0 : row.count) || 0,
                unpaid: Number(row === null || row === void 0 ? void 0 : row.unpaid) || 0,
            };
        });
        const totalOrders = pipeline.reduce((sum, row) => sum + row.count, 0);
        const unpaidCount = pipeline.reduce((sum, row) => sum + row.unpaid, 0);
        return {
            ok: true,
            result: {
                count: orders.length,
                orders,
                pipeline,
                totalOrders,
                unpaidCount,
            },
            summary: `${orders.length} order${orders.length === 1 ? "" : "s"} found`,
        };
    });
}
// ---------------------------------------------------------------------------
// Admin insight cards (server-verified from live data)
// ---------------------------------------------------------------------------
const emitInsightsArgsSchema = zod_1.z.object({
    intro: zod_1.z.string().trim().max(360).optional().default(""),
    items: zod_1.z
        .array(zod_1.z.object({
        kind: zod_1.z.enum(ai_admin_constants_1.ADMIN_INSIGHT_KINDS),
        ref: zod_1.z.string().trim().min(1).max(180),
        schoolSlug: zod_1.z.string().trim().max(140).optional().default(""),
        reason: zod_1.z.string().trim().max(240).optional().default(""),
    }))
        .max(ai_admin_constants_1.ADMIN_LIMITS.maxInsightItems),
});
function runModeLabel(mode) {
    if (mode === "admin_ops")
        return "Admin ops";
    if (mode === "donor_search")
        return "Donor search";
    if (mode === "donor_impact")
        return "Donor impact";
    return "General";
}
function resolveAdminInsightItem(item) {
    return __awaiter(this, void 0, void 0, function* () {
        const reason = truncate(item.reason, 240) || "Verified from live EduDrop platform data.";
        const rawRef = item.ref.trim();
        const ref = rawRef.toLowerCase();
        if (item.kind === "school") {
            const school = (yield school_model_1.School.findOne({
                slug: { $regex: `^${escapeRegex(ref)}$`, $options: "i" },
                isDeleted: { $ne: true },
            })
                .select("name slug address active status")
                .lean());
            if (!school) {
                return {
                    rejection: {
                        kind: item.kind,
                        ref: item.ref,
                        reason: "No partner school exists with that slug.",
                    },
                };
            }
            const info = (yield schoolInfo_model_1.SchoolInfo.findOne({
                $or: [{ school: school._id }, { slug: school.slug }],
            })
                .select("campusNeeds")
                .lean());
            const location = locationOf(school);
            const needs = Array.isArray(info === null || info === void 0 ? void 0 : info.campusNeeds) ? info.campusNeeds : [];
            const openNeeds = needs.filter((need) => remainingOf(need) > 0);
            const urgentCount = openNeeds.filter((need) => normalizePriority(need.priority) === "high").length;
            const badges = [
                String(school.status || (school.active ? "active" : "pending")),
                openNeeds.length > 0
                    ? `${openNeeds.length} open need${openNeeds.length === 1 ? "" : "s"}`
                    : "No open needs",
            ];
            if (urgentCount > 0)
                badges.push(`${urgentCount} high priority`);
            return {
                card: {
                    id: `school:${school.slug}`,
                    kind: "school",
                    ref: String(school.slug),
                    title: String(school.name),
                    subtitle: [location.city, location.state].filter(Boolean).join(", "),
                    reason,
                    href: `/schools/${school.slug}`,
                    hrefLabel: "View school profile",
                    badges,
                },
            };
        }
        if (item.kind === "need") {
            const schoolSlug = item.schoolSlug.trim().toLowerCase();
            if (!schoolSlug) {
                return {
                    rejection: {
                        kind: item.kind,
                        ref: item.ref,
                        reason: "schoolSlug is required for kind=need.",
                    },
                };
            }
            const school = (yield school_model_1.School.findOne({
                slug: { $regex: `^${escapeRegex(schoolSlug)}$`, $options: "i" },
                isDeleted: { $ne: true },
            })
                .select("name slug address active status")
                .lean());
            if (!school) {
                return {
                    rejection: {
                        kind: item.kind,
                        ref: item.ref,
                        schoolSlug: item.schoolSlug,
                        reason: "No partner school exists with that schoolSlug.",
                    },
                };
            }
            const info = (yield schoolInfo_model_1.SchoolInfo.findOne({
                $or: [{ school: school._id }, { slug: school.slug }],
            })
                .select("campusNeeds")
                .lean());
            const needs = Array.isArray(info === null || info === void 0 ? void 0 : info.campusNeeds) ? info.campusNeeds : [];
            const need = needs.find((candidate) => {
                if (remainingOf(candidate) <= 0)
                    return false;
                const productSlug = String(candidate.productSlug || "")
                    .trim()
                    .toLowerCase();
                const itemTitle = String(candidate.itemTitle || "")
                    .trim()
                    .toLowerCase();
                return productSlug === ref || itemTitle === ref;
            });
            if (!need) {
                return {
                    rejection: {
                        kind: item.kind,
                        ref: item.ref,
                        schoolSlug: item.schoolSlug,
                        reason: "That school has no open campus need matching that product slug or title.",
                    },
                };
            }
            const location = locationOf(school);
            const priority = normalizePriority(need.priority);
            const target = Number(need.targetQuantity) || 0;
            const fulfilled = Number(need.fulfilledQuantity) || 0;
            const remaining = remainingOf(need);
            return {
                card: {
                    id: `need:${school.slug}:${String(need.productSlug || need.itemTitle).toLowerCase()}`,
                    kind: "need",
                    ref: String(need.productSlug || need.itemTitle),
                    title: String(need.itemTitle || "Campus need"),
                    subtitle: `${school.name}${[location.city, location.state].filter(Boolean).length > 0
                        ? ` · ${[location.city, location.state].filter(Boolean).join(", ")}`
                        : ""}`,
                    reason,
                    href: `/schools/${school.slug}`,
                    hrefLabel: "View campus need",
                    badges: [
                        `${priority} priority`,
                        `${remaining} of ${target} remaining`,
                        ...(fulfilled > 0 ? [`${fulfilled} fulfilled`] : []),
                    ],
                },
            };
        }
        if (item.kind === "intake") {
            const query = mongoose_1.Types.ObjectId.isValid(rawRef)
                ? { _id: rawRef }
                : { reference: { $regex: `^${escapeRegex(rawRef)}$`, $options: "i" } };
            const draft = (yield ai_intake_models_1.AiIntakeDraft.findOne(query)
                .select("title status reference schoolName documentType source.type totals updatedAt approvedAt")
                .lean());
            if (!draft) {
                return {
                    rejection: {
                        kind: item.kind,
                        ref: item.ref,
                        reason: "No intake draft exists with that id or reference.",
                    },
                };
            }
            const totals = draft.totals || {};
            const status = draft.status === "approved" ? "approved" : "draft";
            const badges = [
                draft.reference || (status === "approved" ? "Approved" : "Draft"),
                `${Number(totals.itemCount) || 0} item${Number(totals.itemCount) === 1 ? "" : "s"}`,
                formatUsd(Number(totals.estimatedTotal) || 0),
            ];
            if ((Number(totals.needsReviewCount) || 0) > 0) {
                badges.push(`${Number(totals.needsReviewCount)} need review`);
            }
            return {
                card: {
                    id: `intake:${draft._id}`,
                    kind: "intake",
                    ref: String(draft._id),
                    title: String(draft.title || "Supply request draft"),
                    subtitle: `${draft.schoolName || "Partner school"} · ${status}`,
                    reason,
                    href: "/dashboard/ai-ops",
                    hrefLabel: "Open AI Ops",
                    badges,
                },
            };
        }
        if (item.kind === "order") {
            const lookup = rawRef;
            const query = mongoose_1.Types.ObjectId.isValid(lookup)
                ? {
                    $or: [
                        { _id: lookup },
                        { orderId: { $regex: `^${escapeRegex(lookup)}$`, $options: "i" } },
                    ],
                }
                : { orderId: { $regex: `^${escapeRegex(lookup)}$`, $options: "i" } };
            const order = (yield order_model_1.Order.findOne(query)
                .select("orderId schoolId orderStatus paymentStatus totalAmount payMonthly name createdAt")
                .lean());
            if (!order) {
                return {
                    rejection: {
                        kind: item.kind,
                        ref: item.ref,
                        reason: "No sponsorship order exists with that id or order number.",
                    },
                };
            }
            const school = order.schoolId
                ? (yield school_model_1.School.findById(order.schoolId)
                    .select("name")
                    .lean())
                : null;
            const orderKey = order.orderId || String(order._id);
            const badges = [
                String(order.orderStatus || "pending"),
                order.paymentStatus ? "Paid" : "Unpaid",
                formatUsd(Number(order.totalAmount) || 0),
            ];
            if (order.payMonthly === "yes")
                badges.push("Monthly");
            return {
                card: {
                    id: `order:${order._id}`,
                    kind: "order",
                    ref: String(orderKey),
                    title: String(order.orderId || `Order ${String(order._id).slice(-6)}`),
                    subtitle: `${(school === null || school === void 0 ? void 0 : school.name) || "Partner school"} · ${order.orderStatus || "pending"}`,
                    reason,
                    href: `/dashboard/orders/${encodeURIComponent(orderKey)}`,
                    hrefLabel: "Open order",
                    badges,
                },
            };
        }
        // kind === "run"
        if (!mongoose_1.Types.ObjectId.isValid(rawRef)) {
            return {
                rejection: {
                    kind: item.kind,
                    ref: item.ref,
                    reason: "Run id must be a valid run identifier.",
                },
            };
        }
        const run = (yield ai_models_1.AiRun.findById(rawRef)
            .select("user role mode status totalTokens latencyMs toolCalls errorCode errorMessage createdAt")
            .lean());
        if (!run) {
            return {
                rejection: {
                    kind: item.kind,
                    ref: item.ref,
                    reason: "No AI run exists with that id.",
                },
            };
        }
        const user = run.user
            ? (yield user_model_1.User.findById(run.user).select("email").lean())
            : null;
        const latency = typeof run.latencyMs === "number" && Number.isFinite(run.latencyMs)
            ? `${Math.round(run.latencyMs)} ms`
            : null;
        const badges = [
            String(run.status || "unknown"),
            `${Number(run.totalTokens) || 0} tokens`,
        ];
        if (latency)
            badges.push(latency);
        if (Array.isArray(run.toolCalls) && run.toolCalls.length > 0) {
            badges.push(`${run.toolCalls.length} tool call${run.toolCalls.length === 1 ? "" : "s"}`);
        }
        if (run.errorCode)
            badges.push(String(run.errorCode));
        return {
            card: {
                id: `run:${run._id}`,
                kind: "run",
                ref: String(run._id),
                title: `${runModeLabel(String(run.mode || ""))} run`,
                subtitle: `${run.status || "unknown"}${(user === null || user === void 0 ? void 0 : user.email) ? ` · ${user.email}` : run.role ? ` · ${run.role}` : ""}`,
                reason,
                href: "/dashboard/ai-ops",
                hrefLabel: "Open AI Ops",
                badges,
            },
        };
    });
}
function emitAdminInsights(rawArgs) {
    return __awaiter(this, void 0, void 0, function* () {
        const parsed = parseArgs(emitInsightsArgsSchema, rawArgs);
        if (!parsed.ok)
            return toolError(parsed.message);
        const args = parsed.data;
        const cards = [];
        const rejected = [];
        const seen = new Set();
        for (const item of args.items) {
            const outcome = yield resolveAdminInsightItem(item);
            if (outcome.rejection) {
                rejected.push(outcome.rejection);
                continue;
            }
            if (outcome.card && !seen.has(outcome.card.id)) {
                seen.add(outcome.card.id);
                cards.push(outcome.card);
            }
        }
        if (cards.length === 0) {
            return {
                ok: false,
                result: {
                    acceptedCount: 0,
                    rejected,
                    note: "No insight cards were emitted. Use exact identifiers from tool results, then call emit_admin_insights again.",
                },
                summary: rejected.length > 0
                    ? "Insight cards did not match live data"
                    : "No insight cards emitted",
            };
        }
        const artifact = {
            id: (0, crypto_1.randomUUID)(),
            kind: "admin_ops",
            intro: truncate(args.intro, 360) ||
                "Here are the admin insights from live EduDrop data.",
            items: cards,
            generatedAt: new Date().toISOString(),
        };
        return {
            ok: true,
            result: { acceptedCount: cards.length, rejected },
            summary: `Prepared ${cards.length} insight card${cards.length === 1 ? "" : "s"}`,
            artifact,
        };
    });
}
function executeAdminTool(name, rawArgs, _ctx) {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            switch (name) {
                case ai_admin_constants_1.ADMIN_TOOL_NAMES.getAiOpsMetrics:
                    return yield getAiOpsMetrics(rawArgs);
                case ai_admin_constants_1.ADMIN_TOOL_NAMES.searchSchools:
                    return yield searchAdminSchools(rawArgs);
                case ai_admin_constants_1.ADMIN_TOOL_NAMES.searchNeeds:
                    return yield searchAdminNeeds(rawArgs);
                case ai_admin_constants_1.ADMIN_TOOL_NAMES.listIntakeDrafts:
                    return yield listIntakeDraftsAdmin(rawArgs);
                case ai_admin_constants_1.ADMIN_TOOL_NAMES.listRuns:
                    return yield listRunsAdmin(rawArgs);
                case ai_admin_constants_1.ADMIN_TOOL_NAMES.listAuditEvents:
                    return yield listAuditEventsAdmin(rawArgs);
                case ai_admin_constants_1.ADMIN_TOOL_NAMES.searchOrders:
                    return yield searchAdminOrders(rawArgs);
                case ai_admin_constants_1.ADMIN_TOOL_NAMES.emitAdminInsights:
                    return yield emitAdminInsights(rawArgs);
                default:
                    return toolError(`Unknown tool: ${name}`);
            }
        }
        catch (error) {
            console.error(`[AI] Admin tool "${name}" failed:`, error);
            return toolError("The admin tool could not complete that lookup.");
        }
    });
}
exports.executeAdminTool = executeAdminTool;
