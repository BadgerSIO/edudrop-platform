import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import config from "../src/config";
import { PublicChatController } from "../src/app/modules/publicChat/publicChat.controller";
import {
  PUBLIC_CHAT_LIMITS,
  PUBLIC_CHAT_TOOL_NAMES,
} from "../src/app/modules/publicChat/publicChat.constants";
import {
  acquirePublicChatRunSlot,
  consumePublicChatRateLimit,
  isPublicChatAvailable,
  releasePublicChatRunSlot,
  resetPublicChatGuardForTests,
} from "../src/app/modules/publicChat/publicChat.guard";
import {
  getTodayBudgetSummary,
  reservePublicChatBudget,
  settlePublicChatBudget,
} from "../src/app/modules/publicChat/publicChat.budget";
import { PublicChatError } from "../src/app/modules/publicChat/publicChat.errors";
import {
  PublicChatBudget,
  PublicChatFeedback,
  PublicChatRun,
} from "../src/app/modules/publicChat/publicChat.models";
import {
  createMockProviderForTests,
  streamPublicChatRun,
} from "../src/app/modules/publicChat/publicChat.orchestrator";
import { PublicChatRoutes } from "../src/app/modules/publicChat/publicChat.route";
import {
  getPublicChatAdminOverview,
  savePublicChatFeedback,
} from "../src/app/modules/publicChat/publicChat.service";
import { executePublicChatTool } from "../src/app/modules/publicChat/publicChat.tools";
import {
  buildProviderMessages,
  calculateClaudeCostUsd,
  sanitizeQuestionForStorage,
} from "../src/app/modules/publicChat/publicChat.utils";
import { PublicChatValidation } from "../src/app/modules/publicChat/publicChat.validation";
import { Category } from "../src/app/modules/category/category.model";
import { Product } from "../src/app/modules/product/product.model";
import { School } from "../src/app/modules/school/school.model";
import { SchoolInfo } from "../src/app/modules/schoolInfo/schoolInfo.model";
import { SiteContent } from "../src/app/modules/cms/cms.model";
import globalErrorHandler from "../src/app/middleware/globalErrorHandler";
import demoGuard from "../src/app/middleware/demoGuard";

let mongod: MongoMemoryServer;

const ORIGINAL_PUBLIC_CHAT_CONFIG = JSON.parse(JSON.stringify(config.publicChat));
const ORIGINAL_ENV = config.env;
const ORIGINAL_DEMO_MODE = config.demoMode;

function restoreConfig() {
  Object.assign(config.publicChat, ORIGINAL_PUBLIC_CHAT_CONFIG);
  config.publicChat.claudePricing = {
    ...ORIGINAL_PUBLIC_CHAT_CONFIG.claudePricing,
  };
  config.env = ORIGINAL_ENV;
  config.demoMode = ORIGINAL_DEMO_MODE;
}

async function clearDatabase() {
  await Promise.all([
    PublicChatRun.deleteMany({}),
    PublicChatFeedback.deleteMany({}),
    PublicChatBudget.deleteMany({}),
    Product.deleteMany({}),
    Category.deleteMany({}),
    School.deleteMany({}),
    SchoolInfo.deleteMany({}),
    SiteContent.deleteMany({}),
  ]);
}

interface SeededIds {
  categoryId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  schoolId: mongoose.Types.ObjectId;
  schoolInfoId: mongoose.Types.ObjectId;
}

async function seedPublicCatalog(): Promise<SeededIds> {
  const category = await Category.create({
    title: "Hydration Dispensers",
    slug: "hydration-dispensers",
    description: "Classroom water dispensers and hydration stations.",
  });
  const product = await Product.create({
    title: "Classroom Water Dispenser",
    slug: "classroom-water-dispenser",
    description:
      "Durable filtered water dispenser designed for classroom hydration stations.",
    category: category._id,
    price: 45,
    productImage: "/uploads/products/classroom-dispenser.webp",
    packagingType: "Case",
    active: true,
    status: "active",
    isDeleted: false,
  });
  await Product.create({
    title: "Spring Water Case",
    slug: "spring-water-case",
    description: "A case of pure spring water bottles for classrooms.",
    category: category._id,
    price: 12,
    productImage: "/uploads/products/spring-water.webp",
    packagingType: "Case",
    active: true,
    status: "active",
    isDeleted: false,
  });
  // Archived and deleted items must never surface in public assistant results.
  await Product.create({
    title: "Archived Water Dispenser",
    slug: "archived-dispenser",
    description: "Should not be returned.",
    category: category._id,
    price: 20,
    productImage: "/uploads/products/archived.webp",
    packagingType: "Case",
    active: true,
    status: "archived",
    isDeleted: false,
  });

  const school = await School.create({
    slug: "oakridge-elementary",
    name: "Oakridge Elementary",
    address: {
      street: "100 Oak Ridge Way",
      city: "Austin",
      state: "TX",
      zipCode: "78701",
    },
    contactNo: "+1 555 010 2000",
    active: true,
    status: "active",
    isDeleted: false,
  });
  await School.create({
    slug: "pending-academy",
    name: "Pending Academy",
    address: { street: "2 Wait St", city: "Dallas", state: "TX" },
    contactNo: "+1 555 010 2001",
    active: false,
    status: "pending",
    isDeleted: false,
  });
  const schoolInfo = await SchoolInfo.create({
    school: school._id,
    slug: school.slug,
    schoolName: school.name,
    shortDescription:
      "A verified partner school serving 420 students with clean classroom water.",
    featuredImage: "/uploads/school/oakridge.webp",
    schoolStats: [{ title: "420 students" }, { title: "18 classrooms" }],
    achievements: [{ title: "Certified Green Campus" }],
    campusNeeds: [
      {
        itemTitle: "Classroom Water Dispenser",
        productSlug: "classroom-water-dispenser",
        targetQuantity: 10,
        fulfilledQuantity: 4,
        priority: "high",
      },
      {
        itemTitle: "Spring Water Case",
        productSlug: "spring-water-case",
        targetQuantity: 8,
        fulfilledQuantity: 8,
        priority: "medium",
      },
    ],
    active: true,
    enabled: true,
  });

  return {
    categoryId: category._id,
    productId: product._id,
    schoolId: school._id,
    schoolInfoId: schoolInfo._id,
  };
}

function createFakeResponse() {
  const chunks: string[] = [];
  const fake: any = {
    writableEnded: false,
    destroyed: false,
    write(chunk: string) {
      chunks.push(String(chunk));
      return true;
    },
    end() {
      fake.writableEnded = true;
    },
    get raw() {
      return chunks.join("");
    },
    events() {
      const raw = chunks.join("");
      const blocks = raw
        .split("\n\n")
        .map((block) => block.trim())
        .filter((block) => block.startsWith("event:"));
      return blocks.map((block) => {
        const lines = block.split("\n");
        const eventLine = lines.find((line) => line.startsWith("event:")) || "";
        const dataLine = lines.find((line) => line.startsWith("data:")) || "";
        return {
          event: eventLine.replace(/^event:\s*/, "").trim(),
          data: dataLine
            ? JSON.parse(dataLine.replace(/^data:\s*/, "").trim())
            : null,
        };
      });
    },
  };
  return fake;
}

function makeReq(ip = "203.0.113.10"): any {
  return { ip, socket: { remoteAddress: ip }, body: {} };
}

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri("public_chat_test"));
});

after(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  restoreConfig();
  resetPublicChatGuardForTests();
  await clearDatabase();
});

describe("Public Assistant validation, sanitization and provider message building", () => {
  test("chat and feedback Zod schemas enforce v1 limits", () => {
    const valid = {
      sessionId: "session_abc-123",
      message: "What schools need water dispensers?",
      history: [{ role: "user", content: "Hi" }],
    };
    assert.equal(
      PublicChatValidation.chatZodSchema.safeParse({ body: valid }).success,
      true
    );
    assert.equal(
      PublicChatValidation.chatZodSchema.safeParse({
        body: { ...valid, message: "x".repeat(1200) },
      }).success,
      true
    );
    assert.equal(
      PublicChatValidation.chatZodSchema.safeParse({
        body: { ...valid, message: "x".repeat(1201) },
      }).success,
      false
    );
    assert.equal(
      PublicChatValidation.chatZodSchema.safeParse({
        body: { ...valid, message: "   " },
      }).success,
      false
    );
    assert.equal(
      PublicChatValidation.chatZodSchema.safeParse({
        body: {
          ...valid,
          history: Array.from({ length: 9 }, () => ({
            role: "user",
            content: "hello",
          })),
        },
      }).success,
      false
    );
    assert.equal(
      PublicChatValidation.chatZodSchema.safeParse({
        body: { ...valid, sessionId: "bad id!" },
      }).success,
      false
    );
    assert.equal(
      PublicChatValidation.feedbackZodSchema.safeParse({
        body: {
          runId: "00000000-0000-4000-8000-000000000000",
          rating: "up",
        },
      }).success,
      true
    );
    assert.equal(
      PublicChatValidation.feedbackZodSchema.safeParse({
        body: { runId: "not-a-uuid", rating: "up" },
      }).success,
      false
    );
    assert.equal(
      PublicChatValidation.feedbackZodSchema.safeParse({
        body: {
          runId: "00000000-0000-4000-8000-000000000000",
          rating: "meh",
        },
      }).success,
      false
    );
  });

  test("stored questions are scrubbed of contact data and capped at 300 chars", () => {
    const raw = `Please email jane.doe@example.com or call +1 (555) 123-4567. Visit https://example.com/private?token=abc about water. ${"z".repeat(
      400
    )}`;
    const sanitized = sanitizeQuestionForStorage(raw);
    assert.ok(sanitized.length <= PUBLIC_CHAT_LIMITS.storedQuestionMaxChars);
    assert.ok(sanitized.includes("[email]"));
    assert.ok(sanitized.includes("[phone]"));
    assert.ok(sanitized.includes("[link]"));
    assert.ok(!sanitized.includes("jane.doe@example.com"));
    assert.ok(!sanitized.includes("example.com"));
    assert.ok(!sanitized.includes("555"));
  });

  test("provider messages start with user, alternate, and keep the newest question", () => {
    const longHistory = "h".repeat(1900);
    const messages = buildProviderMessages(
      [
        { role: "assistant", content: "leading assistant should drop" },
        { role: "user", content: longHistory },
        { role: "assistant", content: "Assistant answer" },
        { role: "assistant", content: "Follow-up assistant text" },
      ],
      "current question tail"
    );
    assert.equal(messages[0].role, "user");
    assert.equal(messages[1].role, "assistant");
    assert.equal(messages[2].role, "user");
    assert.ok(messages[2].content.includes("current question tail"));
    for (let index = 1; index < messages.length; index += 1) {
      assert.notEqual(messages[index].role, messages[index - 1].role);
    }
  });

  test("Claude cost calculation matches published Haiku 5.5 pricing", () => {
    const cost = calculateClaudeCostUsd(
      { inputTokens: 10_000, outputTokens: 2_000 },
      config.publicChat.claudePricing
    );
    // 10k input * $0.10/M + 2k output * $0.50/M = $0.001 + $0.001
    assert.ok(Math.abs(cost - 0.002) < 1e-9);
  });
});

describe("Public Assistant read-only tools and card hydration", () => {
  test("search tools only expose active public records", async () => {
    await seedPublicCatalog();

    const products = await executePublicChatTool(
      PUBLIC_CHAT_TOOL_NAMES.searchProducts,
      { query: "water dispenser" }
    );
    assert.equal(products.ok, true);
    const productList = (products.output as any).products;
    assert.ok(productList.some((p: any) => p.slug === "classroom-water-dispenser"));
    assert.ok(!productList.some((p: any) => p.slug === "archived-dispenser"));

    const schools = await executePublicChatTool(
      PUBLIC_CHAT_TOOL_NAMES.searchSchools,
      { query: "oakridge" }
    );
    const schoolList = (schools.output as any).schools;
    assert.equal(schoolList.length, 1);
    assert.equal(schoolList[0].slug, "oakridge-elementary");
    assert.equal(schoolList[0].unmetNeedsCount, 1);

    const pending = await executePublicChatTool(
      PUBLIC_CHAT_TOOL_NAMES.searchSchools,
      { query: "pending" }
    );
    assert.equal((pending.output as any).schools.length, 0);

    const needs = await executePublicChatTool(
      PUBLIC_CHAT_TOOL_NAMES.searchUnmetNeeds,
      { priority: "high" }
    );
    const needList = (needs.output as any).needs;
    assert.equal(needList.length, 1);
    assert.equal(needList[0].school.slug, "oakridge-elementary");
    assert.equal(needList[0].need.remainingQuantity, 6);
    assert.equal(needList[0].product.slug, "classroom-water-dispenser");
  });

  test("recommend_items rejects fabricated slugs and hydrates internal cards from the DB", async () => {
    await seedPublicCatalog();

    const rejected = await executePublicChatTool(
      PUBLIC_CHAT_TOOL_NAMES.recommendItems,
      {
        items: [
          { kind: "product", slug: "does-not-exist", reason: "made up" },
          { kind: "school", slug: "pending-academy", reason: "inactive school" },
        ],
      }
    );
    assert.equal(rejected.ok, false);
    assert.equal((rejected.output as any).recommendedCount, 0);
    assert.equal((rejected.output as any).rejected.length, 2);
    assert.equal(rejected.cards?.length ?? 0, 0);

    const accepted = await executePublicChatTool(
      PUBLIC_CHAT_TOOL_NAMES.recommendItems,
      {
        items: [
          {
            kind: "product",
            slug: "classroom-water-dispenser",
            reason: "Matches the classroom hydration request.",
          },
          {
            kind: "school",
            slug: "oakridge-elementary",
            reason: "Verified partner school in Austin.",
          },
          {
            kind: "need",
            slug: "oakridge-elementary",
            productSlug: "classroom-water-dispenser",
            reason: "Still needs 6 more dispensers.",
          },
          {
            // Duplicate should be deduplicated without failing.
            kind: "product",
            slug: "classroom-water-dispenser",
            reason: "Duplicate.",
          },
        ],
      }
    );
    assert.equal(accepted.ok, true);
    const cards = accepted.cards || [];
    assert.equal(cards.length, 3);
    const [productCard, schoolCard, needCard] = cards;
    assert.equal(productCard.href, "/products/classroom-water-dispenser");
    assert.equal(productCard.hrefLabel, "View product");
    assert.equal(productCard.imageUrl, "/uploads/products/classroom-dispenser.webp");
    assert.equal(productCard.price, 45);
    assert.equal(productCard.priceLabel, "$45 / case");
    assert.equal(schoolCard.href, "/schools/oakridge-elementary");
    assert.equal(schoolCard.title, "Oakridge Elementary");
    assert.equal(schoolCard.subtitle, "Austin, TX");
    assert.equal(needCard.href, "/schools/oakridge-elementary");
    assert.equal(needCard.schoolSlug, "oakridge-elementary");
    assert.equal(needCard.priority, "high");
    assert.deepEqual(needCard.progress, {
      fulfilledQuantity: 4,
      targetQuantity: 10,
      remainingQuantity: 6,
      percent: 40,
    });
    for (const card of cards) {
      assert.ok(card.href.startsWith("/"));
      assert.ok(!card.href.includes("http"));
    }
  });

  test("search_knowledge returns curated FAQ and policy answers", async () => {
    const result = await executePublicChatTool(
      PUBLIC_CHAT_TOOL_NAMES.searchKnowledge,
      { query: "how are sponsored funds allocated" }
    );
    assert.equal(result.ok, true);
    const entries = (result.output as any).entries;
    assert.ok(entries.length > 0);
    assert.ok(
      entries.some((entry: any) =>
        String(entry.text).toLowerCase().includes("no cash payout")
      )
    );
  });
});

describe("Public Assistant streaming orchestrator", () => {
  test("mock stream emits status, tokens, hydrated recommendations then done, and persists only sanitized telemetry", async () => {
    await seedPublicCatalog();
    const res = createFakeResponse();
    const controller = new AbortController();

    const result = await streamPublicChatRun({
      res,
      sessionId: "session-test-1",
      message: "Do you have a classroom water dispenser?",
      history: [],
      signal: controller.signal,
      isTimedOut: () => false,
      isClientClosed: () => false,
      provider: createMockProviderForTests(),
    });

    assert.equal(result.status, "completed");
    assert.ok(result.recommendationCount >= 1);
    const events = res.events();
    const eventNames = events.map((entry: any) => entry.event);
    assert.ok(eventNames.includes("status"));
    assert.ok(eventNames.includes("token"));
    assert.ok(eventNames.includes("recommendations"));
    assert.equal(eventNames[eventNames.length - 1], "done");
    assert.ok(!eventNames.includes("error"));

    const statusStages = events
      .filter((entry: any) => entry.event === "status")
      .map((entry: any) => entry.data.stage);
    assert.ok(statusStages.includes("thinking"));
    assert.ok(statusStages.includes("composing"));
    assert.ok(statusStages.includes("searching_catalog"));
    assert.ok(statusStages.includes("preparing_cards"));

    const streamedText = events
      .filter((entry: any) => entry.event === "token")
      .map((entry: any) => entry.data.delta)
      .join("");
    assert.ok(streamedText.length > 20);
    assert.ok(streamedText.toLowerCase().includes("card"));

    const cards = events.find(
      (entry: any) => entry.event === "recommendations"
    ).data.items;
    assert.equal(cards.length, result.recommendationCount);
    assert.equal(cards[0].kind, "product");
    assert.equal(cards[0].href, "/products/classroom-water-dispenser");

    const doneEvent = events.find((entry: any) => entry.event === "done");
    assert.equal(doneEvent.data.runId, result.runId);

    const storedRun: any = await PublicChatRun.findOne({
      runId: result.runId,
    }).lean();
    assert.ok(storedRun);
    assert.equal(storedRun.sessionId, "session-test-1");
    assert.equal(storedRun.status, "completed");
    assert.equal(storedRun.provider, "mock");
    assert.equal(storedRun.recommendationCount, result.recommendationCount);
    assert.ok(storedRun.recommendationCount >= 1);
    assert.ok((storedRun.inputTokens || 0) > 0);
    assert.ok((storedRun.outputTokens || 0) > 0);
    assert.equal(storedRun.costUsd, 0);
    assert.ok(Array.isArray(storedRun.tools));
    assert.ok(
      storedRun.tools.some(
        (tool: any) => tool.name === PUBLIC_CHAT_TOOL_NAMES.searchProducts
      )
    );
    // No assistant reply or transcript is stored.
    assert.equal(storedRun.content, undefined);
    assert.equal(storedRun.reply, undefined);
    assert.equal(storedRun.messages, undefined);
  });

  test("school and unmet-need questions produce verified school and need cards", async () => {
    await seedPublicCatalog();
    const res = createFakeResponse();

    const result = await streamPublicChatRun({
      res,
      sessionId: "session-test-2",
      message: "Which partner schools have urgent campus needs?",
      history: [],
      signal: new AbortController().signal,
      isTimedOut: () => false,
      isClientClosed: () => false,
      provider: createMockProviderForTests(),
    });

    assert.equal(result.status, "completed");
    const events = res.events();
    const cards = events.find(
      (entry: any) => entry.event === "recommendations"
    ).data.items;
    const kinds = cards.map((card: any) => card.kind);
    assert.ok(kinds.includes("school"));
    assert.ok(kinds.includes("need"));
    const needCard = cards.find((card: any) => card.kind === "need");
    assert.equal(needCard.id, "need:oakridge-elementary:classroom-water-dispenser");
    assert.equal(needCard.href, "/schools/oakridge-elementary");
    assert.equal(needCard.progress.remainingQuantity, 6);
  });

  test("knowledge questions answer without cards and stored question scrubs emails", async () => {
    const res = createFakeResponse();
    const result = await streamPublicChatRun({
      res,
      sessionId: "session-test-3",
      message: "How do I track my order? My email is parent@example.com",
      history: [],
      signal: new AbortController().signal,
      isTimedOut: () => false,
      isClientClosed: () => false,
      provider: createMockProviderForTests(),
    });
    assert.equal(result.status, "completed");
    assert.equal(result.recommendationCount, 0);
    const events = res.events();
    assert.ok(!events.some((entry: any) => entry.event === "recommendations"));
    const text = events
      .filter((entry: any) => entry.event === "token")
      .map((entry: any) => entry.data.delta)
      .join("");
    assert.ok(text.toLowerCase().includes("donor dashboard"));

    const stored: any = await PublicChatRun.findOne({
      runId: result.runId,
    }).lean();
    assert.ok(stored.question.includes("[email]"));
    assert.ok(!stored.question.includes("parent@example.com"));
    assert.ok(stored.question.length <= 300);
  });

  test("client close cancels the run and persists canceled telemetry", async () => {
    await seedPublicCatalog();
    const res = createFakeResponse();
    let closed = false;
    const controller = new AbortController();
    const provider = createMockProviderForTests();

    // Abort as soon as the first tool status is emitted, simulating a stop click.
    const originalWrite = res.write;
    res.write = (chunk: string) => {
      const written = originalWrite(chunk);
      if (!closed && String(chunk).includes('"state":"running"')) {
        closed = true;
        controller.abort(new Error("client_closed"));
      }
      return written;
    };

    const result = await streamPublicChatRun({
      res,
      sessionId: "session-test-4",
      message: "Do you have a water dispenser?",
      history: [],
      signal: controller.signal,
      isTimedOut: () => false,
      isClientClosed: () => closed,
      provider,
    });

    assert.equal(result.status, "canceled");
    assert.equal(result.errorCode, "CLIENT_CLOSED");
    const stored = await PublicChatRun.findOne({ runId: result.runId }).lean();
    assert.ok(stored);
    assert.equal(stored.status, "canceled");
    const events = res.events();
    assert.ok(!events.some((entry: any) => entry.event === "done"));
  });
});

describe("Public Assistant feedback, budget, admin overview and guards", () => {
  test("feedback is one rating per run and validates the run exists", async () => {
    const runId = "11111111-1111-4111-8111-111111111111";
    await PublicChatRun.create({
      runId,
      sessionId: "session-feedback",
      question: "Where can I sponsor?",
      status: "completed",
      provider: "mock",
      model: "mock-1",
      tools: [],
      inputTokens: 10,
      outputTokens: 5,
      costUsd: 0,
      latencyMs: 100,
      recommendationCount: 0,
    });

    const first = await savePublicChatFeedback({ runId, rating: "up" });
    assert.deepEqual(first, { runId, rating: "up", recorded: true });
    const duplicate = await savePublicChatFeedback({ runId, rating: "down" });
    assert.deepEqual(duplicate, { runId, rating: "up", recorded: false });
    assert.equal(await PublicChatFeedback.countDocuments({ runId }), 1);

    await assert.rejects(
      () =>
        savePublicChatFeedback({
          runId: "22222222-2222-4222-8222-222222222222",
          rating: "up",
        }),
      (error: any) => error.statusCode === 404
    );
  });

  test("daily budget reservation enforces the hard cap and settles spend", async () => {
    config.publicChat.provider = "claude";
    config.publicChat.dailyBudgetUsd = 0.003;

    const first = await reservePublicChatBudget();
    assert.equal(first.started, true);
    assert.ok(first.reservedCostUsd > 0);

    // Second concurrent reservation would exceed the $0.003 cap.
    await assert.rejects(
      () => reservePublicChatBudget(),
      (error: any) =>
        error instanceof PublicChatError &&
        error.code === "BUDGET_EXHAUSTED" &&
        error.httpStatus === 503
    );

    await settlePublicChatBudget(first, {
      actualCostUsd: 0.0002,
      completed: true,
      reachedProvider: true,
    });
    let summary = await getTodayBudgetSummary();
    assert.ok(Math.abs(summary.spentUsd - 0.0002) < 1e-9);
    assert.ok(Math.abs(summary.reservedUsd) < 1e-9);
    assert.equal(summary.completedRunsToday, 1);

    const second = await reservePublicChatBudget();
    await settlePublicChatBudget(second, {
      actualCostUsd: 0,
      completed: false,
      reachedProvider: true,
    });
    summary = await getTodayBudgetSummary();
    assert.ok(
      Math.abs(summary.spentUsd - (0.0002 + second.reservedCostUsd)) < 1e-9
    );
    await assert.rejects(
      () => reservePublicChatBudget(),
      (error: any) => error.code === "BUDGET_EXHAUSTED"
    );
    assert.equal(summary.capUsd, 0.003);
  });

  test("global daily run limit returns 429 after 250 reserved runs", async () => {
    config.publicChat.provider = "mock";
    config.publicChat.dailyBudgetUsd = 1;
    for (
      let index = 0;
      index < PUBLIC_CHAT_LIMITS.rateLimits.globalRunsPerDay;
      index += 1
    ) {
      const reservation = await reservePublicChatBudget();
      await settlePublicChatBudget(reservation, {
        actualCostUsd: 0,
        completed: true,
        reachedProvider: true,
      });
    }
    await assert.rejects(
      () => reservePublicChatBudget(),
      (error: any) =>
        error instanceof PublicChatError &&
        error.code === "GLOBAL_DAILY_LIMIT" &&
        error.httpStatus === 429
    );
  });

  test("admin overview aggregates anonymous runs, feedback, tools, questions and budget", async () => {
    config.publicChat.provider = "claude";
    const now = Date.now();
    await PublicChatRun.create([
      {
        runId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        sessionId: "s1",
        question: "water dispensers",
        status: "completed",
        provider: "claude",
        model: "claude-haiku-5-5",
        tools: [{ name: "search_products", label: "x", status: "done", durationMs: 12 }],
        inputTokens: 100,
        outputTokens: 50,
        costUsd: 0.002,
        latencyMs: 1200,
        recommendationCount: 1,
        createdAt: new Date(now - 60 * 1000),
      },
      {
        runId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        sessionId: "s2",
        question: "water dispensers",
        status: "error",
        provider: "claude",
        model: "claude-haiku-5-5",
        tools: [{ name: "search_knowledge", label: "x", status: "error", durationMs: 5 }],
        inputTokens: 20,
        outputTokens: 0,
        costUsd: 0,
        latencyMs: 500,
        recommendationCount: 0,
        errorCode: "PROVIDER_ERROR",
        createdAt: new Date(now - 30 * 60 * 1000),
      },
      {
        runId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        sessionId: "s3",
        question: "old question",
        status: "completed",
        provider: "claude",
        model: "claude-haiku-5-5",
        tools: [],
        inputTokens: 10,
        outputTokens: 10,
        costUsd: 0.01,
        latencyMs: 300,
        recommendationCount: 0,
        createdAt: new Date(now - 60 * 24 * 60 * 60 * 1000),
      },
    ]);
    await PublicChatFeedback.create([
      {
        runId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        rating: "up",
      },
    ]);

    const overview30 = await getPublicChatAdminOverview("30d");
    assert.equal(overview30.range.key, "30d");
    assert.equal(overview30.runs.total, 2);
    assert.equal(overview30.runs.completed, 1);
    assert.equal(overview30.runs.error, 1);
    assert.equal(overview30.runs.successRate, 50);
    assert.equal(overview30.runs.inputTokens, 120);
    assert.equal(overview30.runs.outputTokens, 50);
    assert.equal(overview30.runs.totalTokens, 170);
    assert.equal(overview30.runs.avgLatencyMs, 850);
    assert.ok(Math.abs(overview30.runs.costUsd - 0.002) < 1e-9);
    assert.equal(overview30.feedback.total, 1);
    assert.equal(overview30.feedback.up, 1);
    assert.equal(overview30.feedback.scorePercent, 100);
    const toolMap = Object.fromEntries(
      overview30.tools.map((tool) => [tool.name, tool.count])
    );
    assert.deepEqual(toolMap, { search_products: 1, search_knowledge: 1 });
    assert.deepEqual(overview30.topQuestions, [
      { question: "water dispensers", count: 2 },
    ]);
    assert.equal(overview30.health.provider, "claude");
    assert.equal(overview30.health.model, config.publicChat.claudeModel);

    const overviewAll = await getPublicChatAdminOverview("all");
    assert.equal(overviewAll.runs.total, 3);
    assert.equal(overviewAll.runs.completed, 2);
    assert.ok(Math.abs(overviewAll.runs.costUsd - 0.012) < 1e-9);
    assert.ok(overviewAll.budget.capUsd > 0);
  });

  test("per-IP minute/day limits, run slots and availability gate behave as specified", async () => {
    const req = makeReq("198.51.100.7");
    assert.equal(consumePublicChatRateLimit(req, "chat", 2, 10).allowed, true);
    assert.equal(consumePublicChatRateLimit(req, "chat", 2, 10).allowed, true);
    const minuteLimited = consumePublicChatRateLimit(req, "chat", 2, 10);
    assert.equal(minuteLimited.allowed, false);
    if (!minuteLimited.allowed) {
      assert.equal(minuteLimited.reason, "minute");
      assert.ok(minuteLimited.retryAfterSeconds >= 1);
    }
    assert.equal(
      consumePublicChatRateLimit(makeReq("198.51.100.8"), "chat", 2, 10).allowed,
      true
    );
    resetPublicChatGuardForTests();
    const dailyReq = makeReq("198.51.100.9");
    assert.equal(
      consumePublicChatRateLimit(dailyReq, "chat", 10, 1).allowed,
      true
    );
    const dayLimited = consumePublicChatRateLimit(dailyReq, "chat", 10, 1);
    assert.equal(dayLimited.allowed, false);
    if (!dayLimited.allowed) assert.equal(dayLimited.reason, "day");

    resetPublicChatGuardForTests();
    const slotReq = makeReq("198.51.100.10");
    const slot = acquirePublicChatRunSlot(slotReq);
    assert.equal(slot.acquired, true);
    const secondSlot = acquirePublicChatRunSlot(slotReq);
    assert.equal(secondSlot.acquired, false);
    if (slot.acquired) {
      releasePublicChatRunSlot(slotReq, slot.token);
      assert.equal(acquirePublicChatRunSlot(slotReq).acquired, true);
    }

    config.publicChat.enabled = false;
    assert.equal(isPublicChatAvailable(), false);
    config.publicChat.enabled = true;
    config.publicChat.provider = "mock";
    config.env = "development";
    assert.equal(isPublicChatAvailable(), true);
    config.env = "production";
    config.publicChat.allowMockInProduction = false;
    assert.equal(isPublicChatAvailable(), false);
    config.publicChat.allowMockInProduction = true;
    assert.equal(isPublicChatAvailable(), true);
    config.publicChat.provider = "claude";
    config.publicChat.anthropicApiKey = "";
    assert.equal(isPublicChatAvailable(), false);
    config.publicChat.anthropicApiKey = "sk-ant-test-only";
    config.publicChat.claudeModel = "claude-haiku-5-5";
    assert.equal(isPublicChatAvailable(), true);
  });
});

describe("Public Assistant HTTP contract and demo guard", () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const app = express();
    app.use(express.json());
    app.use("/api/v1/public-chat", PublicChatRoutes);
    app.use(globalErrorHandler);
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  });

  test("GET /status returns only { enabled } and disabled chat returns 503", async () => {
    config.publicChat.enabled = false;
    const statusRes = await fetch(`${baseUrl}/api/v1/public-chat/status`);
    assert.equal(statusRes.status, 200);
    const statusJson: any = await statusRes.json();
    assert.equal(statusJson.success, true);
    assert.deepEqual(statusJson.data, { enabled: false });
    assert.deepEqual(Object.keys(statusJson.data), ["enabled"]);

    const chatRes = await fetch(`${baseUrl}/api/v1/public-chat/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sessionId: "session-http-1",
        message: "Hello",
      }),
    });
    assert.equal(chatRes.status, 503);
    const chatJson: any = await chatRes.json();
    assert.equal(chatJson.success, false);
    assert.match(chatJson.message, /unavailable/i);
  });

  test("enabled mock provider streams SSE over HTTP with cards and done events", async () => {
    await seedPublicCatalog();
    config.publicChat.enabled = true;
    config.publicChat.provider = "mock";
    config.env = "development";
    resetPublicChatGuardForTests();

    const statusRes = await fetch(`${baseUrl}/api/v1/public-chat/status`);
    const statusJson: any = await statusRes.json();
    assert.deepEqual(statusJson.data, { enabled: true });

    const chatRes = await fetch(`${baseUrl}/api/v1/public-chat/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sessionId: "session-http-2",
        message: "Do you have a classroom water dispenser?",
        history: [],
      }),
    });
    assert.equal(chatRes.status, 200);
    assert.match(
      String(chatRes.headers.get("content-type") || ""),
      /text\/event-stream/
    );
    assert.equal(chatRes.headers.get("x-accel-buffering"), "no");
    const raw = await chatRes.text();
    assert.ok(raw.includes("event: status"));
    assert.ok(raw.includes("event: token"));
    assert.ok(raw.includes("event: recommendations"));
    assert.ok(raw.includes("event: done"));
    assert.ok(raw.includes("/products/classroom-water-dispenser"));

    const doneMatch = raw.match(/event: done\ndata: (\{.*\})/);
    assert.ok(doneMatch);
    const donePayload = JSON.parse(doneMatch[1]);
    assert.match(donePayload.runId, /^[0-9a-f-]{36}$/);

    const feedbackRes = await fetch(`${baseUrl}/api/v1/public-chat/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ runId: donePayload.runId, rating: "up" }),
    });
    assert.equal(feedbackRes.status, 200);
    const feedbackJson: any = await feedbackRes.json();
    assert.equal(feedbackJson.data.recorded, true);

    const invalidRes = await fetch(`${baseUrl}/api/v1/public-chat/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ runId: "bad", rating: "up" }),
    });
    assert.equal(invalidRes.status, 400);

    // Admin overview requires an admin JWT; unauthenticated is rejected.
    const adminRes = await fetch(
      `${baseUrl}/api/v1/public-chat/admin/overview?range=7d`
    );
    assert.equal(adminRes.status, 401);
  });

  test("demoGuard allows the public assistant read-only POST routes and still blocks other mutations", async () => {
    config.demoMode = true;
    const runGuard = async (method: string, path: string) => {
      let outcome: any = { passed: false };
      const req: any = { method, path, headers: {} };
      const res: any = { locals: {}, setHeader() {}, status() { return this; } };
      await demoGuard(req, res, (error?: any) => {
        outcome = error ? { passed: false, error } : { passed: true };
      });
      return outcome;
    };
    assert.equal((await runGuard("POST", "/public-chat/chat")).passed, true);
    assert.equal((await runGuard("POST", "/public-chat/feedback")).passed, true);
    assert.equal((await runGuard("GET", "/public-chat/status")).passed, true);
    assert.equal(
      (await runGuard("POST", "/public-chat/chat/delete-everything")).passed,
      false
    );
    assert.equal((await runGuard("POST", "/product/create")).passed, false);
  });
});
