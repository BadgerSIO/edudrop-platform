import config from "../../../config";
import { PUBLIC_CHAT_LIMITS } from "./publicChat.constants";
import { PublicChatError } from "./publicChat.errors";
import { PublicChatBudget } from "./publicChat.models";
import { getUtcDateKey, roundUsd } from "./publicChat.utils";

export interface PublicChatBudgetReservation {
  dateKey: string;
  reservedCostUsd: number;
  started: boolean;
}

function reservationCostForProvider(
  provider: "mock" | "claude",
  pricing: { inputUsdPerMillionTokens: number; outputUsdPerMillionTokens: number }
): number {
  if (provider !== "claude") return 0;
  return roundUsd(
    (PUBLIC_CHAT_LIMITS.maxReservedInputTokens / 1_000_000) *
      pricing.inputUsdPerMillionTokens +
      (PUBLIC_CHAT_LIMITS.maxOutputTokens / 1_000_000) *
        pricing.outputUsdPerMillionTokens
  );
}

/**
 * Atomically reserves a small worst-case cost and one global daily run slot
 * before calling the provider. The cap is enforced with an $expr so concurrent
 * requests cannot overshoot it.
 */
export async function reservePublicChatBudget(): Promise<PublicChatBudgetReservation> {
  const dateKey = getUtcDateKey();
  const provider = config.publicChat.provider;
  const capUsd = config.publicChat.dailyBudgetUsd;
  const reservedCostUsd = reservationCostForProvider(
    provider,
    config.publicChat.claudePricing
  );

  await PublicChatBudget.updateOne(
    { dateKey },
    {
      $setOnInsert: {
        dateKey,
        reservedUsd: 0,
        spentUsd: 0,
        reservedRuns: 0,
        completedRuns: 0,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
    },
    { upsert: true }
  ).catch((error) => {
    if (error?.code !== 11000) throw error;
  });

  const updated = await PublicChatBudget.findOneAndUpdate(
    {
      dateKey,
      reservedRuns: { $lt: PUBLIC_CHAT_LIMITS.rateLimits.globalRunsPerDay },
      $expr: {
        $lte: [
          {
            $add: [
              { $ifNull: ["$spentUsd", 0] },
              { $ifNull: ["$reservedUsd", 0] },
              reservedCostUsd,
            ],
          },
          capUsd,
        ],
      },
    },
    {
      $inc: { reservedUsd: reservedCostUsd, reservedRuns: 1 },
      $set: { updatedAt: new Date() },
    },
    { new: true }
  ).lean();

  if (!updated) {
    const existing = await PublicChatBudget.findOne({ dateKey }).lean();
    if (
      existing &&
      Number(existing.reservedRuns || 0) >=
        PUBLIC_CHAT_LIMITS.rateLimits.globalRunsPerDay
    ) {
      throw new PublicChatError(
        "GLOBAL_DAILY_LIMIT",
        "The EduDrop Assistant has reached today's question limit. Please try again tomorrow.",
        { retryable: true, httpStatus: 429 }
      );
    }
    throw new PublicChatError(
      "BUDGET_EXHAUSTED",
      "The EduDrop Assistant has reached its daily usage budget. Please try again tomorrow.",
      { retryable: true, httpStatus: 503 }
    );
  }

  return { dateKey, reservedCostUsd, started: true };
}

/**
 * Releases the reservation and records actual spend. If the run failed or was
 * canceled after reaching the provider, the reserved worst-case cost is kept as
 * spent so the hard daily budget cannot drift upward.
 */
export async function settlePublicChatBudget(
  reservation: PublicChatBudgetReservation,
  settlement: {
    actualCostUsd: number;
    completed: boolean;
    reachedProvider: boolean;
  }
): Promise<void> {
  const actual = Math.max(0, roundUsd(settlement.actualCostUsd));
  const charged =
    settlement.completed || !settlement.reachedProvider
      ? actual
      : Math.max(actual, reservation.reservedCostUsd);

  await PublicChatBudget.updateOne(
    { dateKey: reservation.dateKey },
    {
      $inc: {
        reservedUsd: -reservation.reservedCostUsd,
        spentUsd: charged,
        completedRuns: settlement.completed ? 1 : 0,
      },
      $set: { updatedAt: new Date() },
    }
  ).catch((error) => {
    console.error("[PublicChat] Failed to settle budget:", error);
  });
}

export async function getTodayBudgetSummary() {
  const dateKey = getUtcDateKey();
  const doc = await PublicChatBudget.findOne({ dateKey }).lean();
  const capUsd = config.publicChat.dailyBudgetUsd;
  const spentUsd = roundUsd(Number(doc?.spentUsd || 0));
  const reservedUsd = roundUsd(Number(doc?.reservedUsd || 0));
  return {
    dateKey,
    capUsd,
    spentUsd,
    reservedUsd,
    remainingUsd: roundUsd(Math.max(0, capUsd - spentUsd - reservedUsd)),
    completedRunsToday: Number(doc?.completedRuns || 0),
    globalRunsPerDay: PUBLIC_CHAT_LIMITS.rateLimits.globalRunsPerDay,
  };
}

export function estimatePublicChatRunReservationUsd(): number {
  return reservationCostForProvider(
    config.publicChat.provider,
    config.publicChat.claudePricing
  );
}
