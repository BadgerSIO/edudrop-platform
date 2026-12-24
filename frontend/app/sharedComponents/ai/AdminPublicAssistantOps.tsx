"use client";

import React from "react";
import {
  Activity,
  AlertCircle,
  Clock,
  Coins,
  Gauge,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Wrench,
} from "lucide-react";
import { usePublicChatAdminOps } from "@/app/hooks/usePublicChatAdminOps";
import type { PublicAssistantRange } from "@/app/types/publicAssistant";
import { cn } from "@/lib/utils";

const RANGE_OPTIONS: Array<{ value: PublicAssistantRange; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];

const TOOL_LABELS: Record<string, string> = {
  search_products: "Product catalog search",
  search_schools: "Partner school search",
  search_unmet_needs: "Campus needs search",
  get_school_details: "School details",
  search_knowledge: "EduDrop knowledge & FAQ",
  recommend_items: "Verified recommendation cards",
};

function formatCompact(value: number | null | undefined): string {
  const numeric = Number(value) || 0;
  if (Math.abs(numeric) < 1000) return String(numeric);
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(numeric);
}

function formatLatency(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "—";
  }
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(1)} s`;
}

function formatCost(value: number | null | undefined): string {
  const numeric = Number(value) || 0;
  if (numeric === 0) return "$0.00";
  if (Math.abs(numeric) < 0.01) return `$${numeric.toFixed(4)}`;
  return `$${numeric.toFixed(2)}`;
}

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function AdminPublicAssistantOps() {
  const { range, setRange, overview, isLoading, error, refresh } =
    usePublicChatAdminOps();

  const kpis = overview
    ? [
        {
          label: "Questions",
          value: formatCompact(overview.runs.total),
          hint: `${overview.runs.completed} completed · ${overview.runs.error} error`,
          icon: Activity,
        },
        {
          label: "Success rate",
          value:
            overview.runs.successRate === null
              ? "—"
              : `${overview.runs.successRate}%`,
          hint: `${overview.runs.canceled} canceled · ${overview.runs.blocked} blocked`,
          icon: Gauge,
        },
        {
          label: "Avg latency",
          value: formatLatency(overview.runs.avgLatencyMs),
          hint: `${formatCompact(
            overview.runs.recommendationCount
          )} verified card${
            overview.runs.recommendationCount === 1 ? "" : "s"
          } shown`,
          icon: Clock,
        },
        {
          label: "Tokens",
          value: formatCompact(overview.runs.totalTokens),
          hint: `${formatCompact(
            overview.runs.inputTokens
          )} in · ${formatCompact(overview.runs.outputTokens)} out`,
          icon: Coins,
        },
        {
          label: "Est. provider cost",
          value: formatCost(overview.runs.costUsd),
          hint: "Claude usage estimate in range",
          icon: Coins,
        },
        {
          label: "Feedback",
          value: overview.feedback.total
            ? `${overview.feedback.up}↑ · ${overview.feedback.down}↓`
            : "—",
          hint:
            overview.feedback.scorePercent === null
              ? "No ratings in this range"
              : `${overview.feedback.scorePercent}% positive · ${overview.feedback.total} rating${
                  overview.feedback.total === 1 ? "" : "s"
                }`,
          icon: ThumbsUp,
        },
      ]
    : [];

  const budget = overview?.budget;
  const budgetUsed = budget
    ? Math.min(
        100,
        budget.capUsd > 0
          ? Math.round(
              ((budget.spentUsd + budget.reservedUsd) / budget.capUsd) * 100
            )
          : 0
      )
    : 0;
  const runLimitUsed = budget
    ? Math.min(
        100,
        budget.globalRunsPerDay > 0
          ? Math.round(
              (budget.completedRunsToday / budget.globalRunsPerDay) * 100
            )
          : 0
      )
    : 0;
  const maxToolCount = overview
    ? Math.max(1, ...overview.tools.map((tool) => tool.count))
    : 1;
  const maxQuestionCount = overview
    ? Math.max(1, ...overview.topQuestions.map((item) => item.count))
    : 1;

  return (
    <section
      aria-label="Public Assistant overview"
      aria-busy={isLoading}
      className="overflow-hidden rounded-3xl border border-border-subtle bg-white shadow-bento"
    >
      <header className="flex flex-col gap-3 border-b border-border-subtle px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-forest text-brand-lime">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="break-words text-sm font-bold leading-snug text-text-ink">
              Public Assistant
            </h2>
            <p className="break-words text-[11px] leading-relaxed text-text-body/70">
              {overview
                ? `Anonymous storefront guide · ${overview.range.label} · Updated ${formatDateTime(
                    overview.generatedAt
                  )}`
                : "Loading anonymous storefront assistant metrics…"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Public Assistant time range"
            className="grid flex-1 grid-cols-3 gap-1 rounded-full border border-border-subtle bg-surface-bento/60 p-1 min-[360px]:flex-none"
          >
            {RANGE_OPTIONS.map((option) => {
              const active = range === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRange(option.value)}
                  className={cn(
                    "inline-flex items-center justify-center whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime sm:text-xs",
                    active
                      ? "bg-surface-forest text-white shadow-sm"
                      : "text-text-body hover:bg-white hover:text-text-ink"
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void refresh()}
            disabled={isLoading}
            aria-label="Refresh Public Assistant overview"
            title="Refresh Public Assistant overview"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-white text-text-body transition-colors hover:border-surface-forest/35 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                isLoading && "animate-spin motion-reduce:animate-none"
              )}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      <div className="space-y-4 p-4 sm:p-6">
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700"
          >
            <span className="flex min-w-0 flex-1 items-start gap-2">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0 leading-relaxed">{error}</span>
            </span>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={isLoading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:opacity-50"
            >
              <RefreshCw
                className={cn(
                  "h-3 w-3",
                  isLoading && "animate-spin motion-reduce:animate-none"
                )}
                aria-hidden="true"
              />
              Try again
            </button>
          </div>
        )}

        {!overview && isLoading ? (
          <div
            className="space-y-4"
            aria-label="Loading Public Assistant metrics"
          >
            <div className="edudrop-shimmer h-11 rounded-2xl" />
            <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
              {[0, 1, 2, 3, 4, 5].map((key) => (
                <div
                  key={key}
                  aria-hidden="true"
                  className="edudrop-shimmer h-24 rounded-2xl"
                />
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-12">
              <div className="edudrop-shimmer h-44 rounded-2xl xl:col-span-5" />
              <div className="edudrop-shimmer h-44 rounded-2xl xl:col-span-3" />
              <div className="edudrop-shimmer h-44 rounded-2xl xl:col-span-4" />
            </div>
          </div>
        ) : !overview ? (
          <div className="rounded-2xl border border-dashed border-border-subtle bg-[#FAFBFB] px-4 py-10 text-center text-xs text-text-body/70">
            No Public Assistant metrics are available yet.
          </div>
        ) : (
          <>
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-2xl border px-3.5 py-2.5 text-xs",
                overview.health.enabled
                  ? "border-surface-forest/15 bg-surface-forest/[0.04]"
                  : "border-amber-200 bg-amber-50"
              )}
            >
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    overview.health.enabled ? "bg-surface-forest" : "bg-amber-500"
                  )}
                  aria-hidden="true"
                />
                <span className="shrink-0 font-semibold text-text-ink">
                  {overview.health.enabled
                    ? "Public Assistant enabled"
                    : "Public Assistant disabled"}
                </span>
                <span className="min-w-0 break-words text-text-body/75">
                  {overview.health.provider === "claude"
                    ? `Claude provider · ${overview.health.model || "default model"}`
                    : "Mock provider · deterministic local answers"}
                </span>
              </span>
              <span className="break-words text-[11px] text-text-body/70">
                {overview.health.enabled
                  ? "Anonymous · read-only · keys stay server-side"
                  : "Set PUBLIC_CHAT_ENABLED=true (and Claude credentials) in backend/.env"}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
              {kpis.map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div
                    key={kpi.label}
                    className="min-w-0 rounded-2xl border border-border-subtle bg-white p-3 sm:p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 truncate text-[10px] font-semibold uppercase tracking-wide text-text-body/70">
                        {kpi.label}
                      </p>
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-forest/10 text-surface-forest"
                        aria-hidden="true"
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                    </div>
                    <p className="mt-1 text-lg font-bold tabular-nums text-text-ink sm:text-xl">
                      {kpi.value}
                    </p>
                    <p className="mt-0.5 break-words text-[10px] leading-snug text-text-body/70">
                      {kpi.hint}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-4 xl:grid-cols-12">
              <div className="min-w-0 rounded-2xl border border-border-subtle bg-white p-3.5 sm:p-4 xl:col-span-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-text-ink">
                      Daily hard cap
                    </h3>
                    <p className="mt-0.5 break-words text-[11px] text-text-body/65">
                      UTC day {budget?.dateKey || "today"} · spend and reserved
                      worst-case budget
                    </p>
                  </div>
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-lime/25 text-surface-forest"
                    aria-hidden="true"
                  >
                    <Coins className="h-3.5 w-3.5" />
                  </span>
                </div>

                <div className="mt-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px]">
                    <span className="font-semibold text-text-ink">
                      {formatCost(budget?.spentUsd)} spent ·{" "}
                      {formatCost(budget?.reservedUsd)} reserved
                    </span>
                    <span className="tabular-nums text-text-body/70">
                      cap {formatCost(budget?.capUsd)}
                    </span>
                  </div>
                  <div
                    className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-surface-bento"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={budgetUsed}
                    aria-label="Daily assistant budget used"
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-500",
                        budgetUsed >= 90 ? "bg-amber-500" : "bg-surface-forest"
                      )}
                      style={{ width: `${Math.max(budgetUsed, budgetUsed > 0 ? 3 : 0)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-[10px] text-text-body/70">
                    <span>{budgetUsed}% used</span>
                    <span>
                      {formatCost(budget?.remainingUsd)} remaining today
                    </span>
                  </div>
                </div>

                <div className="mt-4 border-t border-border-subtle/80 pt-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px]">
                    <span className="font-semibold text-text-ink">
                      Global run limit
                    </span>
                    <span className="tabular-nums text-text-body/70">
                      {budget?.completedRunsToday || 0} /{" "}
                      {budget?.globalRunsPerDay || 0} completed today
                    </span>
                  </div>
                  <div
                    className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-bento"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={runLimitUsed}
                    aria-label="Global daily run limit used"
                  >
                    <div
                      className="h-full rounded-full bg-surface-forest/65 transition-all duration-500"
                      style={{ width: `${Math.max(runLimitUsed, runLimitUsed > 0 ? 3 : 0)}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[10px] leading-relaxed text-text-body/65">
                    Failed or canceled runs after the provider is reached keep
                    the reserved estimate so the hard cap cannot drift.
                  </p>
                </div>
              </div>

              <div className="min-w-0 rounded-2xl border border-border-subtle bg-white p-3.5 sm:p-4 xl:col-span-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-text-ink">
                      Top tools
                    </h3>
                    <p className="mt-0.5 text-[11px] text-text-body/65">
                      Read-only public data lookups
                    </p>
                  </div>
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-forest/10 text-surface-forest"
                    aria-hidden="true"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                  </span>
                </div>

                {overview.tools.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-border-subtle bg-[#FAFBFB] px-3 py-5 text-center text-xs text-text-body/65">
                    No tool calls in this range.
                  </p>
                ) : (
                  <ul className="mt-3.5 space-y-2.5">
                    {overview.tools.map((tool) => (
                      <li key={tool.name}>
                        <div className="flex items-start justify-between gap-2 text-[11px]">
                          <span className="min-w-0 break-words leading-snug text-text-body">
                            {TOOL_LABELS[tool.name] || tool.name}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-text-ink">
                            {tool.count}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-bento">
                          <div
                            className="h-full rounded-full bg-surface-forest/55"
                            style={{
                              width: `${Math.max(
                                4,
                                Math.round((tool.count / maxToolCount) * 100)
                              )}%`,
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="min-w-0 rounded-2xl border border-border-subtle bg-white p-3.5 sm:p-4 xl:col-span-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-text-ink">
                      Top sanitized questions
                    </h3>
                    <p className="mt-0.5 text-[11px] text-text-body/65">
                      Anonymous prompts ≤300 chars · contact details scrubbed
                    </p>
                  </div>
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-forest/10 text-surface-forest"
                    aria-hidden="true"
                  >
                    <Search className="h-3.5 w-3.5" />
                  </span>
                </div>

                {overview.topQuestions.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-border-subtle bg-[#FAFBFB] px-3 py-5 text-center text-xs text-text-body/65">
                    No questions in this range.
                  </p>
                ) : (
                  <ul className="mt-3.5 space-y-2.5">
                    {overview.topQuestions.map((item) => (
                      <li key={item.question}>
                        <div className="flex items-start gap-2 text-[11px]">
                          <span className="min-w-0 flex-1 break-words leading-snug text-text-body">
                            “{item.question}”
                          </span>
                          <span className="shrink-0 rounded-full bg-surface-bento px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-text-body">
                            ×{item.count}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-bento">
                          <div
                            className="h-full rounded-full bg-surface-forest/45"
                            style={{
                              width: `${Math.max(
                                4,
                                Math.round(
                                  (item.count / maxQuestionCount) * 100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-bento/50 px-3 py-2.5 text-[10px] leading-relaxed text-text-body/70">
                  <ShieldCheck
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surface-forest"
                    aria-hidden="true"
                  />
                  <span>
                    Only anonymous run telemetry and thumbs feedback are stored.
                    Assistant replies and full transcripts are never persisted.
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export default AdminPublicAssistantOps;
