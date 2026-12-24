import httpStatus from "http-status";
import config from "../../../config";
import {
  PUBLIC_CHAT_LIMITS,
  PUBLIC_CHAT_PROVIDERS,
} from "./publicChat.constants";
import { PublicChatFeedback, PublicChatRun } from "./publicChat.models";
import { PublicChatAdminOverview, PublicChatAdminRange } from "./publicChat.types";
import { isPublicChatAvailable } from "./publicChat.guard";
import { getTodayBudgetSummary } from "./publicChat.budget";
import { roundUsd } from "./publicChat.utils";

const RANGE_CONFIG: Record<
  PublicChatAdminRange,
  { days: number | null; label: string }
> = {
  "7d": { days: 7, label: "Last 7 days" },
  "30d": { days: 30, label: "Last 30 days" },
  all: { days: null, label: "All time" },
};

export async function savePublicChatFeedback(input: {
  runId: string;
  rating: "up" | "down";
}): Promise<{
  runId: string;
  rating: "up" | "down";
  recorded: boolean;
}> {
  const runExists = await PublicChatRun.exists({ runId: input.runId });
  if (!runExists) {
    const error: any = new Error("Run not found");
    error.statusCode = httpStatus.NOT_FOUND;
    throw error;
  }

  try {
    await PublicChatFeedback.create({
      runId: input.runId,
      rating: input.rating,
      createdAt: new Date(),
    });
    return { runId: input.runId, rating: input.rating, recorded: true };
  } catch (error: any) {
    if (error?.code === 11000) {
      const existing = await PublicChatFeedback.findOne({
        runId: input.runId,
      }).lean();
      return {
        runId: input.runId,
        rating: (existing?.rating as "up" | "down") || input.rating,
        recorded: false,
      };
    }
    throw error;
  }
}

export async function getPublicChatAdminOverview(
  range: PublicChatAdminRange = "30d"
): Promise<PublicChatAdminOverview> {
  const now = new Date();
  const rangeConfig = RANGE_CONFIG[range] || RANGE_CONFIG["30d"];
  const match: Record<string, unknown> = {};
  if (rangeConfig.days) {
    match.createdAt = {
      $gte: new Date(now.getTime() - rangeConfig.days * 24 * 60 * 60 * 1000),
    };
  }

  const [runFacetRows, feedbackRows, toolRows, questionRows, budget] =
    await Promise.all([
      PublicChatRun.aggregate([
        { $match: match },
        {
          $facet: {
            statuses: [
              { $group: { _id: "$status", count: { $sum: 1 } } },
            ],
            totals: [
              {
                $group: {
                  _id: null,
                  inputTokens: { $sum: { $ifNull: ["$inputTokens", 0] } },
                  outputTokens: { $sum: { $ifNull: ["$outputTokens", 0] } },
                  costUsd: { $sum: { $ifNull: ["$costUsd", 0] } },
                  avgLatencyMs: { $avg: "$latencyMs" },
                  recommendationCount: {
                    $sum: { $ifNull: ["$recommendationCount", 0] },
                  },
                },
              },
            ],
          },
        },
      ]) as Promise<any[]>,
      PublicChatFeedback.aggregate([
        { $match: match },
        { $group: { _id: "$rating", count: { $sum: 1 } } },
      ]) as Promise<any[]>,
      PublicChatRun.aggregate([
        { $match: match },
        { $unwind: "$tools" },
        {
          $group: {
            _id: "$tools.name",
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 10 },
      ]) as Promise<any[]>,
      PublicChatRun.aggregate([
        {
          $match: {
            ...match,
            question: { $exists: true, $nin: ["", null] },
          },
        },
        {
          $group: {
            _id: "$question",
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 10 },
        { $project: { _id: 0, question: "$_id", count: 1 } },
      ]) as Promise<any[]>,
      getTodayBudgetSummary(),
    ]);

  const runFacet = runFacetRows[0] || {};
  const statusCounts: Record<string, number> = {};
  for (const row of Array.isArray(runFacet.statuses) ? runFacet.statuses : []) {
    statusCounts[String(row._id)] = Number(row.count) || 0;
  }
  const completed = statusCounts.completed || 0;
  const canceled = statusCounts.canceled || 0;
  const errorCount = statusCounts.error || 0;
  const blocked = statusCounts.blocked || 0;
  const total = completed + canceled + errorCount + blocked;
  const totals =
    Array.isArray(runFacet.totals) && runFacet.totals[0]
      ? runFacet.totals[0]
      : {};
  const inputTokens = Number(totals.inputTokens) || 0;
  const outputTokens = Number(totals.outputTokens) || 0;
  const avgLatencyMs =
    typeof totals.avgLatencyMs === "number" &&
    Number.isFinite(totals.avgLatencyMs)
      ? Math.round(totals.avgLatencyMs)
      : null;

  const ratings: Record<string, number> = {};
  for (const row of feedbackRows) {
    ratings[String(row._id)] = Number(row.count) || 0;
  }
  const up = ratings.up || 0;
  const down = ratings.down || 0;
  const feedbackTotal = up + down;

  const provider = config.publicChat.provider;
  const model =
    provider === "claude"
      ? config.publicChat.claudeModel
      : config.publicChat.provider === "mock" &&
        PUBLIC_CHAT_PROVIDERS.includes(provider)
      ? "mock-1"
      : null;

  return {
    generatedAt: now.toISOString(),
    range: {
      key: range,
      days: rangeConfig.days,
      label: rangeConfig.label,
    },
    health: {
      enabled: isPublicChatAvailable(),
      provider,
      model,
    },
    runs: {
      total,
      completed,
      canceled,
      error: errorCount,
      blocked,
      successRate: total > 0 ? Math.round((completed / total) * 100) : null,
      avgLatencyMs,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      costUsd: roundUsd(Number(totals.costUsd) || 0),
      recommendationCount: Number(totals.recommendationCount) || 0,
    },
    feedback: {
      total: feedbackTotal,
      up,
      down,
      scorePercent:
        feedbackTotal > 0 ? Math.round((up / feedbackTotal) * 100) : null,
    },
    tools: toolRows
      .filter((row) => row?._id)
      .map((row) => ({
        name: String(row._id),
        count: Number(row.count) || 0,
      })),
    topQuestions: questionRows
      .filter((row) => row?.question)
      .map((row) => ({
        question: String(row.question).slice(
          0,
          PUBLIC_CHAT_LIMITS.storedQuestionMaxChars
        ),
        count: Number(row.count) || 0,
      })),
    budget: {
      ...budget,
      capUsd: config.publicChat.dailyBudgetUsd,
    },
  };
}
