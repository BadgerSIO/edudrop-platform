import { randomUUID } from "crypto";
import { z } from "zod";
import {
  AI_LIMITS,
  STATE_NAME_TO_CODE,
  TOOL_LABELS,
  TOOL_NAMES,
} from "./ai.constants";
import {
  RecommendationArtifact,
  RecommendationItem,
  RecommendationKind,
} from "./ai.types";
import { GeminiToolDeclaration } from "./ai.provider";
import { School } from "../school/school.model";
import { SchoolInfo } from "../schoolInfo/schoolInfo.model";
import { Product } from "../product/product.model";
import { Category } from "../category/category.model";
import { Order } from "../order/order.model";
import { Donar } from "../donar/donar.model";
import { OrderService } from "../order/order.services";

export interface AiToolContext {
  email: string;
  user: any;
  role: string;
}

export interface ToolOutcome {
  ok: boolean;
  result: unknown;
  summary: string;
  artifact?: RecommendationArtifact;
}

export const DONOR_TOOL_DECLARATIONS: GeminiToolDeclaration[] = [
  {
    name: TOOL_NAMES.searchSchools,
    description:
      "Search active EduDrop partner schools by state, city, or keyword. Returns school slugs, locations, and unmet campus need counts.",
    parameters: {
      type: "OBJECT",
      properties: {
        state: {
          type: "STRING",
          description: "US state name or two-letter code, e.g. Texas or TX.",
        },
        city: { type: "STRING", description: "City name filter." },
        query: {
          type: "STRING",
          description: "Optional keyword matched against school name and description.",
        },
        limit: {
          type: "INTEGER",
          description: "Maximum results to return (1-8).",
        },
      },
    },
  },
  {
    name: TOOL_NAMES.searchUnmetNeeds,
    description:
      "Find specific unmet campus needs where fulfilled quantity is below target quantity. Optionally filter by state, city, item keyword, category, or priority. Returns exact school slugs and product slugs for recommendations.",
    parameters: {
      type: "OBJECT",
      properties: {
        state: {
          type: "STRING",
          description: "US state name or two-letter code, e.g. Texas or TX.",
        },
        city: { type: "STRING", description: "City name filter." },
        query: {
          type: "STRING",
          description:
            "Item keyword such as water dispenser, spring water, sanitizer, or paper towels.",
        },
        category: {
          type: "STRING",
          description: "Product category title or slug, e.g. hydration dispensers.",
        },
        priority: {
          type: "STRING",
          enum: ["high", "medium", "low"],
          description: "Optional campus need priority filter.",
        },
        limit: {
          type: "INTEGER",
          description: "Maximum needs to return (1-10).",
        },
      },
    },
  },
  {
    name: TOOL_NAMES.searchProducts,
    description:
      "Search active products in the EduDrop catalog by keyword, category, and maximum price. Returns exact product slugs, prices, and packaging details.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: {
          type: "STRING",
          description: "Keyword such as water dispenser, spring water, or sanitizer.",
        },
        category: {
          type: "STRING",
          description: "Product category title or slug.",
        },
        maxPrice: {
          type: "NUMBER",
          description: "Maximum effective unit price in USD.",
        },
        limit: {
          type: "INTEGER",
          description: "Maximum products to return (1-8).",
        },
      },
    },
  },
  {
    name: TOOL_NAMES.getSchoolDetails,
    description:
      "Get full details for one partner school by its exact slug, including its campus needs and funding progress.",
    parameters: {
      type: "OBJECT",
      properties: {
        slug: {
          type: "STRING",
          description: "Exact school slug returned by search_schools.",
        },
      },
      required: ["slug"],
    },
  },
  {
    name: TOOL_NAMES.getMyImpact,
    description:
      "Get the signed-in donor's verified donation summary: total given, paid orders, supported schools, recurring plans, recent orders, and unmet needs at supported schools.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  {
    name: TOOL_NAMES.emitRecommendations,
    description:
      "Render canonical clickable recommendation cards in the donor UI. Call this after researching concrete schools, products, or unmet needs. Use exact slugs from tool results and never invent data.",
    parameters: {
      type: "OBJECT",
      properties: {
        intro: {
          type: "STRING",
          description: "One short introductory sentence for the cards.",
        },
        items: {
          type: "ARRAY",
          description: "Up to 6 recommendation cards.",
          items: {
            type: "OBJECT",
            properties: {
              kind: {
                type: "STRING",
                enum: ["school", "product", "need"],
                description:
                  "Use 'need' for a specific unmet campus need, 'school' for a whole school, or 'product' for a catalog product.",
              },
              slug: {
                type: "STRING",
                description:
                  "Exact school slug for kind=school, product slug for kind=product, or the need's productSlug for kind=need.",
              },
              schoolSlug: {
                type: "STRING",
                description:
                  "Required when kind=need: the exact school slug for that campus need.",
              },
              reason: {
                type: "STRING",
                description:
                  "One concise factual sentence explaining why this item fits the donor's request.",
              },
            },
            required: ["kind", "slug", "reason"],
          },
        },
      },
      required: ["intro", "items"],
    },
  },
];

export function getToolLabel(name: string): string {
  return TOOL_LABELS[name] || "Using a tool";
}

export function summarizeToolArgs(name: string, args: unknown): string {
  const safeArgs = args && typeof args === "object" ? (args as Record<string, unknown>) : {};
  const parts: string[] = [];
  const push = (key: string, label: string) => {
    const value = safeArgs[key];
    if (typeof value === "string" && value.trim()) {
      parts.push(`${label}: ${value.trim().slice(0, 48)}`);
    } else if (typeof value === "number") {
      parts.push(`${label}: ${value}`);
    }
  };

  if (name === TOOL_NAMES.searchSchools) {
    push("state", "State");
    push("city", "City");
    push("query", "Keyword");
  } else if (name === TOOL_NAMES.searchUnmetNeeds) {
    push("state", "State");
    push("city", "City");
    push("query", "Keyword");
    push("category", "Category");
    push("priority", "Priority");
  } else if (name === TOOL_NAMES.searchProducts) {
    push("query", "Keyword");
    push("category", "Category");
    push("maxPrice", "Max price");
  } else if (name === TOOL_NAMES.getSchoolDetails) {
    push("slug", "School");
  } else if (name === TOOL_NAMES.emitRecommendations) {
    const items = Array.isArray(safeArgs.items) ? safeArgs.items.length : 0;
    parts.push(`${items} card${items === 1 ? "" : "s"}`);
  }

  return parts.join(" · ").slice(0, 140);
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "of",
  "for",
  "and",
  "or",
  "in",
  "on",
  "at",
  "to",
  "with",
  "by",
  "from",
  "is",
  "are",
]);

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeStateCode(input?: string | null): string | null {
  if (!input) return null;
  const cleaned = String(input)
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!cleaned) return null;
  if (STATE_NAME_TO_CODE[cleaned]) return STATE_NAME_TO_CODE[cleaned];
  if (/^[a-z]{2}$/.test(cleaned)) return cleaned.toUpperCase();

  const segments = cleaned.split(",").map((segment) => segment.trim());
  const last = segments[segments.length - 1];
  if (last && STATE_NAME_TO_CODE[last]) return STATE_NAME_TO_CODE[last];
  if (last && /^[a-z]{2}$/.test(last)) return last.toUpperCase();

  return cleaned.toUpperCase();
}

function tokenize(input?: string | null): string[] {
  return String(input || "")
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .map((token) => token.replace(/^\.+|\.+$/g, ""))
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token));
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function formatCurrency(value: number): string {
  const numeric = Number(value) || 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

function truncate(value: string | undefined | null, max: number): string {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function effectivePrice(product: any): number {
  const price = Number(product?.price || 0);
  const salePrice = Number(product?.salePrice);
  if (product?.sale && Number.isFinite(salePrice) && salePrice > 0) {
    return roundMoney(salePrice);
  }
  return roundMoney(price);
}

function isProductActive(product: any): boolean {
  if (!product || product.isDeleted === true) return false;
  if (product.active === false) return false;
  const status = product.status;
  if (status && status !== "active") return false;
  return true;
}

function isSchoolActive(school: any): boolean {
  if (!school || school.isDeleted === true) return false;
  if (school.active === false) return false;
  if (school.status === "archived" || school.status === "suspended") return false;
  return true;
}

function schoolLocation(school: any): { city: string; state: string } {
  return {
    city: String(school?.address?.city || "").trim(),
    state: String(school?.address?.state || "").trim(),
  };
}

function productUnitLabel(product: any): string {
  return product?.packagingType === "Single" ? "item" : "case";
}

function normalizePriority(value: unknown): "high" | "medium" | "low" {
  return value === "high" || value === "low" ? value : "medium";
}

function priorityRank(priority: unknown): number {
  const normalized = normalizePriority(priority);
  if (normalized === "high") return 0;
  if (normalized === "medium") return 1;
  return 2;
}

function getRemaining(need: any): number {
  const target = Number(need?.targetQuantity || 0);
  const fulfilled = Number(need?.fulfilledQuantity || 0);
  return Math.max(0, target - fulfilled);
}

function toolError(message: string): ToolOutcome {
  return {
    ok: false,
    result: { error: message },
    summary: message,
  };
}

// ---------------------------------------------------------------------------
// Tool argument schemas
// ---------------------------------------------------------------------------

const searchSchoolsArgs = z.object({
  state: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  query: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(8).optional(),
});

const searchNeedsArgs = z.object({
  state: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  query: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  limit: z.coerce.number().int().min(1).max(10).optional(),
});

const searchProductsArgs = z.object({
  query: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  maxPrice: z.coerce.number().min(0).max(100000).optional(),
  limit: z.coerce.number().int().min(1).max(8).optional(),
});

const schoolDetailsArgs = z.object({
  slug: z.string().trim().min(1).max(140),
});

const emitRecommendationsArgs = z.object({
  intro: z.string().trim().max(400).optional().default(""),
  items: z
    .array(
      z.object({
        kind: z.enum(["school", "product", "need"]),
        slug: z.string().trim().min(1).max(140),
        schoolSlug: z.string().trim().max(140).optional(),
        reason: z.string().trim().min(1).max(280),
      })
    )
    .min(1)
    .max(AI_LIMITS.maxRecommendations),
});

function parseArgs<T extends z.ZodTypeAny>(
  schema: T,
  rawArgs: unknown
): { ok: true; data: z.infer<T> } | { ok: false; message: string } {
  const parsed = schema.safeParse(
    rawArgs && typeof rawArgs === "object" ? rawArgs : {}
  );
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: issue
        ? `Invalid arguments: ${issue.path.join(".") || "input"} ${issue.message}`
        : "Invalid arguments",
    };
  }
  return { ok: true, data: parsed.data };
}

// ---------------------------------------------------------------------------
// Data loaders (small read-only catalogs; normalized for legacy seed fields)
// ---------------------------------------------------------------------------

async function loadCategories(): Promise<Map<string, any>> {
  const categories = (await Category.find({}).lean()) as any[];
  const map = new Map<string, any>();
  for (const category of categories) {
    map.set(String(category._id), category);
  }
  return map;
}

async function loadActiveSchools(): Promise<any[]> {
  const schools = (await School.find({ isDeleted: { $ne: true } })
    .sort({ name: 1 })
    .lean()) as any[];
  return schools.filter(isSchoolActive);
}

async function loadSchoolInfos(): Promise<any[]> {
  return (await SchoolInfo.find({}).lean()) as any[];
}

function buildSchoolInfoMaps(infos: any[]): {
  bySchoolId: Map<string, any>;
  bySlug: Map<string, any>;
} {
  const bySchoolId = new Map<string, any>();
  const bySlug = new Map<string, any>();
  for (const info of infos) {
    if (info?.school) bySchoolId.set(String(info.school), info);
    if (info?.slug) bySlug.set(String(info.slug).toLowerCase(), info);
  }
  return { bySchoolId, bySlug };
}

function getInfoForSchool(
  school: any,
  maps: { bySchoolId: Map<string, any>; bySlug: Map<string, any> }
): any | null {
  return (
    maps.bySchoolId.get(String(school._id)) ||
    maps.bySlug.get(String(school.slug || "").toLowerCase()) ||
    null
  );
}

function loadActiveProducts(): Promise<any[]> {
  return Product.find({ isDeleted: { $ne: true } })
    .sort({ title: 1 })
    .lean()
    .then((products) => (products as any[]).filter(isProductActive));
}

function categoryText(product: any, categoryMap: Map<string, any>): string {
  const category = categoryMap.get(String(product?.category || ""));
  return `${category?.title || ""} ${category?.slug || ""}`.trim();
}

function locationMatches(
  school: any,
  stateCode: string | null,
  city?: string
): boolean {
  const location = schoolLocation(school);
  if (
    stateCode &&
    String(location.state || "").trim().toUpperCase() !== stateCode
  ) {
    return false;
  }
  if (city) {
    const cityTokens = tokenize(city);
    const haystack = location.city.toLowerCase();
    if (cityTokens.length > 0 && !cityTokens.every((token) => haystack.includes(token))) {
      return false;
    }
  }
  return true;
}

function buildNeedRecord(
  school: any,
  need: any,
  product: any | null,
  categoryMap: Map<string, any>
): any {
  const target = Number(need?.targetQuantity || 0);
  const fulfilled = Number(need?.fulfilledQuantity || 0);
  const remaining = Math.max(0, target - fulfilled);
  const unitPrice = product ? effectivePrice(product) : null;
  const productSlug = String(need?.productSlug || product?.slug || "").trim();
  const category = product ? categoryMap.get(String(product.category)) : null;

  return {
    school: {
      slug: school.slug,
      name: school.name,
      ...schoolLocation(school),
    },
    need: {
      itemTitle: need?.itemTitle || product?.title || "Campus need",
      productSlug,
      targetQuantity: target,
      fulfilledQuantity: fulfilled,
      remainingQuantity: remaining,
      priority: normalizePriority(need?.priority),
      progressPercent:
        target > 0 ? Math.min(100, Math.round((fulfilled / target) * 100)) : 0,
    },
    product: product
      ? {
          slug: product.slug,
          title: product.title,
          effectivePrice: unitPrice,
          packagingType: product.packagingType || "Case",
          category: category?.title || null,
          imageUrl: product.productImage || null,
        }
      : null,
    estimatedCostToFulfill:
      unitPrice !== null ? roundMoney(unitPrice * remaining) : null,
    recommendationHint: {
      kind: "need",
      slug: productSlug,
      schoolSlug: school.slug,
    },
  };
}

// ---------------------------------------------------------------------------
// Tool implementations
// ---------------------------------------------------------------------------

async function searchSchools(rawArgs: unknown): Promise<ToolOutcome> {
  const parsed = parseArgs(searchSchoolsArgs, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);

  const args = parsed.data;
  const stateCode = normalizeStateCode(args.state);
  const limit = args.limit ?? 6;
  const queryTokens = tokenize(args.query);

  const [schools, infos] = await Promise.all([
    loadActiveSchools(),
    loadSchoolInfos(),
  ]);
  const infoMaps = buildSchoolInfoMaps(infos);

  const matches = schools.filter((school) => {
    if (!locationMatches(school, stateCode, args.city)) return false;
    if (queryTokens.length === 0) return true;
    const info = getInfoForSchool(school, infoMaps);
    const location = schoolLocation(school);
    const haystack = [
      school.name,
      school.slug,
      location.city,
      location.state,
      info?.shortDescription,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return queryTokens.every((token) => haystack.includes(token));
  });

  const results = matches.slice(0, limit).map((school) => {
    const info = getInfoForSchool(school, infoMaps);
    const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
    const unmet = needs.filter((need: any) => getRemaining(need) > 0);
    const location = schoolLocation(school);
    return {
      slug: school.slug,
      name: school.name,
      city: location.city,
      state: location.state,
      shortDescription: truncate(info?.shortDescription, 220) || null,
      unmetNeedsCount: unmet.length,
      totalUnmetQuantity: unmet.reduce(
        (sum: number, need: any) => sum + getRemaining(need),
        0
      ),
      recommendationHint: {
        kind: "school",
        slug: school.slug,
      },
    };
  });

  return {
    ok: true,
    result: {
      count: results.length,
      totalMatches: matches.length,
      filters: {
        state: stateCode || null,
        city: args.city || null,
        query: args.query || null,
      },
      schools: results,
      ...(results.length === 0
        ? {
            note: "No active partner schools matched those filters. Try a different state or broader keyword.",
          }
        : {}),
    },
    summary:
      results.length > 0
        ? `Found ${results.length} school${results.length === 1 ? "" : "s"}${
            stateCode ? ` in ${stateCode}` : ""
          }`
        : "No partner schools matched",
  };
}

async function searchUnmetNeeds(rawArgs: unknown): Promise<ToolOutcome> {
  const parsed = parseArgs(searchNeedsArgs, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);

  const args = parsed.data;
  const stateCode = normalizeStateCode(args.state);
  const limit = args.limit ?? 8;
  const queryTokens = tokenize(args.query);
  const categoryTokens = tokenize(args.category);

  const [schools, infos, products, categoryMap] = await Promise.all([
    loadActiveSchools(),
    loadSchoolInfos(),
    loadActiveProducts(),
    loadCategories(),
  ]);
  const infoMaps = buildSchoolInfoMaps(infos);
  const productBySlug = new Map<string, any>();
  for (const product of products) {
    productBySlug.set(String(product.slug).toLowerCase(), product);
  }

  const records: any[] = [];
  for (const school of schools) {
    if (!locationMatches(school, stateCode, args.city)) continue;
    const info = getInfoForSchool(school, infoMaps);
    const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
    for (const need of needs) {
      const remaining = getRemaining(need);
      if (remaining <= 0) continue;
      if (args.priority && normalizePriority(need.priority) !== args.priority) {
        continue;
      }
      const productSlug = String(need.productSlug || "").trim().toLowerCase();
      const product = productSlug
        ? productBySlug.get(productSlug) || null
        : null;
      const catText = product ? categoryText(product, categoryMap) : "";
      if (categoryTokens.length > 0) {
        const catHaystack = catText.toLowerCase();
        if (!product || !categoryTokens.every((token) => catHaystack.includes(token))) {
          continue;
        }
      }
      if (queryTokens.length > 0) {
        const location = schoolLocation(school);
        const haystack = [
          need.itemTitle,
          productSlug,
          product?.title,
          product?.description,
          catText,
          school.name,
          location.city,
          location.state,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!queryTokens.every((token) => haystack.includes(token))) continue;
      }
      records.push({ school, need, product, categoryMap });
    }
  }

  records.sort((a, b) => {
    const rankDiff = priorityRank(a.need.priority) - priorityRank(b.need.priority);
    if (rankDiff !== 0) return rankDiff;
    return getRemaining(b.need) - getRemaining(a.need);
  });

  const needs = records
    .slice(0, limit)
    .map(({ school, need, product, categoryMap: catMap }) =>
      buildNeedRecord(school, need, product, catMap)
    );

  return {
    ok: true,
    result: {
      count: needs.length,
      totalMatches: records.length,
      filters: {
        state: stateCode || null,
        city: args.city || null,
        query: args.query || null,
        category: args.category || null,
        priority: args.priority || null,
      },
      needs,
      ...(needs.length === 0
        ? {
            note: "No unmet campus needs matched those filters. Try a different state, keyword, or remove the priority/category filter.",
          }
        : {}),
    },
    summary:
      needs.length > 0
        ? `Found ${needs.length} unmet campus need${needs.length === 1 ? "" : "s"}${
            stateCode ? ` in ${stateCode}` : ""
          }`
        : "No unmet campus needs matched",
  };
}

async function searchProducts(rawArgs: unknown): Promise<ToolOutcome> {
  const parsed = parseArgs(searchProductsArgs, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);

  const args = parsed.data;
  const limit = args.limit ?? 6;
  const queryTokens = tokenize(args.query);
  const categoryTokens = tokenize(args.category);

  const [products, categoryMap] = await Promise.all([
    loadActiveProducts(),
    loadCategories(),
  ]);

  const matches = products.filter((product) => {
    const price = effectivePrice(product);
    if (typeof args.maxPrice === "number" && price > args.maxPrice) return false;
    const catText = categoryText(product, categoryMap);
    if (categoryTokens.length > 0) {
      const catHaystack = catText.toLowerCase();
      if (!categoryTokens.every((token) => catHaystack.includes(token))) {
        return false;
      }
    }
    if (queryTokens.length > 0) {
      const haystack = [
        product.title,
        product.slug,
        product.description,
        product.packagingType,
        catText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!queryTokens.every((token) => haystack.includes(token))) return false;
    }
    return true;
  });

  matches.sort((a, b) => effectivePrice(a) - effectivePrice(b));

  const results = matches.slice(0, limit).map((product) => {
    const effective = effectivePrice(product);
    const category = categoryMap.get(String(product.category));
    return {
      slug: product.slug,
      title: product.title,
      category: category?.title || null,
      effectivePrice: effective,
      regularPrice: roundMoney(Number(product.price || 0)),
      onSale: Boolean(product.sale && effective < Number(product.price || 0)),
      priceUnit: productUnitLabel(product),
      packagingType: product.packagingType || "Case",
      quantityPerCase: product.quantityPerCase ?? null,
      description: truncate(product.description, 200) || null,
      productImage: product.productImage || null,
      recommendationHint: {
        kind: "product",
        slug: product.slug,
      },
    };
  });

  return {
    ok: true,
    result: {
      count: results.length,
      totalMatches: matches.length,
      filters: {
        query: args.query || null,
        category: args.category || null,
        maxPrice: typeof args.maxPrice === "number" ? args.maxPrice : null,
      },
      products: results,
      ...(results.length === 0
        ? {
            note: "No active products matched those filters. Try a broader keyword or a higher maximum price.",
          }
        : {}),
    },
    summary:
      results.length > 0
        ? `Found ${results.length} product${results.length === 1 ? "" : "s"}`
        : "No products matched",
  };
}

async function getSchoolDetails(rawArgs: unknown): Promise<ToolOutcome> {
  const parsed = parseArgs(schoolDetailsArgs, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);

  const slug = parsed.data.slug.toLowerCase();
  const [schools, infos, products, categoryMap] = await Promise.all([
    loadActiveSchools(),
    loadSchoolInfos(),
    loadActiveProducts(),
    loadCategories(),
  ]);
  const school = schools.find(
    (item) => String(item.slug || "").toLowerCase() === slug
  );
  if (!school) {
    return toolError(
      "School not found among active partner schools. Use search_schools to find a valid slug."
    );
  }

  const infoMaps = buildSchoolInfoMaps(infos);
  const info = getInfoForSchool(school, infoMaps);
  const productBySlug = new Map<string, any>();
  for (const product of products) {
    productBySlug.set(String(product.slug).toLowerCase(), product);
  }

  const rawNeeds = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
  const enrichedNeeds = rawNeeds.map((need: any) => {
    const productSlug = String(need.productSlug || "").trim().toLowerCase();
    const product = productSlug ? productBySlug.get(productSlug) || null : null;
    return buildNeedRecord(school, need, product, categoryMap);
  });
  const unmetNeeds = enrichedNeeds.filter(
    (record: any) => record.need.remainingQuantity > 0
  );
  const location = schoolLocation(school);

  const result = {
    school: {
      slug: school.slug,
      name: school.name,
      city: location.city,
      state: location.state,
      address: [
        school.address?.street,
        location.city,
        location.state,
        school.address?.zipCode,
      ]
        .filter(Boolean)
        .join(", "),
      shortDescription: truncate(info?.shortDescription, 500) || null,
      website: info?.schoolWebsiteLink || null,
      principal: info?.principal || null,
      stats: Array.isArray(info?.schoolStats)
        ? info.schoolStats.slice(0, 6).map((stat: any) => stat.title).filter(Boolean)
        : [],
      achievements: Array.isArray(info?.achievements)
        ? info.achievements
            .slice(0, 5)
            .map((item: any) => item.title)
            .filter(Boolean)
        : [],
      amountReceived: roundMoney(Number(school.amountReceived || 0)),
      totalNeedsCount: enrichedNeeds.length,
      unmetNeedsCount: unmetNeeds.length,
    },
    unmetNeeds: unmetNeeds.slice(0, 12),
    allNeeds: enrichedNeeds.slice(0, 12),
    recommendationHint: {
      kind: "school",
      slug: school.slug,
    },
  };

  return {
    ok: true,
    result,
    summary: `${school.name}: ${unmetNeeds.length} unmet need${
      unmetNeeds.length === 1 ? "" : "s"
    }`,
  };
}

async function getMyImpact(ctx: AiToolContext): Promise<ToolOutcome> {
  const email = String(ctx.email || "").trim();
  if (!email) {
    return toolError("Unable to resolve the signed-in donor.");
  }

  const summary = await OrderService.getDonarOrderSummary(email);
  const emailMatcher = {
    $regex: `^${escapeRegex(email)}$`,
    $options: "i",
  };

  const donar = (await Donar.findOne({ email: emailMatcher })
    .select("_id name")
    .lean()) as any;

  const [recentOrders, categories] = await Promise.all([
    Order.find({
      $or: [
        { email: emailMatcher },
        ...(donar?._id ? [{ user: donar._id }] : []),
      ],
    })
      .select(
        "orderId totalAmount orderStatus paymentStatus payMonthly schoolId products.title products.slug products.quantity createdAt"
      )
      .populate("schoolId", "name slug address")
      .sort({ createdAt: -1 })
      .limit(6)
      .lean(),
    loadCategories(),
  ]);

  const supportedSlugs = (summary.schoolAllocation || [])
    .map((allocation: any) => allocation.slug)
    .filter(Boolean);
  const [supportedSchools, infos, products] = await Promise.all([
    supportedSlugs.length
      ? (School.find({ slug: { $in: supportedSlugs }, isDeleted: { $ne: true } })
          .select("slug name address")
          .lean() as Promise<any[]>)
      : Promise.resolve([] as any[]),
    supportedSlugs.length ? loadSchoolInfos() : Promise.resolve([] as any[]),
    supportedSlugs.length ? loadActiveProducts() : Promise.resolve([] as any[]),
  ]);
  const supportedSchoolBySlug = new Map<string, any>();
  for (const school of supportedSchools) {
    supportedSchoolBySlug.set(String(school.slug).toLowerCase(), school);
  }
  const infoMaps = buildSchoolInfoMaps(infos);
  const productBySlug = new Map<string, any>();
  for (const product of products) {
    productBySlug.set(String(product.slug).toLowerCase(), product);
  }

  const topUnmetNeeds: any[] = [];
  for (const allocation of summary.schoolAllocation || []) {
    const school = supportedSchoolBySlug.get(
      String(allocation.slug || "").toLowerCase()
    );
    if (!school) continue;
    const info = getInfoForSchool(school, infoMaps);
    const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
    for (const need of needs) {
      if (getRemaining(need) <= 0) continue;
      const productSlug = String(need.productSlug || "").trim().toLowerCase();
      const product = productBySlug.get(productSlug) || null;
      topUnmetNeeds.push(buildNeedRecord(school, need, product, categories));
    }
  }
  topUnmetNeeds.sort((a, b) => {
    const rankDiff =
      priorityRank(a.need.priority) - priorityRank(b.need.priority);
    if (rankDiff !== 0) return rankDiff;
    return b.need.remainingQuantity - a.need.remainingQuantity;
  });

  const recent = (recentOrders as any[]).map((order) => {
    const schoolObj =
      order.schoolId && typeof order.schoolId === "object" ? order.schoolId : null;
    const productsList = Array.isArray(order.products)
      ? order.products.map((product: any) => ({
          title: product?.title || "Supply item",
          slug: product?.slug || null,
          quantity: Number(product?.quantity || 0),
        }))
      : [];
    return {
      orderId: order.orderId || String(order._id).slice(-6),
      totalAmount: roundMoney(Number(order.totalAmount || 0)),
      orderStatus: order.orderStatus || "pending",
      paymentStatus: Boolean(order.paymentStatus),
      payMonthly: order.payMonthly === "yes",
      school: schoolObj
        ? {
            name: schoolObj.name || "Partner Campus",
            slug: schoolObj.slug || null,
            city: schoolObj.address?.city || "",
            state: schoolObj.address?.state || "",
          }
        : null,
      products: productsList,
      createdAt: order.createdAt
        ? new Date(order.createdAt).toISOString()
        : null,
    };
  });

  const result = {
    donor: {
      firstName: donar?.name?.firstName || null,
    },
    summary: {
      verifiedOrderTotal: summary.verifiedOrderTotal,
      lifetimeTotal: summary.totalDonationAmount,
      paidOrdersCount: summary.paidOrdersCount,
      totalOrders: summary.totalOrders,
      schoolsSupportedCount: summary.schoolsSupportedCount,
      activeMonthlyCount: summary.activeMonthlyCount,
      upcomingRenewalDate: summary.upcomingRenewalDate,
      inFlightCount: summary.inFlightCount,
      receivedCount: summary.receivedCount,
      unpaidPendingCount: summary.unpaidPendingCount,
    },
    supportedSchools: (summary.schoolAllocation || []).map((allocation: any) => ({
      slug: allocation.slug || null,
      name: allocation.schoolName,
      city: allocation.city,
      state: allocation.state,
      amount: allocation.amount,
      orderCount: allocation.orderCount,
      recurringCount: allocation.recurringCount,
    })),
    pipelineBreakdown: summary.pipelineBreakdown,
    recentOrders: recent,
    unmetNeedsAtSupportedSchools: topUnmetNeeds.slice(0, 5),
  };

  return {
    ok: true,
    result,
    summary:
      summary.paidOrdersCount > 0
        ? `Verified giving ${formatCurrency(summary.verifiedOrderTotal)} across ${
            summary.paidOrdersCount
          } paid order${summary.paidOrdersCount === 1 ? "" : "s"}`
        : "No paid sponsorships yet",
  };
}

function resolveRecommendationItem(
  item: { kind: RecommendationKind; slug: string; schoolSlug?: string; reason: string },
  context: {
    schoolsBySlug: Map<string, any>;
    infoMaps: { bySchoolId: Map<string, any>; bySlug: Map<string, any> };
    productsBySlug: Map<string, any>;
    categoryMap: Map<string, any>;
  }
): { card?: RecommendationItem; rejection?: Record<string, unknown> } {
  const slug = String(item.slug || "").trim().toLowerCase();
  const reason = truncate(item.reason, 240);

  if (item.kind === "school") {
    const school = context.schoolsBySlug.get(slug);
    if (!school) {
      return {
        rejection: {
          kind: item.kind,
          slug: item.slug,
          reason: "No active partner school exists with that slug.",
        },
      };
    }
    const info = getInfoForSchool(school, context.infoMaps);
    const location = schoolLocation(school);
    const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
    const unmet = needs.filter((need: any) => getRemaining(need) > 0);
    const totalRemaining = unmet.reduce(
      (sum: number, need: any) => sum + getRemaining(need),
      0
    );

    return {
      card: {
        id: `school:${school.slug}`,
        kind: "school",
        slug: school.slug,
        title: school.name,
        subtitle: [location.city, location.state].filter(Boolean).join(", "),
        description: truncate(info?.shortDescription, 200) || undefined,
        reason,
        href: `/schools/${school.slug}`,
        hrefLabel: "View school",
        imageUrl: info?.featuredImage || info?.schoolLogo || undefined,
        category: "Partner school",
        badges: [
          unmet.length > 0
            ? `${unmet.length} unmet campus need${unmet.length === 1 ? "" : "s"}`
            : "All campus needs met",
          `${totalRemaining} item${totalRemaining === 1 ? "" : "s"} still needed`,
        ],
      },
    };
  }

  if (item.kind === "product") {
    const product = context.productsBySlug.get(slug);
    if (!product) {
      return {
        rejection: {
          kind: item.kind,
          slug: item.slug,
          reason: "No active product exists with that slug.",
        },
      };
    }
    const effective = effectivePrice(product);
    const category = context.categoryMap.get(String(product.category));
    return {
      card: {
        id: `product:${product.slug}`,
        kind: "product",
        slug: product.slug,
        title: product.title,
        subtitle: category?.title || "Catalog product",
        description: truncate(product.description, 190) || undefined,
        reason,
        href: `/products/${product.slug}`,
        hrefLabel: "View product",
        imageUrl: product.productImage || undefined,
        price: effective,
        priceLabel: `${formatCurrency(effective)} / ${productUnitLabel(product)}`,
        category: category?.title || "Catalog product",
      },
    };
  }

  // kind === "need"
  const schoolSlug = String(item.schoolSlug || "").trim().toLowerCase();
  if (!schoolSlug) {
    return {
      rejection: {
        kind: item.kind,
        slug: item.slug,
        reason: "schoolSlug is required for kind=need.",
      },
    };
  }
  const school = context.schoolsBySlug.get(schoolSlug);
  if (!school) {
    return {
      rejection: {
        kind: item.kind,
        slug: item.slug,
        schoolSlug: item.schoolSlug,
        reason: "No active partner school exists with that schoolSlug.",
      },
    };
  }
  const info = getInfoForSchool(school, context.infoMaps);
  const needs = Array.isArray(info?.campusNeeds) ? info.campusNeeds : [];
  const need = needs.find(
    (candidate: any) =>
      String(candidate.productSlug || "").trim().toLowerCase() === slug &&
      getRemaining(candidate) > 0
  );
  if (!need) {
    return {
      rejection: {
        kind: item.kind,
        slug: item.slug,
        schoolSlug: item.schoolSlug,
        reason:
          "That school has no open campus need for the given product slug.",
      },
    };
  }
  const product = context.productsBySlug.get(slug);
  if (!product) {
    return {
      rejection: {
        kind: item.kind,
        slug: item.slug,
        schoolSlug: item.schoolSlug,
        reason: "The product for this campus need is not in the active catalog.",
      },
    };
  }
  const target = Number(need.targetQuantity || 0);
  const fulfilled = Number(need.fulfilledQuantity || 0);
  const remaining = Math.max(0, target - fulfilled);
  const effective = effectivePrice(product);
  const location = schoolLocation(school);
  const category = context.categoryMap.get(String(product.category));
  const priority = normalizePriority(need.priority);

  return {
    card: {
      id: `need:${school.slug}:${product.slug}`,
      kind: "need",
      slug: product.slug,
      schoolSlug: school.slug,
      title: product.title,
      subtitle: `${school.name} · ${[location.city, location.state]
        .filter(Boolean)
        .join(", ")}`,
      description: truncate(product.description, 180) || undefined,
      reason,
      href: `/schools/${school.slug}`,
      hrefLabel: "View campus need",
      imageUrl: product.productImage || info?.featuredImage || undefined,
      price: effective,
      priceLabel: `${formatCurrency(effective)} / ${productUnitLabel(product)}`,
      estimatedCost: roundMoney(effective * remaining),
      category: category?.title || "Campus need",
      priority,
      progress: {
        fulfilledQuantity: fulfilled,
        targetQuantity: target,
        remainingQuantity: remaining,
        percent:
          target > 0 ? Math.min(100, Math.round((fulfilled / target) * 100)) : 0,
      },
    },
  };
}

async function emitRecommendations(rawArgs: unknown): Promise<ToolOutcome> {
  const parsed = parseArgs(emitRecommendationsArgs, rawArgs);
  if (!parsed.ok) return toolError(parsed.message);

  const args = parsed.data;
  const [schools, infos, products, categoryMap] = await Promise.all([
    loadActiveSchools(),
    loadSchoolInfos(),
    loadActiveProducts(),
    loadCategories(),
  ]);
  const schoolsBySlug = new Map<string, any>();
  for (const school of schools) {
    schoolsBySlug.set(String(school.slug || "").toLowerCase(), school);
  }
  const infoMaps = buildSchoolInfoMaps(infos);
  const productsBySlug = new Map<string, any>();
  for (const product of products) {
    productsBySlug.set(String(product.slug || "").toLowerCase(), product);
  }

  const cards: RecommendationItem[] = [];
  const rejected: Record<string, unknown>[] = [];
  const seen = new Set<string>();

  for (const item of args.items) {
    const outcome = resolveRecommendationItem(item, {
      schoolsBySlug,
      infoMaps,
      productsBySlug,
      categoryMap,
    });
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
        note: "No cards were emitted. Use exact slugs and open needs from the tool results, then call emit_recommendations again.",
      },
      summary: rejected.length > 0 ? "Recommendation items did not match live data" : "No recommendations emitted",
    };
  }

  const artifact: RecommendationArtifact = {
    id: randomUUID(),
    kind: "recommendations",
    intro:
      truncate(args.intro, 360) ||
      "Here are the best matches from EduDrop's live data.",
    items: cards,
    generatedAt: new Date().toISOString(),
  };

  return {
    ok: true,
    result: {
      acceptedCount: cards.length,
      rejected,
    },
    summary: `Prepared ${cards.length} recommendation card${cards.length === 1 ? "" : "s"}`,
    artifact,
  };
}

export async function executeDonorTool(
  name: string,
  rawArgs: unknown,
  ctx: AiToolContext
): Promise<ToolOutcome> {
  switch (name) {
    case TOOL_NAMES.searchSchools:
      return searchSchools(rawArgs);
    case TOOL_NAMES.searchUnmetNeeds:
      return searchUnmetNeeds(rawArgs);
    case TOOL_NAMES.searchProducts:
      return searchProducts(rawArgs);
    case TOOL_NAMES.getSchoolDetails:
      return getSchoolDetails(rawArgs);
    case TOOL_NAMES.getMyImpact:
      return getMyImpact(ctx);
    case TOOL_NAMES.emitRecommendations:
      return emitRecommendations(rawArgs);
    default:
      return toolError(`Unknown tool: ${name}`);
  }
}
