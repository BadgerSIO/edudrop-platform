"use client";

import React, { useState } from "react";
import { Check, Loader2, ThumbsDown, ThumbsUp } from "lucide-react";
import type { AiFeedback } from "@/app/types/ai";
import { cn } from "@/lib/utils";

interface FeedbackBarProps {
  feedback: AiFeedback | null;
  onRate: (rating: "up" | "down") => Promise<boolean>;
  disabled?: boolean;
}

export function FeedbackBar({
  feedback,
  onRate,
  disabled = false,
}: FeedbackBarProps) {
  const [saving, setSaving] = useState<"up" | "down" | null>(null);
  const current = feedback?.rating || null;

  const handleRate = async (rating: "up" | "down") => {
    if (disabled || saving || current === rating) return;
    setSaving(rating);
    try {
      await onRate(rating);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 pt-0.5">
      <span className="text-[11px] font-medium text-text-muted">
        {current
          ? "Thanks — your rating was saved."
          : "Was this response helpful?"}
      </span>

      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void handleRate("up")}
          disabled={disabled || saving !== null || current === "up"}
          aria-label="Rate response helpful"
          aria-pressed={current === "up"}
          title="Helpful"
          className={cn(
            "inline-flex h-7 w-7 items-center justify-center rounded-full border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:cursor-default",
            current === "up"
              ? "border-surface-forest bg-surface-forest text-white shadow-sm"
              : "border-border-subtle bg-white text-text-body hover:border-surface-forest/40 hover:text-surface-forest disabled:opacity-50"
          )}
        >
          {saving === "up" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void handleRate("down")}
          disabled={disabled || saving !== null || current === "down"}
          aria-label="Rate response not helpful"
          aria-pressed={current === "down"}
          title="Not helpful"
          className={cn(
            "inline-flex h-7 w-7 items-center justify-center rounded-full border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:cursor-default",
            current === "down"
              ? "border-surface-forest bg-surface-forest text-white shadow-sm"
              : "border-border-subtle bg-white text-text-body hover:border-surface-forest/40 hover:text-surface-forest disabled:opacity-50"
          )}
        >
          {saving === "down" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {current && (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-surface-forest">
          <Check className="h-3 w-3" aria-hidden="true" />
          Saved
        </span>
      )}
    </div>
  );
}

export default FeedbackBar;
