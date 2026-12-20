import { randomUUID } from "crypto";
import { Types } from "mongoose";
import { z } from "zod";
import {
  ADMIN_INSIGHT_KINDS,
  ADMIN_LIMITS,
  ADMIN_OPS_RANGES,
  ADMIN_TOOL_LABELS,
  ADMIN_TOOL_NAMES,
  AdminInsightKind,
  AdminOpsRange,
} from "./ai.admin.constants";
import { getAdminAiOpsOverview, sanitizeAuditMetadata } from "./ai.admin.service";
import { AdminInsightArtifact, AdminInsightItem } from "./ai.admin.types";
import { AI_RUN_MODES, AI_RUN_STATUSES, AI_ROLES, STATE_NAME_TO_CODE } from "./ai.constants";
import { AiAuditLog, AiFeedback, AiRun } from "./ai.models";
import { AiIntakeDraft } from "./ai.intake.models";
import { GeminiToolDeclaration } from "./ai.provider";
import { School } from "../school/school.model";
import { SchoolInfo } from "../schoolInfo/schoolInfo.model";
import { Bursar } from "../bursar/bursar.model";
import { Product } from "../product/product.model";
import { Order } from "../order/order.model";
import { User } from "../user/user.model";

export interface AdminToolContext {
  user?: any;
}

export interface AdminToolOutcome {
  ok: boolean;
  result: unknown;
  summary: string;
  artifact?: AdminInsightArtifact;
}

function toolError(message: string): AdminToolOutcome {
  return {
    ok: false,
    result: { error: message },
    summary: "Lookup failed",
  };
}

function truncate(value: unknown, max: number): string {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function formatUsd(value: number): string {
  const numeric = Number(value) || 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

function effectivePrice(product: any): number {
  const salePrice = Number(product?.salePrice);
  if (product?.sale && Number.isFinite(salePrice) && salePrice > 0) {
    return roundMoney(salePrice);
  }
  return roundMoney(Number(product?.price) || 0);
}

function remainingOf(need: any): number {
  return Math.max(
    0,
    (Number(need?.targetQuantity) || 0) -
      (Number(need?.fulfilledQuantity) || 0)
  );
}

function priorityRank(priority: unknown): number {
  const value = String(priority || "medium").toLowerCase();
  if (value === "high") return 0;
  if (value === "medium") return 1;
  return 2;
}

function normalizePriority(value: unknown): "high" | "medium" | "low" {
  const normalized = String(value || "").toLowerCase();
  if (normalized === "high" || normalized === "low") return normalized;
  return "medium";
}

function locationOf(school: any): { city: string; state: string } {
  return {
    city: String(school?.address?.city || "").trim(),
    state: String(school?.address?.state || "").trim(),
  };
}

function stateVariants(input?: string | null): string[] {
  const cleaned = String(input || "").trim();
  if (!cleaned) return [];
  const lower = cleaned.toLowerCase();
  const codeFromName = STATE_NAME_TO_CODE[lower];
  const nameFromCode = Object.entries(STATE_NAME_TO_CODE).find(
    ([, code]) => code === cleaned.toUpperCase()
  )?.[0];
  const variants = new Set<string>();
  for (const value of [cleaned, codeFromName, nameFromCode]) {
    if (value && value.trim()) variants.add(value.trim());
  }
  return Array.from(variants);
}

function parseArgs<T extends z.ZodTypeAny>(
  schema: T,
  rawArgs: unknown
): { ok: true; data: z.infer<T> } | { ok: false; message: string } {
  const parsed = schema.safeParse(rawArgs ?? {});
  if (parsed.success) return { ok: true, data: parsed.data };
  const first = parsed.error.issues[0];
  return {
    ok: false,
    message: first
      ? `${first.path.join(".") || "arguments"}: ${first.message}`
      : "Invalid tool arguments",
  };
}

const optionalLimit = (max: number, fallback: number) =>
  z.coerce.number().int().min(1).max(max).optional().default(fallback);

const ADMIN_TOOL_DECLARATIONS_INTERNAL = {
  getAiOpsMetrics: {
    name: ADMIN_TOOL_NAMES.getAiOpsMetrics,
    description:
      "Get AI operations metrics for a time range: run counts, completion and failure rates, token usage, average latency, tool calls, feedback totals, bursar intake counts, usage by mode, and top tools. Use this before answering questions about AI usage, reliability, feedback, or platform AI activity.",
    parameters: {
      type: "OBJECT",
      properties: {
        range: {
          type: "STRING",
          enum: [...ADMIN_OPS_RANGES],
          description: "Time range: 7d, 30d, or all. Defaults to 30d.",
        },
      },
    },
  },
  searchSchools: {
    name: ADMIN_TOOL_NAMES.searchSchools,
    description:
      "Search partner schools across the platform by keyword, state, city, bursar activation status, or whether they have unmet campus needs. Returns exact school slugs, activation and bursar status, and unmet-need counts.",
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
          description:
            "When true, only schools with an active bursar; when false, only inactive bursars.",
        },
        hasUnmetNeeds: {
          type: "BOOLEAN",
          description:
            "When true, only schools with at least one unmet campus need.",
        },
        limit: {
          type: "INTEGER",
          description: "Maximum schools to return (1-10).",
        },
      },
    },
  },
  searchNeeds: {
    name: ADMIN_TOOL_NAMES.searchNeeds,
    description:
      "Find open unmet campus needs across all schools, ordered by priority and remaining quantity. Optionally filter by state, city, item keyword, or priority. Returns exact school slugs and product slugs for insight cards.",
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
    name: ADMIN_TOOL_NAMES.listIntakeDrafts,
    description:
      "List recent bursar intake draft and approved records across schools. Optionally filter by status (draft or approved) or keyword matching title, school name, or INT reference.",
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
    name: ADMIN_TOOL_NAMES.listRuns,
    description:
      "List recent AI runs across all roles with status, user email, token usage, latency, tool call count, error code, and feedback rating. Optionally filter by status or mode.",
    parameters: {
      type: "OBJECT",
      properties: {
        status: {
          type: "STRING",
          enum: [...AI_RUN_STATUSES],
          description: "Filter by run status.",
        },
        mode: {
          type: "STRING",
          enum: [...AI_RUN_MODES],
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
    name: ADMIN_TOOL_NAMES.listAuditEvents,
    description:
      "List recent AI audit events by action prefix, actor role, and limit. Useful for verifying approvals, feedback, intake actions, and admin operations.",
    parameters: {
      type: "OBJECT",
      properties: {
        actionPrefix: {
          type: "STRING",
          description:
            "Action prefix filter such as ai.intake, ai.run, ai.feedback, or ai.admin_run.",
        },
        role: {
          type: "STRING",
          enum: [...AI_ROLES],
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
    name: ADMIN_TOOL_NAMES.searchOrders,
    description:
      "Search sponsorship orders by order status, payment status, or keyword matching order number or donor email. Also returns overall order pipeline counts by status and unpaid count.",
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
    name: ADMIN_TOOL_NAMES.emitAdminInsights,
    description:
      "Render canonical clickable admin insight cards in the Admin Copilot UI. Call after researching schools, needs, intake drafts, orders, or AI runs. Use exact identifiers returned by your tools; never invent data.",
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
                enum: [...ADMIN_INSIGHT_KINDS],
                description:
                  "Use 'school' for a partner school, 'need' for an open campus need, 'intake' for a bursar intake draft, 'order' for a sponsorship order, or 'run' for an AI run.",
              },
              ref: {
                type: "STRING",
                description:
                  "School slug for kind=school; productSlug or item title for kind=need; intake draft id or INT reference for kind=intake; orderId or id for kind=order; run id for kind=run.",
              },
              schoolSlug: {
                type: "STRING",
                description:
                  "Required when kind=need: exact school slug for that campus need.",
              },
              reason: {
                type: "STRING",
                description:
                  "One concise factual sentence explaining why this item matters for the admin's question.",
              },
            },
            required: ["kind", "ref", "reason"],
          },
        },
      },
      required: ["intro", "items"],
    },
  },
} satisfies Record<string, GeminiToolDeclaration>;

export const ADMIN_TOOL_DECLARATIONS: GeminiToolDeclaration[] = Object.values(
  ADMIN_TOOL_DECLARATIONS_INTERNAL
);

export function getAdminToolLabel(name: string): string {
  return ADMIN_TOOL_LABELS[name] || "Using an admin tool";
}

export function summarizeAdminToolArgs(name: string, args: unknown): string {
  const safeArgs =
    args && typeof args === "object" ? (args as Record<string, unknown>) : {};
  const parts: string[] = [];
  const push = (key: string, label: string) => {
    const value = safeArgs[key];
    if (typeof value === "string" && value.trim()) {
      parts.push(`${label}: ${value.trim().slice(0, 48)}`);
    } else if (typeof value === "number") {
      parts.push(`${label}: ${value}`);
    } else if (typeof value === "boolean") {
      parts.push(`${label}: ${value ? "yes" : "no"}`);
    }
  };

  if (name === ADMIN_TOOL_NAMES.getAiOpsMetrics) {
    push("range", "Range");
  } else if (name === ADMIN_TOOL_NAMES.searchSchools) {
    push("state", "State");
    push("city", "City");
    push("query", "Keyword");
    push("bursarActive", "Bursar active");
    push("hasUnmetNeeds", "Has needs");
  } else if (name === ADMIN_TOOL_NAMES.searchNeeds) {
    push("state", "State");
    push("city", "City");
    push("query", "Keyword");
    push("priority", "Priority");
  } else if (name === ADMIN_TOOL_NAMES.listIntakeDrafts) {
    push("status", "Status");
    push("query", "Keyword");
  } else if (name === ADMIN_TOOL_NAMES.listRuns) {
    push("status", "Status");
    push("mode", "Mode");
  } else if (name === ADMIN_TOOL_NAMES.listAuditEvents) {
    push("actionPrefix", "Action");
    push("role", "Role");
  } else if (name === ADMIN_TOOL_NAMES.searchOrders) {
    push("status", "Status");
    push("paymentStatus", "Paid");
    push("query", "Keyword");
  } else if (name === ADMIN_TOOL_NAMES.emitAdminInsights) {
    const count = Array.isArray(safeArgs.items) ? safeArgs.items.length : 0;
    parts.push(`${count} card${count === 1 ? "" : "s"}`);
  }

  return parts.join(" · ").slice(0, 140);
}

const metricsArgsSchema = z.object({
  range: z.enum(ADMIN_OPS_RANGES).optional().catch(undefined),
});

async function getAiOpsMetrics(rawArgs: unknown): Promise<AdminToolOutcome> {
  const parsed = parseArgs(metricsArgsSchema, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);
  const range: AdminOpsRange = parsed.data.range || "30d";
  const overview = await getAdminAiOpsOverview(range);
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
    summary: `${overview.runs.total} run${
      overview.runs.total === 1 ? "" : "s"
    } · ${
      overview.runs.successRate === null
        ? "no finished runs"
        : `${overview.runs.successRate}% success`
    }`,
  };
}

const schoolsArgsSchema = z.object({
  query: z.string().trim().max(120).optional(),
  state: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  bursarActive: z.boolean().optional().catch(undefined),
  hasUnmetNeeds: z.boolean().optional().catch(undefined),
  limit: optionalLimit(10, 6),
});

function buildSchoolLocationQuery(args: {
  state?: string;
  city?: string;
}): Record<string, unknown>[] {
  const clauses: Record<string, unknown>[] = [];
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
  if (args.city?.trim()) {
    clauses.push({
      "address.city": {
        $regex: escapeRegex(args.city.trim()),
        $options: "i",
      },
    });
  }
  return clauses;
}

async function searchAdminSchools(
  rawArgs: unknown
): Promise<AdminToolOutcome> {
  const parsed = parseArgs(schoolsArgsSchema, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);
  const args = parsed.data;

  const clauses = buildSchoolLocationQuery(args);
  if (args.query?.trim()) {
    const pattern = escapeRegex(args.query.trim());
    clauses.push({
      $or: [
        { name: { $regex: pattern, $options: "i" } },
        { slug: { $regex: pattern, $options: "i" } },
      ],
    });
  }
  const query: Record<string, unknown> = { isDeleted: { $ne: true } };
  if (clauses.length === 1) Object.assign(query, clauses[0]);
  else if (clauses.length > 1) (query as any).$and = clauses;

  const needsDerivedFilter =
    args.bursarActive !== undefined || args.hasUnmetNeeds !== undefined;
  const schools = (await School.find(query)
    .sort({ name: 1 })
    .limit(needsDerivedFilter ? 60 : args.limit)
    .select("name slug address active status bursar isDeleted")
    .lean()) as any[];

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
    .filter((value: unknown) => value && Types.ObjectId.isValid(String(value)));
  const [infos, bursars] = await Promise.all([
    SchoolInfo.find({ school: { $in: schoolIds } })
      .select("school slug schoolName campusNeeds")
      .lean() as Promise<any[]>,
    bursarIds.length > 0
      ? (Bursar.find({ _id: { $in: bursarIds } })
          .select("name active enabled school")
          .lean() as Promise<any[]>)
      : Promise.resolve([]),
  ]);

  const infoBySchoolId = new Map<string, any>();
  const infoBySlug = new Map<string, any>();
  for (const info of infos) {
    if (info?.school) infoBySchoolId.set(String(info.school), info);
    if (info?.slug) infoBySlug.set(String(info.slug).toLowerCase(), info);
  }
  const bursarById = new Map<string, any>();
  for (const bursar of bursars) {
    if (bursar?._id) bursarById.set(String(bursar._id), bursar);
  }

  const rows = schools.map((school) => {
    const info =
      infoBySchoolId.get(String(school._id)) ||
      infoBySlug.get(String(school.slug || "").toLowerCase());
    const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
    const openNeeds = needs.filter((need: any) => remainingOf(need) > 0);
    const urgentNeeds = openNeeds.filter(
      (need: any) => normalizePriority(need.priority) === "high"
    );
    const remainingQuantity = openNeeds.reduce(
      (sum: number, need: any) => sum + remainingOf(need),
      0
    );
    const bursar = school.bursar
      ? bursarById.get(String(school.bursar))
      : undefined;
    const bursarName = bursar
      ? [bursar.name?.firstName, bursar.name?.lastName]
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
      bursarActive: Boolean(bursar?.active === true || bursar?.enabled === true),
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
    if (
      args.hasUnmetNeeds !== undefined &&
      (row.openNeedCount > 0) !== args.hasUnmetNeeds
    ) {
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
}

const needsArgsSchema = z.object({
  query: z.string().trim().max(120).optional(),
  state: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  priority: z
    .enum(["high", "medium", "low"])
    .optional()
    .catch(undefined),
  limit: optionalLimit(12, 8),
});

async function searchAdminNeeds(rawArgs: unknown): Promise<AdminToolOutcome> {
  const parsed = parseArgs(needsArgsSchema, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);
  const args = parsed.data;

  const clauses = buildSchoolLocationQuery(args);
  const schoolQuery: Record<string, unknown> = { isDeleted: { $ne: true } };
  if (clauses.length === 1) Object.assign(schoolQuery, clauses[0]);
  else if (clauses.length > 1) (schoolQuery as any).$and = clauses;

  const schools = (await School.find(schoolQuery)
    .sort({ name: 1 })
    .limit(80)
    .select("name slug address active status")
    .lean()) as any[];
  if (schools.length === 0) {
    return {
      ok: true,
      result: { count: 0, needs: [] },
      summary: "No schools matched those filters",
    };
  }

  const schoolIds = schools.map((school) => school._id);
  const [infos, products] = await Promise.all([
    SchoolInfo.find({ school: { $in: schoolIds } })
      .select("school slug campusNeeds")
      .lean() as Promise<any[]>,
    Product.find({ isDeleted: { $ne: true } })
      .select("slug title price sale salePrice packagingType")
      .lean() as Promise<any[]>,
  ]);

  const infoBySchoolId = new Map<string, any>();
  const infoBySlug = new Map<string, any>();
  for (const info of infos) {
    if (info?.school) infoBySchoolId.set(String(info.school), info);
    if (info?.slug) infoBySlug.set(String(info.slug).toLowerCase(), info);
  }
  const productBySlug = new Map<string, any>();
  for (const product of products) {
    if (product?.slug) {
      productBySlug.set(String(product.slug).toLowerCase(), product);
    }
  }

  const keyword = args.query?.trim().toLowerCase() || "";
  const rows: any[] = [];
  for (const school of schools) {
    const info =
      infoBySchoolId.get(String(school._id)) ||
      infoBySlug.get(String(school.slug || "").toLowerCase());
    const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
    const location = locationOf(school);
    for (const need of needs) {
      const remaining = remainingOf(need);
      if (remaining <= 0) continue;
      const priority = normalizePriority(need.priority);
      if (args.priority && priority !== args.priority) continue;
      const itemTitle = String(need.itemTitle || "Campus need");
      const productSlug = String(need.productSlug || "")
        .trim()
        .toLowerCase();
      if (keyword) {
        const product = productSlug ? productBySlug.get(productSlug) : null;
        const haystack = `${itemTitle} ${productSlug} ${
          product?.title || ""
        }`.toLowerCase();
        if (!haystack.includes(keyword)) continue;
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
        productTitle: product?.title || null,
        priority,
        targetQuantity: Number(need.targetQuantity) || 0,
        fulfilledQuantity: Number(need.fulfilledQuantity) || 0,
        remainingQuantity: remaining,
        unitPrice,
        estimatedRemainingCost:
          unitPrice !== null ? roundMoney(unitPrice * remaining) : null,
      });
    }
  }

  rows.sort(
    (a, b) =>
      priorityRank(a.priority) - priorityRank(b.priority) ||
      b.remainingQuantity - a.remainingQuantity
  );
  const needs = rows.slice(0, args.limit);

  return {
    ok: true,
    result: { count: needs.length, needs },
    summary: `${needs.length} open need${needs.length === 1 ? "" : "s"} found`,
  };
}

const intakeArgsSchema = z.object({
  status: z
    .enum(["draft", "approved"])
    .optional()
    .catch(undefined),
  query: z.string().trim().max(120).optional(),
  limit: optionalLimit(15, 6),
});

async function listIntakeDraftsAdmin(
  rawArgs: unknown
): Promise<AdminToolOutcome> {
  const parsed = parseArgs(intakeArgsSchema, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);
  const args = parsed.data;

  const query: Record<string, unknown> = {};
  if (args.status) query.status = args.status;
  if (args.query?.trim()) {
    const pattern = escapeRegex(args.query.trim());
    query.$or = [
      { title: { $regex: pattern, $options: "i" } },
      { schoolName: { $regex: pattern, $options: "i" } },
      { reference: { $regex: pattern, $options: "i" } },
    ];
  }

  const docs = (await AiIntakeDraft.find(query)
    .sort({ updatedAt: -1 })
    .limit(args.limit)
    .select(
      "title status reference schoolName documentType source.type totals updatedAt approvedAt"
    )
    .lean()) as any[];

  const drafts = docs.map((draft) => {
    const totals = draft.totals || {};
    return {
      id: String(draft._id),
      title: String(draft.title || "Supply request draft"),
      status: draft.status === "approved" ? "approved" : "draft",
      reference: draft.reference || null,
      schoolName: String(draft.schoolName || "Partner school"),
      documentType: String(draft.documentType || "other"),
      sourceType: String(draft.source?.type || "text"),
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
}

const runsArgsSchema = z.object({
  status: z
    .enum(AI_RUN_STATUSES)
    .optional()
    .catch(undefined),
  mode: z
    .enum(AI_RUN_MODES)
    .optional()
    .catch(undefined),
  limit: optionalLimit(ADMIN_LIMITS.maxRunListLimit, 8),
});

async function listRunsAdmin(rawArgs: unknown): Promise<AdminToolOutcome> {
  const parsed = parseArgs(runsArgsSchema, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);
  const args = parsed.data;

  const query: Record<string, unknown> = {};
  if (args.status) query.status = args.status;
  if (args.mode) query.mode = args.mode;

  const docs = (await AiRun.find(query)
    .sort({ createdAt: -1 })
    .limit(args.limit)
    .select(
      "user role mode status totalTokens latencyMs toolCalls errorCode errorMessage createdAt"
    )
    .lean()) as any[];

  const userIds = Array.from(
    new Set(
      docs
        .map((run) => (run.user ? String(run.user) : ""))
        .filter((id) => Types.ObjectId.isValid(id))
    )
  );
  const runIds = docs.map((run) => run._id);
  const [users, feedbackDocs] = await Promise.all([
    userIds.length > 0
      ? (User.find({ _id: { $in: userIds } })
          .select("email")
          .lean() as Promise<any[]>)
      : Promise.resolve([]),
    runIds.length > 0
      ? (AiFeedback.find({ run: { $in: runIds } })
          .select("run rating")
          .lean() as Promise<any[]>)
      : Promise.resolve([]),
  ]);
  const userEmailMap = new Map<string, string>();
  for (const user of users) {
    if (user?._id) userEmailMap.set(String(user._id), String(user.email || ""));
  }
  const feedbackByRun = new Map<string, string>();
  for (const feedback of feedbackDocs) {
    if (feedback?.run && (feedback.rating === "up" || feedback.rating === "down")) {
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
    latencyMs:
      typeof run.latencyMs === "number" && Number.isFinite(run.latencyMs)
        ? Math.round(run.latencyMs)
        : null,
    toolCallCount: Array.isArray(run.toolCalls) ? run.toolCalls.length : 0,
    errorCode: run.errorCode || null,
    errorMessage: run.errorMessage
      ? truncate(run.errorMessage, ADMIN_LIMITS.maxErrorMessageLength)
      : null,
    createdAt: toIso(run.createdAt),
    feedback: feedbackByRun.get(String(run._id)) || null,
  }));

  return {
    ok: true,
    result: { count: runs.length, runs },
    summary: `${runs.length} AI run${runs.length === 1 ? "" : "s"} found`,
  };
}

const auditArgsSchema = z.object({
  actionPrefix: z.string().trim().max(80).optional(),
  role: z
    .enum(AI_ROLES)
    .optional()
    .catch(undefined),
  limit: optionalLimit(15, 10),
});

async function listAuditEventsAdmin(
  rawArgs: unknown
): Promise<AdminToolOutcome> {
  const parsed = parseArgs(auditArgsSchema, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);
  const args = parsed.data;

  const query: Record<string, unknown> = {};
  if (args.actionPrefix?.trim()) {
    query.action = {
      $regex: `^${escapeRegex(args.actionPrefix.trim())}`,
      $options: "i",
    };
  }
  if (args.role) query.actorRole = args.role;

  const docs = (await AiAuditLog.find(query)
    .sort({ createdAt: -1 })
    .limit(args.limit)
    .select("actor actorRole action entityType entityId metadata createdAt")
    .lean()) as any[];

  const actorIds = Array.from(
    new Set(
      docs
        .map((entry) => (entry.actor ? String(entry.actor) : ""))
        .filter((id) => Types.ObjectId.isValid(id))
    )
  );
  const actors =
    actorIds.length > 0
      ? ((await User.find({ _id: { $in: actorIds } })
          .select("email")
          .lean()) as any[])
      : [];
  const actorEmailMap = new Map<string, string>();
  for (const actor of actors) {
    if (actor?._id) {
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
    metadata: sanitizeAuditMetadata(entry.metadata),
    createdAt: toIso(entry.createdAt),
  }));

  return {
    ok: true,
    result: { count: events.length, events },
    summary: `${events.length} audit event${events.length === 1 ? "" : "s"} found`,
  };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

const ordersArgsSchema = z.object({
  status: z
    .enum(["pending", "processing", "on the way", "received"])
    .optional()
    .catch(undefined),
  paymentStatus: z.boolean().optional().catch(undefined),
  query: z.string().trim().max(120).optional(),
  limit: optionalLimit(12, 8),
});

async function searchAdminOrders(rawArgs: unknown): Promise<AdminToolOutcome> {
  const parsed = parseArgs(ordersArgsSchema, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);
  const args = parsed.data;

  const query: Record<string, unknown> = {};
  if (args.status) query.orderStatus = args.status;
  if (args.paymentStatus !== undefined) {
    query.paymentStatus = args.paymentStatus;
  }
  if (args.query?.trim()) {
    const pattern = escapeRegex(args.query.trim());
    query.$or = [
      { orderId: { $regex: pattern, $options: "i" } },
      { email: { $regex: pattern, $options: "i" } },
      { transactionId: { $regex: pattern, $options: "i" } },
    ];
  }

  const docs = (await Order.find(query)
    .sort({ createdAt: -1 })
    .limit(args.limit)
    .select(
      "orderId email name schoolId orderStatus paymentStatus totalAmount payMonthly products createdAt"
    )
    .lean()) as any[];

  const schoolIds = Array.from(
    new Set(
      docs
        .map((order) => (order.schoolId ? String(order.schoolId) : ""))
        .filter((id) => Types.ObjectId.isValid(id))
    )
  );
  const [schools, pipelineRows] = await Promise.all([
    schoolIds.length > 0
      ? (School.find({ _id: { $in: schoolIds } })
          .select("name slug")
          .lean() as Promise<any[]>)
      : Promise.resolve([]),
    Order.aggregate([
      {
        $group: {
          _id: "$orderStatus",
          count: { $sum: 1 },
          unpaid: {
            $sum: { $cond: [{ $eq: ["$paymentStatus", false] }, 1, 0] },
          },
        },
      },
    ]) as Promise<any[]>,
  ]);

  const schoolMap = new Map<string, any>();
  for (const school of schools) {
    if (school?._id) schoolMap.set(String(school._id), school);
  }

  const orders = docs.map((order) => {
    const school = order.schoolId
      ? schoolMap.get(String(order.schoolId))
      : null;
    const donorName = [order.name?.firstName, order.name?.lastName]
      .filter(Boolean)
      .join(" ");
    return {
      id: String(order._id),
      orderId: String(order.orderId || ""),
      donorEmail: String(order.email || ""),
      donorName,
      schoolName: school ? String(school.name || "") : "Partner school",
      schoolSlug: school?.slug ? String(school.slug) : null,
      orderStatus: String(order.orderStatus || "pending"),
      paymentStatus: Boolean(order.paymentStatus),
      totalAmount: roundMoney(Number(order.totalAmount) || 0),
      payMonthly: order.payMonthly === "yes",
      itemCount: Array.isArray(order.products) ? order.products.length : 0,
      createdAt: toIso(order.createdAt),
    };
  });

  const pipeline = ["pending", "processing", "on the way", "received"].map(
    (status) => {
      const row = pipelineRows.find((entry) => entry._id === status);
      return {
        status,
        count: Number(row?.count) || 0,
        unpaid: Number(row?.unpaid) || 0,
      };
    }
  );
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
}

// ---------------------------------------------------------------------------
// Admin insight cards (server-verified from live data)
// ---------------------------------------------------------------------------

const emitInsightsArgsSchema = z.object({
  intro: z.string().trim().max(360).optional().default(""),
  items: z
    .array(
      z.object({
        kind: z.enum(ADMIN_INSIGHT_KINDS),
        ref: z.string().trim().min(1).max(180),
        schoolSlug: z.string().trim().max(140).optional().default(""),
        reason: z.string().trim().max(240).optional().default(""),
      })
    )
    .max(ADMIN_LIMITS.maxInsightItems),
});

function runModeLabel(mode: string): string {
  if (mode === "admin_ops") return "Admin ops";
  if (mode === "donor_search") return "Donor search";
  if (mode === "donor_impact") return "Donor impact";
  return "General";
}

async function resolveAdminInsightItem(item: {
  kind: AdminInsightKind;
  ref: string;
  schoolSlug: string;
  reason: string;
}): Promise<{
  card?: AdminInsightItem;
  rejection?: Record<string, unknown>;
}> {
  const reason =
    truncate(item.reason, 240) || "Verified from live EduDrop platform data.";
  const rawRef = item.ref.trim();
  const ref = rawRef.toLowerCase();

  if (item.kind === "school") {
    const school = (await School.findOne({
      slug: { $regex: `^${escapeRegex(ref)}$`, $options: "i" },
      isDeleted: { $ne: true },
    })
      .select("name slug address active status")
      .lean()) as any;
    if (!school) {
      return {
        rejection: {
          kind: item.kind,
          ref: item.ref,
          reason: "No partner school exists with that slug.",
        },
      };
    }
    const info = (await SchoolInfo.findOne({
      $or: [{ school: school._id }, { slug: school.slug }],
    })
      .select("campusNeeds")
      .lean()) as any;
    const location = locationOf(school);
    const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
    const openNeeds = needs.filter((need: any) => remainingOf(need) > 0);
    const urgentCount = openNeeds.filter(
      (need: any) => normalizePriority(need.priority) === "high"
    ).length;
    const badges = [
      String(school.status || (school.active ? "active" : "pending")),
      openNeeds.length > 0
        ? `${openNeeds.length} open need${openNeeds.length === 1 ? "" : "s"}`
        : "No open needs",
    ];
    if (urgentCount > 0) badges.push(`${urgentCount} high priority`);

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
    const school = (await School.findOne({
      slug: { $regex: `^${escapeRegex(schoolSlug)}$`, $options: "i" },
      isDeleted: { $ne: true },
    })
      .select("name slug address active status")
      .lean()) as any;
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
    const info = (await SchoolInfo.findOne({
      $or: [{ school: school._id }, { slug: school.slug }],
    })
      .select("campusNeeds")
      .lean()) as any;
    const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
    const need = needs.find((candidate: any) => {
      if (remainingOf(candidate) <= 0) return false;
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
          reason:
            "That school has no open campus need matching that product slug or title.",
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
        id: `need:${school.slug}:${String(
          need.productSlug || need.itemTitle
        ).toLowerCase()}`,
        kind: "need",
        ref: String(need.productSlug || need.itemTitle),
        title: String(need.itemTitle || "Campus need"),
        subtitle: `${school.name}${
          [location.city, location.state].filter(Boolean).length > 0
            ? ` · ${[location.city, location.state].filter(Boolean).join(", ")}`
            : ""
        }`,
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
    const query = Types.ObjectId.isValid(rawRef)
      ? { _id: rawRef }
      : { reference: { $regex: `^${escapeRegex(rawRef)}$`, $options: "i" } };
    const draft = (await AiIntakeDraft.findOne(query)
      .select(
        "title status reference schoolName documentType source.type totals updatedAt approvedAt"
      )
      .lean()) as any;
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
      `${Number(totals.itemCount) || 0} item${
        Number(totals.itemCount) === 1 ? "" : "s"
      }`,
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
    const query: Record<string, unknown> = Types.ObjectId.isValid(lookup)
      ? {
          $or: [
            { _id: lookup },
            { orderId: { $regex: `^${escapeRegex(lookup)}$`, $options: "i" } },
          ],
        }
      : { orderId: { $regex: `^${escapeRegex(lookup)}$`, $options: "i" } };
    const order = (await Order.findOne(query)
      .select(
        "orderId schoolId orderStatus paymentStatus totalAmount payMonthly name createdAt"
      )
      .lean()) as any;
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
      ? ((await School.findById(order.schoolId)
          .select("name")
          .lean()) as any)
      : null;
    const orderKey = order.orderId || String(order._id);
    const badges = [
      String(order.orderStatus || "pending"),
      order.paymentStatus ? "Paid" : "Unpaid",
      formatUsd(Number(order.totalAmount) || 0),
    ];
    if (order.payMonthly === "yes") badges.push("Monthly");
    return {
      card: {
        id: `order:${order._id}`,
        kind: "order",
        ref: String(orderKey),
        title: String(order.orderId || `Order ${String(order._id).slice(-6)}`),
        subtitle: `${school?.name || "Partner school"} · ${
          order.orderStatus || "pending"
        }`,
        reason,
        href: `/dashboard/orders/${encodeURIComponent(orderKey)}`,
        hrefLabel: "Open order",
        badges,
      },
    };
  }

  // kind === "run"
  if (!Types.ObjectId.isValid(rawRef)) {
    return {
      rejection: {
        kind: item.kind,
        ref: item.ref,
        reason: "Run id must be a valid run identifier.",
      },
    };
  }
  const run = (await AiRun.findById(rawRef)
    .select(
      "user role mode status totalTokens latencyMs toolCalls errorCode errorMessage createdAt"
    )
    .lean()) as any;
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
    ? ((await User.findById(run.user).select("email").lean()) as any)
    : null;
  const latency =
    typeof run.latencyMs === "number" && Number.isFinite(run.latencyMs)
      ? `${Math.round(run.latencyMs)} ms`
      : null;
  const badges = [
    String(run.status || "unknown"),
    `${Number(run.totalTokens) || 0} tokens`,
  ];
  if (latency) badges.push(latency);
  if (Array.isArray(run.toolCalls) && run.toolCalls.length > 0) {
    badges.push(
      `${run.toolCalls.length} tool call${run.toolCalls.length === 1 ? "" : "s"}`
    );
  }
  if (run.errorCode) badges.push(String(run.errorCode));
  return {
    card: {
      id: `run:${run._id}`,
      kind: "run",
      ref: String(run._id),
      title: `${runModeLabel(String(run.mode || ""))} run`,
      subtitle: `${run.status || "unknown"}${
        user?.email ? ` · ${user.email}` : run.role ? ` · ${run.role}` : ""
      }`,
      reason,
      href: "/dashboard/ai-ops",
      hrefLabel: "Open AI Ops",
      badges,
    },
  };
}

async function emitAdminInsights(
  rawArgs: unknown
): Promise<AdminToolOutcome> {
  const parsed = parseArgs(emitInsightsArgsSchema, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);
  const args = parsed.data;

  const cards: AdminInsightItem[] = [];
  const rejected: Record<string, unknown>[] = [];
  const seen = new Set<string>();

  for (const item of args.items) {
    const outcome = await resolveAdminInsightItem(item);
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
      summary:
        rejected.length > 0
          ? "Insight cards did not match live data"
          : "No insight cards emitted",
    };
  }

  const artifact: AdminInsightArtifact = {
    id: randomUUID(),
    kind: "admin_ops",
    intro:
      truncate(args.intro, 360) ||
      "Here are the admin insights from live EduDrop data.",
    items: cards,
    generatedAt: new Date().toISOString(),
  };

  return {
    ok: true,
    result: { acceptedCount: cards.length, rejected },
    summary: `Prepared ${cards.length} insight card${
      cards.length === 1 ? "" : "s"
    }`,
    artifact,
  };
}

export async function executeAdminTool(
  name: string,
  rawArgs: unknown,
  _ctx?: AdminToolContext
): Promise<AdminToolOutcome> {
  try {
    switch (name) {
      case ADMIN_TOOL_NAMES.getAiOpsMetrics:
        return await getAiOpsMetrics(rawArgs);
      case ADMIN_TOOL_NAMES.searchSchools:
        return await searchAdminSchools(rawArgs);
      case ADMIN_TOOL_NAMES.searchNeeds:
        return await searchAdminNeeds(rawArgs);
      case ADMIN_TOOL_NAMES.listIntakeDrafts:
        return await listIntakeDraftsAdmin(rawArgs);
      case ADMIN_TOOL_NAMES.listRuns:
        return await listRunsAdmin(rawArgs);
      case ADMIN_TOOL_NAMES.listAuditEvents:
        return await listAuditEventsAdmin(rawArgs);
      case ADMIN_TOOL_NAMES.searchOrders:
        return await searchAdminOrders(rawArgs);
      case ADMIN_TOOL_NAMES.emitAdminInsights:
        return await emitAdminInsights(rawArgs);
      default:
        return toolError(`Unknown tool: ${name}`);
    }
  } catch (error) {
    console.error(`[AI] Admin tool "${name}" failed:`, error);
    return toolError("The admin tool could not complete that lookup.");
  }
}
