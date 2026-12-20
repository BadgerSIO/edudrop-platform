"use client";

import React from "react";
import {
  ArrowUpRight,
  Compass,
  HeartHandshake,
  Search,
  Sparkles,
} from "lucide-react";
import type { AiRunMode } from "@/app/types/ai";

interface StarterPromptsProps {
  mode: AiRunMode;
  onSelect: (prompt: string) => void;
  disabled?: boolean;
}

interface StarterPrompt {
  label: string;
  prompt: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SEARCH_PROMPTS: StarterPrompt[] = [
  {
    label: "Urgent Texas water needs",
    prompt:
      "Which school in Texas has the most urgent drinking water needs, and what should I fund first?",
    hint: "Searches unmet campus needs by state.",
    icon: Search,
  },
  {
    label: "High-priority needs anywhere",
    prompt:
      "Find the highest-priority unmet campus needs I could fund right now.",
    hint: "Ranks open campus needs by priority.",
    icon: Compass,
  },
  {
    label: "Hydration supplies under $100",
    prompt:
      "Show me hydration or water supplies under $100 that I could sponsor.",
    hint: "Searches the live product catalog.",
    icon: Sparkles,
  },
];

const IMPACT_PROMPTS: StarterPrompt[] = [
  {
    label: "My giving at a glance",
    prompt: "How much have I donated, and which schools has it supported?",
    hint: "Reads your verified order summary.",
    icon: HeartHandshake,
  },
  {
    label: "Needs at my schools",
    prompt: "What unmet needs remain at the schools I already support?",
    hint: "Checks campus needs at funded schools.",
    icon: Compass,
  },
  {
    label: "Recurring & delivery status",
    prompt: "Summarize my recurring plans and delivery pipeline.",
    hint: "Reviews paid orders and monthly plans.",
    icon: Search,
  },
];

export function StarterPrompts({
  mode,
  onSelect,
  disabled = false,
}: StarterPromptsProps) {
  const prompts = mode === "donor_impact" ? IMPACT_PROMPTS : SEARCH_PROMPTS;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-text-ink">
          Try a starter question
        </h2>
        <span className="text-[11px] text-text-muted">
          Tap to ask Copilot
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {prompts.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(item.prompt)}
              className="group flex h-full flex-col items-start gap-1.5 rounded-2xl border border-border-subtle bg-white p-3.5 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-surface-forest/35 hover:shadow-bento focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-50"
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-surface-forest/10 text-surface-forest transition-colors group-hover:bg-surface-forest group-hover:text-brand-lime">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <ArrowUpRight
                  className="h-3.5 w-3.5 text-text-muted transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-surface-forest"
                  aria-hidden="true"
                />
              </span>
              <span className="text-xs font-semibold leading-snug text-text-ink">
                {item.label}
              </span>
              <span className="text-[11px] leading-relaxed text-text-muted">
                {item.hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default StarterPrompts;
