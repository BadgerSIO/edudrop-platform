"use client";

import React from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Coins,
  Gauge,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/app/utility/orderStage";
import type { AdminAiOpsOverview, AdminOpsRange } from "@/app/types/ai";

interface AdminOpsOverviewProps {
  overview: AdminAiOpsOverview | null;
  isLoading: boolean;
  error: string | null;
  range: AdminOpsRange;
  onRangeChange: (range: AdminOpsRange) => void;
  onRefresh: () => void;
}

const RANGE_OPTIONS: Array<{ value: AdminOpsRange; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];

const MODE_LABELS: Record<string, string> = {
  donor_search: "Donor search",
  donor_impact: "Donor impact",
  general: "General",
  admin_ops: "Admin ops",
};

function modeLabel(mode?: string | null): string {
  if (!mode) return "Unknown";
  return MODE_LABELS[mode] || mode.replace(/_/g, " ");
}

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

function formatDayShort(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDayLong(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function statusTone(status: string): string {
  const normalized = String(status || "").toLowerCase();
  if (
    normalized === "completed" ||
    normalized === "approved" ||
    normalized === "received"
  ) {
    return "border-surface-forest/20 bg-surface-forest/10 text-surface-forest";
  }
  if (normalized === "failed") {
    return "border-red-200 bg-red-50 text-red-700";
  }
  if (
    normalized === "aborted" ||
    normalized === "pending" ||
    normalized === "draft"
  ) {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  if (normalized === "processing" || normalized === "running") {
    return "border-sky-200 bg-sky-50 text-sky-700";
  }
  if (normalized === "on the way") {
    return "border-violet-200 bg-violet-50 text-violet-700";
  }
  return "border-border-subtle bg-surface-bento/70 text-text-body";
}

function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-bold capitalize",
        statusTone(status)
      )}
    >
      {status === "on the way" ? "On the way" : status}
    </span>
  );
}

function CardShell({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border border-border-subtle bg-white",
        className
      )}
    >
      <div className="border-b border-border-subtle px-3.5 py-3 sm:px-4">
        <h3 className="text-sm font-bold text-text-ink">{title}</h3>
        {subtitle && (
          <p className="mt-0.5 text-[11px] text-text-body/65">{subtitle}</p>
        )}
      </div>
      {children}
    </div>
  );
}

function EmptyList({ label }: { label: string }) {
  return (
    <div className="px-4 py-8 text-center text-xs leading-relaxed text-text-body/70">
      {label}
    </div>
  );
}

export function AdminOpsOverview({
  overview,
  isLoading,
  error,
  range,
  onRangeChange,
  onRefresh,
}: AdminOpsOverviewProps) {
  const kpis = overview
    ? [
        {
          label: "Runs",
          value: formatCompact(overview.runs.total),
          hint: `${overview.runs.completed} completed · ${overview.runs.running} running`,
          icon: Activity,
        },
        {
          label: "Success rate",
          value:
            overview.runs.successRate === null
              ? "—"
              : `${overview.runs.successRate}%`,
          hint: `${
            overview.runs.failed + overview.runs.aborted
          } failed or aborted`,
          icon: Gauge,
        },
        {
          label: "Avg latency",
          value: formatLatency(overview.runs.avgLatencyMs),
          hint: `${overview.runs.toolCallCount} tool call${
            overview.runs.toolCallCount === 1 ? "" : "s"
          }`,
          icon: Clock,
        },
        {
          label: "Total tokens",
          value: formatCompact(overview.runs.totalTokens),
          hint: `${formatCompact(
            overview.runs.promptTokens
          )} in · ${formatCompact(overview.runs.completionTokens)} out`,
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
        {
          label: "Intake drafts",
          value: formatCompact(overview.intake.total),
          hint: `${overview.intake.approved} approved · ${overview.intake.draft} draft`,
          icon: ClipboardList,
        },
      ]
    : [];

  const maxTrendRuns = overview
    ? Math.max(1, ...overview.trend.map((day) => day.runs))
    : 1;
  const maxModeRuns = overview
    ? Math.max(1, ...overview.modes.map((mode) => mode.runs))
    : 1;
  const maxToolCount = overview
    ? Math.max(1, ...overview.tools.map((tool) => tool.count))
    : 1;
  const trendTotal = overview
    ? overview.trend.reduce((sum, day) => sum + day.runs, 0)
    : 0;

  return (
    <section
      aria-label="AI operations overview"
      aria-busy={isLoading}
      className="overflow-hidden rounded-3xl border border-border-subtle bg-white shadow-bento"
    >
      <header className="flex flex-col gap-3 border-b border-border-subtle px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-forest text-brand-lime">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="break-words text-sm font-bold leading-snug text-text-ink">
              AI operations overview
            </h2>
            <p className="break-words text-[11px] leading-relaxed text-text-body/70">
              {overview
                ? `${overview.range.label} · Updated ${formatDateTime(
                    overview.generatedAt
                  )}`
                : "Loading platform AI telemetry…"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="AI operations time range"
            className="grid flex-1 grid-cols-3 gap-1 rounded-full border border-border-subtle bg-surface-bento/60 p-1 min-[360px]:flex-none"
          >
            {RANGE_OPTIONS.map((option) => {
              const active = range === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onRangeChange(option.value)}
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
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Refresh AI operations overview"
            title="Refresh overview"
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

      <div className="space-y-5 p-4 sm:p-6">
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
              onClick={onRefresh}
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
          <div className="space-y-4" aria-label="Loading AI operations data">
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
            <div className="grid gap-5 xl:grid-cols-12">
              <div className="edudrop-shimmer h-64 rounded-2xl xl:col-span-8" />
              <div className="edudrop-shimmer h-64 rounded-2xl xl:col-span-4" />
            </div>
          </div>
        ) : !overview ? (
          <div className="rounded-2xl border border-dashed border-border-subtle bg-[#FAFBFB] px-4 py-10 text-center text-xs text-text-body/70">
            No AI operations data is available yet.
          </div>
        ) : (
          <>
            {/* Service health strip */}
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-2xl border px-3.5 py-2.5 text-xs",
                overview.health.configured
                  ? "border-surface-forest/15 bg-surface-forest/[0.04]"
                  : "border-amber-200 bg-amber-50"
              )}
            >
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    overview.health.configured
                      ? "bg-surface-forest"
                      : "bg-amber-500"
                  )}
                  aria-hidden="true"
                />
                <span className="shrink-0 font-semibold text-text-ink">
                  {overview.health.configured
                    ? "AI service configured"
                    : "AI service not configured"}
                </span>
                <span className="min-w-0 break-words text-text-body/75">
                  {overview.health.configured
                    ? `${overview.health.provider} · ${overview.health.model || "default model"}`
                    : "Add GEMINI_API_KEY in backend/.env to enable new AI runs."}
                </span>
              </span>
              <span className="text-[11px] text-text-body/70">
                {overview.range.label} · keys stay server-side
              </span>
            </div>

            {/* KPI cards */}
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

            {/* Trend + usage mix */}
            <div className="grid gap-5 xl:grid-cols-12">
              <div className="min-w-0 rounded-2xl border border-border-subtle bg-white p-3.5 sm:p-4 xl:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-text-ink">
                      Daily run volume
                    </h3>
                    <p className="mt-0.5 text-[11px] text-text-body/65">
                      Last {overview.trend.length} days ·{" "}
                      {overview.trend[0]?.date
                        ? `${formatDayShort(overview.trend[0].date)} – ${formatDayShort(
                            overview.trend[overview.trend.length - 1].date
                          )}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[10px] font-medium text-text-body/75">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 rounded-sm bg-surface-forest"
                        aria-hidden="true"
                      />
                      Completed
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 rounded-sm bg-amber-500"
                        aria-hidden="true"
                      />
                      Failed / aborted
                    </span>
                  </div>
                </div>

                {trendTotal === 0 ? (
                  <div className="mt-4 flex h-[164px] items-center justify-center rounded-xl border border-dashed border-border-subtle bg-[#FAFBFB] text-xs text-text-body/65">
                    No runs in the last {overview.trend.length} days.
                  </div>
                ) : (
                  <div
                    role="img"
                    aria-label={`Daily run volume for the last ${overview.trend.length} days: ${trendTotal} total runs`}
                    className="mt-4 flex h-[164px] items-end gap-1 sm:gap-1.5"
                  >
                    {overview.trend.map((day, index) => {
                      const failures = Math.min(day.failures, day.runs);
                      const completed = Math.max(0, day.runs - failures);
                      const heightPercent =
                        day.runs > 0
                          ? Math.max(4, Math.round((day.runs / maxTrendRuns) * 100))
                          : 0;
                      const showLabel =
                        index === 0 ||
                        index === overview.trend.length - 1 ||
                        index % 3 === 0;
                      return (
                        <div
                          key={day.date}
                          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                        >
                          <div
                            className="flex h-[132px] w-full items-end justify-center"
                            title={`${formatDayLong(day.date)}: ${
                              day.runs
                            } runs, ${day.failures} failed/aborted, ${
                              day.tokens
                            } tokens`}
                          >
                            {day.runs > 0 ? (
                              <div
                                className="flex w-full max-w-[18px] flex-col-reverse overflow-hidden rounded-t-md"
                                style={{ height: `${heightPercent}%` }}
                              >
                                {completed > 0 && (
                                  <div
                                    className="min-h-[2px] bg-surface-forest"
                                    style={{ flexGrow: completed }}
                                  />
                                )}
                                {failures > 0 && (
                                  <div
                                    className="min-h-[2px] bg-amber-500"
                                    style={{ flexGrow: failures }}
                                  />
                                )}
                              </div>
                            ) : (
                              <div className="h-[2px] w-full max-w-[18px] rounded-full bg-border-subtle" />
                            )}
                          </div>
                          <span
                            className={cn(
                              "whitespace-nowrap text-[9px] text-text-body/60",
                              !showLabel && "hidden sm:block"
                            )}
                          >
                            {formatDayShort(day.date)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="min-w-0 rounded-2xl border border-border-subtle bg-white p-3.5 sm:p-4 xl:col-span-4">
                <h3 className="text-sm font-bold text-text-ink">Usage mix</h3>
                <p className="mt-0.5 text-[11px] text-text-body/65">
                  Runs by mode and top tools in this range
                </p>

                <div className="mt-4 space-y-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-text-body/65">
                      By mode
                    </p>
                    {overview.modes.length === 0 ? (
                      <p className="mt-2 text-xs text-text-body/65">
                        No runs in this range.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-2.5">
                        {overview.modes.map((mode) => (
                          <li key={mode.mode}>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px]">
                              <span className="min-w-0 break-words font-semibold leading-snug text-text-ink">
                                {modeLabel(mode.mode)}
                              </span>
                              <span className="shrink-0 tabular-nums text-text-body/70">
                                {mode.runs} run{mode.runs === 1 ? "" : "s"} ·{" "}
                                {formatCompact(mode.tokens)} tok
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-bento">
                              <div
                                className="h-full rounded-full bg-surface-forest"
                                style={{
                                  width: `${Math.max(
                                    4,
                                    Math.round((mode.runs / maxModeRuns) * 100)
                                  )}%`,
                                }}
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="border-t border-border-subtle/80 pt-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-text-body/65">
                      Top tools
                    </p>
                    {overview.tools.length === 0 ? (
                      <p className="mt-2 text-xs text-text-body/65">
                        No tool calls in this range.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {overview.tools.map((tool) => (
                          <li key={tool.name}>
                            <div className="flex items-start justify-between gap-2 text-[11px]">
                              <span className="min-w-0 break-words leading-snug text-text-body">
                                {tool.label}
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
                </div>
              </div>
            </div>

            {/* Runs + feedback */}
            <div className="grid gap-5 xl:grid-cols-12">
              <CardShell
                title="Recent AI runs"
                subtitle="Latest runs across donor, bursar, and admin roles"
                className="xl:col-span-7"
              >
                {overview.recentRuns.length === 0 ? (
                  <EmptyList label="No AI runs in this range." />
                ) : (
                  <ul className="divide-y divide-border-subtle/75">
                    {overview.recentRuns.map((run) => (
                      <li
                        key={run.id}
                        className="flex flex-col gap-1.5 px-3.5 py-3 sm:px-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <StatusPill status={run.status} />
                            <span className="text-xs font-semibold text-text-ink">
                              {modeLabel(run.mode)}
                            </span>
                            <span className="rounded-full bg-surface-bento/70 px-1.5 py-0.5 text-[10px] font-medium capitalize text-text-body">
                              {run.role}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10px] text-text-body/60">
                            {formatDateTime(run.createdAt)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-body/75">
                          <span className="max-w-full break-all">
                            {run.userEmail || "Unknown account"}
                          </span>
                          <span className="tabular-nums">
                            {formatCompact(run.totalTokens)} tokens
                          </span>
                          <span>{formatLatency(run.latencyMs)}</span>
                          <span>
                            {run.toolCallCount} tool
                            {run.toolCallCount === 1 ? "" : "s"}
                          </span>
                          {run.feedback && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 font-semibold",
                                run.feedback === "up"
                                  ? "text-surface-forest"
                                  : "text-amber-700"
                              )}
                            >
                              {run.feedback === "up" ? (
                                <ThumbsUp
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ThumbsDown
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              )}
                              {run.feedback === "up"
                                ? "Rated helpful"
                                : "Rated not helpful"}
                            </span>
                          )}
                        </div>
                        {run.errorCode && (
                          <p className="break-words text-[10px] leading-relaxed text-amber-700">
                            {run.errorCode}
                            {run.errorMessage ? ` · ${run.errorMessage}` : ""}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </CardShell>

              <CardShell
                title="Feedback review"
                subtitle="Latest thumbs up and down ratings from users"
                className="xl:col-span-5"
              >
                {overview.recentFeedback.length === 0 ? (
                  <EmptyList label="No feedback ratings in this range." />
                ) : (
                  <ul className="divide-y divide-border-subtle/75">
                    {overview.recentFeedback.map((feedback) => (
                      <li
                        key={feedback.id}
                        className="flex items-start gap-2.5 px-3.5 py-3 sm:px-4"
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                            feedback.rating === "up"
                              ? "bg-surface-forest/10 text-surface-forest"
                              : "bg-amber-50 text-amber-700"
                          )}
                          aria-hidden="true"
                        >
                          {feedback.rating === "up" ? (
                            <ThumbsUp className="h-3.5 w-3.5" />
                          ) : (
                            <ThumbsDown className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                            <span className="text-xs font-semibold text-text-ink">
                              {feedback.rating === "up"
                                ? "Helpful"
                                : "Not helpful"}
                            </span>
                            <span className="shrink-0 text-[10px] text-text-body/60">
                              {formatDateTime(feedback.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 break-words text-xs leading-relaxed text-text-body">
                            {feedback.comment || "No comment left."}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-text-body/65">
                            <span>{feedback.actorEmail || "Unknown account"}</span>
                            {feedback.runMode && (
                              <span>
                                · {modeLabel(feedback.runMode)} run
                                {feedback.runStatus
                                  ? ` (${feedback.runStatus})`
                                  : ""}
                              </span>
                            )}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardShell>
            </div>

            {/* Intake + audit */}
            <div className="grid gap-5 xl:grid-cols-12">
              <CardShell
                title="Intake oversight"
                subtitle="Recent bursar intake drafts and approvals across schools"
                className="xl:col-span-7"
              >
                {overview.recentIntake.length === 0 ? (
                  <EmptyList label="No bursar intake drafts in this range. New drafts will appear here across all schools." />
                ) : (
                  <ul className="divide-y divide-border-subtle/75">
                    {overview.recentIntake.map((draft) => (
                      <li
                        key={draft.id}
                        className="flex flex-col gap-1.5 px-3.5 py-3 sm:px-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="break-words text-xs font-bold text-text-ink">
                              {draft.title}
                            </p>
                            <p className="mt-0.5 break-words text-[11px] text-text-body/70">
                              {draft.schoolName}
                            </p>
                          </div>
                          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
                            <StatusPill status={draft.status} />
                            {draft.reference && (
                              <span className="max-w-full break-all rounded-full border border-border-subtle bg-white px-2 py-0.5 text-[10px] font-semibold text-text-body">
                                {draft.reference}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-body/75">
                          <span>
                            {draft.itemCount} item
                            {draft.itemCount === 1 ? "" : "s"}
                          </span>
                          <span>
                            {draft.matchedItemCount}/{draft.itemCount} matched
                          </span>
                          <span
                            className={cn(
                              draft.needsReviewCount > 0
                                ? "font-semibold text-amber-700"
                                : "text-text-body/75"
                            )}
                          >
                            {draft.needsReviewCount} needs review
                          </span>
                          <span className="font-semibold tabular-nums text-text-ink">
                            {formatUsd(draft.estimatedTotal)}
                          </span>
                          <span className="text-text-body/60">
                            Updated {formatDateTime(draft.updatedAt)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardShell>

              <CardShell
                title="Audit trail"
                subtitle="Latest verified AI actions and approvals"
                className="xl:col-span-5"
              >
                {overview.audit.length === 0 ? (
                  <EmptyList label="No audit events in this range." />
                ) : (
                  <ul className="divide-y divide-border-subtle/75">
                    {overview.audit.map((entry) => {
                      const metadataEntries = Object.entries(
                        entry.metadata || {}
                      ).slice(0, 3);
                      return (
                        <li
                          key={entry.id}
                          className="flex flex-col gap-1 px-3.5 py-3 sm:px-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="min-w-0 break-all rounded-md bg-surface-bento/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-ink">
                              {entry.action}
                            </span>
                            <span className="shrink-0 text-[10px] text-text-body/60">
                              {formatDateTime(entry.createdAt)}
                            </span>
                          </div>
                          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-text-body/75">
                            {entry.actorRole && (
                              <span className="rounded-full bg-surface-forest/10 px-1.5 py-0.5 text-[10px] font-semibold capitalize text-surface-forest">
                                {entry.actorRole}
                              </span>
                            )}
                            <span className="break-all">
                              {entry.actorEmail || "System / unknown actor"}
                            </span>
                            <span className="text-text-body/60">
                              · {entry.entityType}
                              {entry.entityId
                                ? ` ${String(entry.entityId).slice(-6)}`
                                : ""}
                            </span>
                          </p>
                          {metadataEntries.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {metadataEntries.map(([key, value]) => (
                                <span
                                  key={`${entry.id}-${key}`}
                                  className="max-w-full break-all rounded-full border border-border-subtle bg-[#FAFBFB] px-2 py-0.5 text-[10px] text-text-body/70"
                                >
                                  {key}: {value === null ? "—" : String(value)}
                                </span>
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardShell>
            </div>

            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-text-body/65">
              <CheckCircle2
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surface-forest"
                aria-hidden="true"
              />
              Metrics are computed from AI runs, feedback, intake drafts, and
              audit logs. Refresh to see activity from new runs.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

export default AdminOpsOverview;
