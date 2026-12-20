"use client";

import React from "react";
import {
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AdminAgentMessage as AdminAgentMessageType } from "@/app/types/ai";
import AgentTimeline from "./AgentTimeline";
import FeedbackBar from "./FeedbackBar";
import { MessageBody, TypingDots } from "./AgentMessage";
import AdminInsightCards from "./AdminInsightCards";

interface AdminAgentMessageProps {
  message: AdminAgentMessageType;
  canRetry?: boolean;
  onRetry?: () => void;
  onFeedback?: (rating: "up" | "down") => Promise<boolean>;
  disabled?: boolean;
}

function formatTime(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function AdminAgentMessage({
  message,
  canRetry = false,
  onRetry,
  onFeedback,
  disabled = false,
}: AdminAgentMessageProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-surface-forest px-4 py-2.5 text-sm leading-relaxed text-white shadow-sm">
          {message.content}
        </div>
      </div>
    );
  }

  const time = formatTime(message.createdAt);
  const error = message.error;
  const hasBody = Boolean(message.content);

  return (
    <div className="flex min-w-0 items-start gap-2 sm:gap-3">
      <div
        className="mt-0.5 hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-forest text-brand-lime shadow-sm sm:flex"
        aria-hidden="true"
      >
        <Sparkles className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="font-semibold text-text-ink">Admin Copilot</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-white px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-text-body/70">
            <ShieldCheck className="h-2.5 w-2.5 text-surface-forest" aria-hidden="true" />
            Read-only
          </span>
          {message.streaming ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
              Working…
            </span>
          ) : (
            time && (
              <span
                className="text-[11px] text-text-muted"
                suppressHydrationWarning
              >
                {time}
              </span>
            )
          )}
        </div>

        {(hasBody || message.streaming) && (
          <div
            className="max-w-full break-words rounded-2xl rounded-tl-md border border-border-subtle bg-white px-3 py-2.5 text-sm leading-relaxed text-text-body shadow-xs sm:px-4 sm:py-3"
            aria-live={message.streaming ? "polite" : undefined}
          >
            {hasBody ? <MessageBody content={message.content} /> : <TypingDots />}
          </div>
        )}

        <AgentTimeline
          steps={message.streaming ? message.steps : []}
          tools={message.tools}
          isLive={Boolean(message.streaming)}
        />

        {message.artifact && <AdminInsightCards artifact={message.artifact} />}

        {error && (
          <div
            role="alert"
            className="mt-2 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/85 px-3.5 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span className="leading-relaxed">{error.message}</span>
            </span>
            {error.retryable && canRetry && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                disabled={disabled}
                className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50 sm:self-auto"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Try again
              </button>
            )}
          </div>
        )}

        {!message.streaming &&
          !error &&
          message.runId &&
          onFeedback && (
            <FeedbackBar
              key={message.runId}
              feedback={message.feedback || null}
              onRate={onFeedback}
              disabled={disabled}
            />
          )}
      </div>
    </div>
  );
}

export default AdminAgentMessage;
