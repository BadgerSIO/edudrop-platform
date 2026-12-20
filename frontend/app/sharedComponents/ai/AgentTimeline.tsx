"use client";

import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Wrench,
} from "lucide-react";
import type { AiStep, AiToolCall } from "@/app/types/ai";
import { cn } from "@/lib/utils";

interface AgentTimelineProps {
  steps?: AiStep[];
  tools?: AiToolCall[];
  isLive?: boolean;
  className?: string;
}

function formatDuration(durationMs?: number): string | null {
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs)) {
    return null;
  }
  if (durationMs < 1) return "<1 ms";
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
}

export function AgentTimeline({
  steps = [],
  tools = [],
  isLive = false,
  className,
}: AgentTimelineProps) {
  if (steps.length === 0 && tools.length === 0) return null;

  return (
    <div
      className={cn(
        "mt-2 min-w-0 rounded-xl border border-border-subtle/80 bg-surface-bento/55 px-3 py-2.5 sm:px-3.5 sm:py-3",
        className
      )}
      aria-label="Agent activity timeline"
    >
      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-text-muted">
        <span
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            isLive ? "animate-pulse bg-brand-lime" : "bg-surface-forest/45"
          )}
          aria-hidden="true"
        />
        <span>Agent activity</span>
        {isLive && (
          <span className="font-medium normal-case tracking-normal text-text-muted">
            · live
          </span>
        )}
      </div>

      <ol className="mt-2 space-y-2">
        {steps.map((step) => {
          const running = step.status === "running";
          return (
            <li
              key={`step-${step.id}`}
              className="flex items-center gap-2 text-xs"
            >
              {running ? (
                <Loader2
                  className="h-3.5 w-3.5 shrink-0 animate-spin text-surface-forest"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0 text-surface-forest"
                  aria-hidden="true"
                />
              )}
              <span
                className={cn(
                  "leading-snug",
                  running ? "font-medium text-text-ink" : "text-text-body"
                )}
              >
                {step.label}
              </span>
            </li>
          );
        })}

        {tools.map((tool) => {
          const running = tool.status === "running";
          const failed = tool.status === "error";
          const duration = formatDuration(tool.durationMs);

          return (
            <li key={`tool-${tool.id}`} className="flex items-start gap-2 text-xs">
              <span className="mt-0.5 shrink-0" aria-hidden="true">
                {running ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-surface-forest" />
                ) : failed ? (
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                ) : (
                  <Wrench className="h-3.5 w-3.5 text-surface-forest" />
                )}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="min-w-0 break-words font-medium leading-snug text-text-ink">
                    {tool.label}
                  </span>
                  {tool.summary && (
                    <span
                      className={cn(
                        "min-w-0 break-words leading-snug",
                        failed ? "text-amber-700" : "text-text-body"
                      )}
                    >
                      · {tool.summary}
                    </span>
                  )}
                  {duration && (
                    <span className="shrink-0 text-[10px] tabular-nums text-text-muted">
                      ({duration})
                    </span>
                  )}
                </div>
                {(tool.name || tool.argsSummary) && (
                  <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-relaxed text-text-muted">
                    <code className="max-w-full break-all rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-text-body ring-1 ring-border-subtle/80">
                      {tool.name}
                    </code>
                    {tool.argsSummary && (
                      <span className="min-w-0 break-words">{tool.argsSummary}</span>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default AgentTimeline;
