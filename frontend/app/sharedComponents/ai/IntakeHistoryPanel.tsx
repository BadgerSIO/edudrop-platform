"use client";

import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/app/utility/orderStage";
import {
  formatIntakeDateTime,
  intakeSourceLabel,
} from "@/app/utility/intakeDraft";
import type { AiIntakeDraftSummary } from "@/app/types/ai";

interface IntakeHistoryPanelProps {
  drafts: AiIntakeDraftSummary[];
  activeDraftId: string | null;
  isLoadingList: boolean;
  isLoadingDraft: boolean;
  isExtracting: boolean;
  isSaving: boolean;
  isApproving: boolean;
  listError: string | null;
  onSelectDraft: (id: string) => void;
  onRefresh: () => void;
}

const APPROVAL_STEPS = [
  {
    title: "AI proposes, you decide",
    description:
      "Extracted items stay editable, and uncertain catalog matches need your confirmation.",
    icon: ClipboardList,
  },
  {
    title: "Server-side pricing",
    description:
      "Line totals are recalculated from the active EduDrop catalog when saved and approved.",
    icon: Package,
  },
  {
    title: "Approval is a reference",
    description:
      "Approving locks a snapshot with an INT- reference. It does not place an order or change campus needs.",
    icon: ShieldCheck,
  },
];

function SourceIcon({ item }: { item: AiIntakeDraftSummary }) {
  if (item.sourceType === "text") {
    return <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  if (item.sourceType === "pdf") {
    return <FileText className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  return <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />;
}

export function IntakeHistoryPanel({
  drafts,
  activeDraftId,
  isLoadingList,
  isLoadingDraft,
  isExtracting,
  isSaving,
  isApproving,
  listError,
  onSelectDraft,
  onRefresh,
}: IntakeHistoryPanelProps) {
  const interactionsLocked =
    isLoadingDraft || isExtracting || isSaving || isApproving;

  return (
    <div className="space-y-4">
      <section
        aria-label="Recent intake drafts"
        className="overflow-hidden rounded-3xl border border-border-subtle bg-white shadow-bento"
      >
        <header className="flex items-center justify-between gap-2 border-b border-border-subtle px-4 py-3.5">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-text-ink">Recent drafts</h2>
            <p className="mt-0.5 text-[11px] text-text-body/70">
              Saved for your campus account
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoadingList}
            aria-label="Refresh recent drafts"
            title="Refresh recent drafts"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-white text-text-body transition-colors hover:border-surface-forest/35 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                isLoadingList && "animate-spin motion-reduce:animate-none"
              )}
              aria-hidden="true"
            />
          </button>
        </header>

        <div className="space-y-2.5 p-3.5">
          {listError && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11px] leading-relaxed text-red-700"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <p className="min-w-0 flex-1">{listError}</p>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoadingList}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:border-red-300 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:opacity-50"
              >
                {isLoadingList && (
                  <Loader2
                    className="h-3 w-3 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                Try again
              </button>
            </div>
          )}

          {isLoadingList && drafts.length === 0 ? (
            <div className="space-y-2.5" aria-label="Loading drafts">
              {[0, 1, 2].map((key) => (
                <div
                  key={key}
                  aria-hidden="true"
                  className="edudrop-shimmer h-[74px] w-full rounded-2xl"
                />
              ))}
            </div>
          ) : drafts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border-subtle bg-[#FAFBFB] px-3 py-6 text-center">
              <div
                className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-surface-forest/10 text-surface-forest"
                aria-hidden="true"
              >
                <ClipboardList className="h-4 w-4" />
              </div>
              <p className="mt-2 text-xs font-bold text-text-ink">
                No drafts yet
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-text-body/70">
                Extract a document or paste a supply list to start your first
                catalog-matched draft.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {drafts.map((item) => {
                const active = item.id === activeDraftId;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelectDraft(item.id)}
                      disabled={interactionsLocked}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "w-full rounded-2xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-60",
                        active
                          ? "border-surface-forest/35 bg-surface-forest/[0.05] shadow-sm"
                          : "border-border-subtle bg-white hover:border-surface-forest/25 hover:bg-surface-bento/40"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-start gap-2">
                          <span
                            className={cn(
                              "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                              active
                                ? "bg-surface-forest text-brand-lime"
                                : "bg-surface-forest/10 text-surface-forest"
                            )}
                            aria-hidden="true"
                          >
                            <SourceIcon item={item} />
                          </span>
                          <div className="min-w-0">
                            <p className="line-clamp-2 break-words text-xs font-bold leading-snug text-text-ink">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-text-body/70">
                              {item.itemCount}{" "}
                              {item.itemCount === 1 ? "item" : "items"} ·{" "}
                              {formatUsd(item.estimatedTotal)}
                            </p>
                          </div>
                        </div>
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                            item.status === "approved"
                              ? "border-surface-forest/20 bg-surface-forest/10 text-surface-forest"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                          )}
                        >
                          {item.status === "approved" ? (
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                          ) : (
                            <Lock className="h-3 w-3" aria-hidden="true" />
                          )}
                          {item.status === "approved" ? "Approved" : "Draft"}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border-subtle/70 pt-2 text-[10px] text-text-body/65">
                        <span className="truncate">
                          {intakeSourceLabel(item.sourceType, item.sourceFileName)}
                        </span>
                        <span>{formatIntakeDateTime(item.updatedAt)}</span>
                      </div>
                      {item.status === "approved" && item.reference ? (
                        <p className="mt-1 break-all text-[10px] font-semibold text-surface-forest">
                          {item.reference}
                        </p>
                      ) : item.needsReviewCount > 0 ? (
                        <p className="mt-1 text-[10px] font-semibold text-amber-700">
                          {item.needsReviewCount}{" "}
                          {item.needsReviewCount === 1
                            ? "item needs review"
                            : "items need review"}
                        </p>
                      ) : (
                        <p className="mt-1 text-[10px] font-semibold text-surface-forest">
                          Ready for approval
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section
        aria-label="How approval works"
        className="rounded-3xl border border-border-subtle bg-white p-4 shadow-bento"
      >
        <div className="flex items-center gap-2">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-forest text-brand-lime"
            aria-hidden="true"
          >
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-text-ink">
              Human review built in
            </h2>
            <p className="text-[11px] text-text-body/70">
              What the agent does and does not do
            </p>
          </div>
        </div>
        <ul className="mt-3 space-y-3">
          {APPROVAL_STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="flex items-start gap-2.5">
                <span
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-forest/10 text-surface-forest"
                  aria-hidden="true"
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-text-ink">
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-text-body/75">
                    {step.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export default IntakeHistoryPanel;
