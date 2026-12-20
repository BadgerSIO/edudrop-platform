import { Types } from "mongoose";
import {
  ADMIN_LIMITS,
  ADMIN_TOOL_LABELS,
  AdminOpsRange,
} from "./ai.admin.constants";
import {
  AdminOpsAuditEventDto,
  AdminOpsFeedbackDto,
  AdminOpsIntakeDto,
  AdminOpsOverviewDto,
  AdminOpsRecentFeedbackDto,
  AdminOpsRecentIntakeDto,
  AdminOpsRecentRunDto,
  AdminOpsTrendPointDto,
} from "./ai.admin.types";
import { TOOL_LABELS } from "./ai.constants";
import { AiAuditLog, AiConversation, AiFeedback, AiRun } from "./ai.models";
import { AiIntakeDraft } from "./ai.intake.models";
import { getAiHealth } from "./ai.service";
import { User } from "../user/user.model";

const RANGE_CONFIG: Record<
  AdminOpsRange,
  { days: number | null; label: string }
> = {
  "7d": { days: 7, label: "Last 7 days" },
  "30d": { days: 30, label: "Last 30 days" },
  all: { days: null, label: "All time" },
};

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function roundNumber(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sanitizeAuditMetadata(
  metadata: unknown
): Record<string, string | number | boolean | null> {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return {};
  }
  const output: Record<string, string | number | boolean | null> = {};
  let count = 0;
  for (const [key, value] of Object.entries(
    metadata as Record<string, unknown>
  )) {
    if (count >= 8) break;
    const safeKey = key.slice(0, 40);
    if (typeof value === "string") {
      output[safeKey] = value.slice(0, 120);
    } else if (typeof value === "number" && Number.isFinite(value)) {
      output[safeKey] = value;
    } else if (typeof value === "boolean") {
      output[safeKey] = value;
    } else if (value === null) {
      output[safeKey] = null;
    } else {
      try {
        output[safeKey] = JSON.stringify(value).slice(0, 120);
      } catch {
        output[safeKey] = null;
      }
    }
    count += 1;
  }
  return output;
}

function buildRangeMatch(range: AdminOpsRange, now: Date) {
  const config = RANGE_CONFIG[range] || RANGE_CONFIG["30d"];
  if (!config.days) {
    return { config, match: {} as Record<string, unknown> };
  }
  const since = new Date(now.getTime() - config.days * 24 * 60 * 60 * 1000);
  return {
    config,
    match: { createdAt: { $gte: since } } as Record<string, unknown>,
  };
}

function buildTrendDays(days: number, now: Date): string[] {
  const keys: string[] = [];
  const end = new Date(now);
  end.setUTCHours(0, 0, 0, 0);
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(end);
    day.setUTCDate(end.getUTCDate() - offset);
    keys.push(day.toISOString().slice(0, 10));
  }
  return keys;
}

export async function getAdminAiOpsOverview(
  range: AdminOpsRange = "30d"
): Promise<AdminOpsOverviewDto> {
  const now = new Date();
  const { config: rangeConfig, match } = buildRangeMatch(range, now);
  const trendDays = ADMIN_LIMITS.maxTrendDays;
  const trendKeys = buildTrendDays(trendDays, now);
  const trendStart = new Date(`${trendKeys[0]}T00:00:00.000Z`);

  const [
    runFacetRows,
    modeRows,
    toolRows,
    trendRows,
    recentRunDocs,
    feedbackAggRows,
    recentFeedbackDocs,
    intakeAggRows,
    recentIntakeDocs,
    auditDocs,
  ] = await Promise.all([
    AiRun.aggregate([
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
                totalTokens: { $sum: { $ifNull: ["$totalTokens", 0] } },
                promptTokens: { $sum: { $ifNull: ["$promptTokens", 0] } },
                completionTokens: {
                  $sum: { $ifNull: ["$completionTokens", 0] },
                },
                avgLatencyMs: { $avg: "$latencyMs" },
                toolCallCount: {
                  $sum: { $size: { $ifNull: ["$toolCalls", []] } },
                },
              },
            },
          ],
        },
      },
    ]) as Promise<any[]>,
    AiRun.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$mode",
          runs: { $sum: 1 },
          tokens: { $sum: { $ifNull: ["$totalTokens", 0] } },
        },
      },
      { $sort: { runs: -1, _id: 1 } },
    ]) as Promise<any[]>,
    AiRun.aggregate([
      { $match: match },
      { $unwind: "$toolCalls" },
      {
        $group: {
          _id: "$toolCalls.name",
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1, _id: 1 } },
      { $limit: ADMIN_LIMITS.maxToolUsage },
    ]) as Promise<any[]>,
    AiRun.aggregate([
      { $match: { createdAt: { $gte: trendStart } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m-%d",
              date: "$createdAt",
              timezone: "UTC",
            },
          },
          runs: { $sum: 1 },
          failures: {
            $sum: {
              $cond: [
                { $in: ["$status", ["failed", "aborted"]] },
                1,
                0,
              ],
            },
          },
          tokens: { $sum: { $ifNull: ["$totalTokens", 0] } },
        },
      },
    ]) as Promise<any[]>,
    AiRun.find(match)
      .sort({ createdAt: -1 })
      .limit(ADMIN_LIMITS.maxRecentRuns)
      .select(
        "user role mode status totalTokens latencyMs toolCalls errorCode errorMessage createdAt"
      )
      .lean() as Promise<any[]>,
    AiFeedback.aggregate([
      { $match: match },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]) as Promise<any[]>,
    AiFeedback.find(match)
      .sort({ createdAt: -1 })
      .limit(ADMIN_LIMITS.maxRecentFeedback)
      .select("run user rating comment createdAt")
      .lean() as Promise<any[]>,
    AiIntakeDraft.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          estimatedTotal: {
            $sum: { $ifNull: ["$totals.estimatedTotal", 0] },
          },
        },
      },
    ]) as Promise<any[]>,
    AiIntakeDraft.find(match)
      .sort({ updatedAt: -1 })
      .limit(ADMIN_LIMITS.maxRecentIntake)
      .select(
        "title status reference schoolName documentType source.type totals updatedAt approvedAt"
      )
      .lean() as Promise<any[]>,
    AiAuditLog.find(match)
      .sort({ createdAt: -1 })
      .limit(ADMIN_LIMITS.maxRecentAudit)
      .lean() as Promise<any[]>,
  ]);

  const recentRunIds = recentRunDocs.map((run) => run._id);
  const recentFeedbackRunIds = Array.from(
    new Set(
      recentFeedbackDocs
        .map((feedback) => (feedback.run ? String(feedback.run) : ""))
        .filter((id) => Types.ObjectId.isValid(id))
    )
  );

  const [recentRunFeedbackDocs, feedbackRunDocs] = await Promise.all([
    recentRunIds.length > 0
      ? (AiFeedback.find({ run: { $in: recentRunIds } })
          .select("run rating")
          .lean() as Promise<any[]>)
      : Promise.resolve([]),
    recentFeedbackRunIds.length > 0
      ? (AiRun.find({ _id: { $in: recentFeedbackRunIds } })
          .select("mode status")
          .lean() as Promise<any[]>)
      : Promise.resolve([]),
  ]);

  const userIds = new Set<string>();
  for (const run of recentRunDocs) {
    if (run.user) userIds.add(String(run.user));
  }
  for (const feedback of recentFeedbackDocs) {
    if (feedback.user) userIds.add(String(feedback.user));
  }
  for (const audit of auditDocs) {
    if (audit.actor) userIds.add(String(audit.actor));
  }
  const validUserIds = Array.from(userIds).filter((id) =>
    Types.ObjectId.isValid(id)
  );
  const userRows =
    validUserIds.length > 0
      ? ((await User.find({ _id: { $in: validUserIds } })
          .select("email")
          .lean()) as any[])
      : [];
  const userEmailMap = new Map<string, string>();
  for (const user of userRows) {
    if (user?._id) userEmailMap.set(String(user._id), String(user.email || ""));
  }

  const runFacet = runFacetRows[0] || {};
  const runStatusCounts: Record<string, number> = {};
  for (const row of Array.isArray(runFacet.statuses) ? runFacet.statuses : []) {
    runStatusCounts[String(row._id)] = Number(row.count) || 0;
  }
  const runTotals =
    Array.isArray(runFacet.totals) && runFacet.totals[0]
      ? runFacet.totals[0]
      : {};
  const completed = runStatusCounts.completed || 0;
  const failed = runStatusCounts.failed || 0;
  const aborted = runStatusCounts.aborted || 0;
  const running = runStatusCounts.running || 0;
  const finished = completed + failed + aborted;
  const totalRuns =
    completed + failed + aborted + running + (runStatusCounts.other || 0);
  const successRate =
    finished > 0 ? Math.round((completed / finished) * 100) : null;
  const avgLatencyMs =
    typeof runTotals.avgLatencyMs === "number" &&
    Number.isFinite(runTotals.avgLatencyMs)
      ? Math.round(runTotals.avgLatencyMs)
      : null;

  const runsDto = {
    total: totalRuns,
    completed,
    failed,
    aborted,
    running,
    successRate,
    totalTokens: Number(runTotals.totalTokens) || 0,
    promptTokens: Number(runTotals.promptTokens) || 0,
    completionTokens: Number(runTotals.completionTokens) || 0,
    avgLatencyMs,
    toolCallCount: Number(runTotals.toolCallCount) || 0,
  };

  const ratingCounts: Record<string, number> = {};
  for (const row of feedbackAggRows) {
    ratingCounts[String(row._id)] = Number(row.count) || 0;
  }
  const up = ratingCounts.up || 0;
  const down = ratingCounts.down || 0;
  const feedbackTotal = up + down;
  const feedbackDto: AdminOpsFeedbackDto = {
    total: feedbackTotal,
    up,
    down,
    scorePercent:
      feedbackTotal > 0 ? Math.round((up / feedbackTotal) * 100) : null,
  };

  let intakeDraftCount = 0;
  let intakeApprovedCount = 0;
  let intakeEstimatedTotal = 0;
  for (const row of intakeAggRows) {
    const count = Number(row.count) || 0;
    if (row._id === "approved") intakeApprovedCount += count;
    else intakeDraftCount += count;
    intakeEstimatedTotal += Number(row.estimatedTotal) || 0;
  }
  const intakeDto: AdminOpsIntakeDto = {
    total: intakeDraftCount + intakeApprovedCount,
    draft: intakeDraftCount,
    approved: intakeApprovedCount,
    estimatedTotal: roundNumber(intakeEstimatedTotal),
  };

  const modes = modeRows.map((row) => ({
    mode: String(row._id || "unknown"),
    runs: Number(row.runs) || 0,
    tokens: Number(row.tokens) || 0,
  }));

  const tools = toolRows.map((row) => {
    const name = String(row._id || "unknown");
    return {
      name,
      label: ADMIN_TOOL_LABELS[name] || TOOL_LABELS[name] || name,
      count: Number(row.count) || 0,
    };
  });

  const trendByDate = new Map<string, any>();
  for (const row of trendRows) {
    if (row?._id) trendByDate.set(String(row._id), row);
  }
  const trend: AdminOpsTrendPointDto[] = trendKeys.map((date) => {
    const row = trendByDate.get(date);
    return {
      date,
      runs: Number(row?.runs) || 0,
      failures: Number(row?.failures) || 0,
      tokens: Number(row?.tokens) || 0,
    };
  });

  const feedbackByRun = new Map<string, "up" | "down">();
  for (const feedback of recentRunFeedbackDocs) {
    if (!feedback?.run) continue;
    if (feedback.rating === "up" || feedback.rating === "down") {
      feedbackByRun.set(String(feedback.run), feedback.rating);
    }
  }

  const recentRuns: AdminOpsRecentRunDto[] = recentRunDocs.map((run) => ({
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
      ? String(run.errorMessage).slice(0, ADMIN_LIMITS.maxErrorMessageLength)
      : null,
    createdAt: toIso(run.createdAt),
    feedback: feedbackByRun.get(String(run._id)) || null,
  }));

  const feedbackRunMap = new Map<string, any>();
  for (const run of feedbackRunDocs) {
    feedbackRunMap.set(String(run._id), run);
  }
  const recentFeedback: AdminOpsRecentFeedbackDto[] = recentFeedbackDocs
    .filter((feedback) => feedback.rating === "up" || feedback.rating === "down")
    .map((feedback) => {
      const run = feedback.run ? feedbackRunMap.get(String(feedback.run)) : null;
      return {
        id: String(feedback._id),
        rating: feedback.rating,
        comment: feedback.comment || null,
        runId: feedback.run ? String(feedback.run) : null,
        runMode: run?.mode ? String(run.mode) : null,
        runStatus: run?.status ? String(run.status) : null,
        actorEmail: feedback.user
          ? userEmailMap.get(String(feedback.user)) || null
          : null,
        createdAt: toIso(feedback.createdAt),
      };
    });

  const recentIntake: AdminOpsRecentIntakeDto[] = recentIntakeDocs.map(
    (draft) => {
      const totals = draft.totals || {};
      return {
        id: String(draft._id),
        title: String(draft.title || "Supply request draft"),
        status: draft.status === "approved" ? "approved" : "draft",
        reference: draft.reference || null,
        schoolName: String(draft.schoolName || "Partner school"),
        documentType: String(draft.documentType || "other"),
        itemCount: Number(totals.itemCount) || 0,
        matchedItemCount: Number(totals.matchedItemCount) || 0,
        needsReviewCount: Number(totals.needsReviewCount) || 0,
        estimatedTotal: Number(totals.estimatedTotal) || 0,
        sourceType: String(draft.source?.type || "text"),
        updatedAt: toIso(draft.updatedAt),
        approvedAt: toIso(draft.approvedAt),
      };
    }
  );

  const audit: AdminOpsAuditEventDto[] = auditDocs.map((entry) => ({
    id: String(entry._id),
    action: String(entry.action || "unknown"),
    actorRole: entry.actorRole || null,
    actorEmail: entry.actor
      ? userEmailMap.get(String(entry.actor)) || null
      : null,
    entityType: String(entry.entityType || ""),
    entityId: entry.entityId || null,
    metadata: sanitizeAuditMetadata(entry.metadata),
    createdAt: toIso(entry.createdAt),
  }));

  return {
    generatedAt: now.toISOString(),
    range: {
      key: range,
      days: rangeConfig.days,
      label: rangeConfig.label,
    },
    health: getAiHealth(),
    runs: runsDto,
    feedback: feedbackDto,
    intake: intakeDto,
    modes,
    tools,
    trend,
    recentRuns,
    recentFeedback,
    recentIntake,
    audit,
  };
}

export async function getLatestAdminConversation(userId: string) {
  const conversation = await AiConversation.findOne({
    user: userId,
    role: "admin",
  })
    .sort({ lastMessageAt: -1 })
    .lean();
  if (!conversation) return null;

  const messages = Array.isArray(conversation.messages)
    ? conversation.messages
    : [];
  const runIds = messages
    .map((message: any) =>
      typeof message?.runId === "string" ? message.runId : ""
    )
    .filter((runId: string) => Types.ObjectId.isValid(runId));

  const feedbackByRun = new Map<
    string,
    { rating: "up" | "down"; comment: string | null }
  >();
  if (runIds.length > 0) {
    const feedbackRows = await AiFeedback.find({
      user: userId,
      run: { $in: runIds },
    }).lean();
    for (const row of feedbackRows as any[]) {
      feedbackByRun.set(String(row.run), {
        rating: row.rating,
        comment: row.comment || null,
      });
    }
  }

  return {
    id: String(conversation._id),
    title: conversation.title || "Admin Copilot conversation",
    mode: conversation.mode,
    updatedAt: conversation.lastMessageAt
      ? new Date(conversation.lastMessageAt).toISOString()
      : null,
    messages: messages.map((message: any) => {
      const runId = typeof message.runId === "string" ? message.runId : null;
      return {
        id: message.id,
        role: message.role,
        content: message.content || "",
        runId,
        artifact: message.artifact || null,
        tools: Array.isArray(message.tools) ? message.tools : [],
        feedback: runId ? feedbackByRun.get(runId) || null : null,
        createdAt: message.createdAt
          ? new Date(message.createdAt).toISOString()
          : null,
      };
    }),
  };
}
