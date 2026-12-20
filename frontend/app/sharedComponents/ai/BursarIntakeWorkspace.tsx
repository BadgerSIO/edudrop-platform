"use client";

import React, { useCallback, useState } from "react";
import toast from "react-hot-toast";
import {
  AlertCircle,
  FileUp,
  Lock,
  Package,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import SectionEyebrow from "@/app/sharedComponents/ui/SectionEyebrow";
import { useBursarIntake } from "@/app/hooks/useBursarIntake";
import type { AiIntakeDraft, AiIntakeUpdatePayload } from "@/app/types/ai";
import IntakeSourceCard from "./IntakeSourceCard";
import IntakeDraftEditor from "./IntakeDraftEditor";
import IntakeHistoryPanel from "./IntakeHistoryPanel";

const WORKFLOW_STEPS = [
  {
    title: "Extract requested items",
    description: "Reads an image, PDF, or pasted list into editable lines.",
  },
  {
    title: "Match the live catalog",
    description: "Active products and server-side prices are verified.",
  },
  {
    title: "Review and edit",
    description: "Adjust quantities, priorities, matches, and notes.",
  },
  {
    title: "Approve a reference",
    description: "Locks a snapshot with an INT- code; no order is placed.",
  },
];

const FEATURE_PILLS = [
  { label: "Document & text intake", icon: FileUp },
  { label: "Catalog matching", icon: Package },
  { label: "Human approval", icon: ShieldCheck },
  { label: "Campus-scoped", icon: Lock },
];

export function BursarIntakeWorkspace() {
  const {
    drafts,
    catalog,
    activeDraft,
    isLoadingList,
    listError,
    isLoadingDraft,
    isExtracting,
    extractionStage,
    extractionStages,
    extractError,
    isSaving,
    isApproving,
    actionError,
    loadList,
    selectDraft,
    extractFromFile,
    extractFromText,
    saveDraft,
    approveDraft,
    clearActiveDraft,
    clearActionError,
    clearExtractError,
  } = useBursarIntake();

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const handleDirtyChange = useCallback((dirty: boolean) => {
    setHasUnsavedChanges(dirty);
  }, []);

  const handleExtractFile = useCallback(
    async (file: File, notes: string) => {
      const result = await extractFromFile(file, notes);
      if (result.ok && result.data?.draft) {
        setHasUnsavedChanges(false);
        const count = result.data.draft.totals.itemCount;
        toast.success(
          `Draft prepared — ${count} ${count === 1 ? "item" : "items"} extracted for review.`
        );
      }
      return { ok: result.ok };
    },
    [extractFromFile]
  );

  const handleExtractText = useCallback(
    async (text: string, notes: string) => {
      const result = await extractFromText(text, notes);
      if (result.ok && result.data?.draft) {
        setHasUnsavedChanges(false);
        const count = result.data.draft.totals.itemCount;
        toast.success(
          `Draft prepared — ${count} ${count === 1 ? "item" : "items"} extracted for review.`
        );
      }
      return { ok: result.ok };
    },
    [extractFromText]
  );

  const handleSave = useCallback(
    async (payload: AiIntakeUpdatePayload): Promise<AiIntakeDraft | null> => {
      if (!activeDraft) return null;
      const result = await saveDraft(activeDraft.id, payload);
      if (result.ok && result.data) {
        setHasUnsavedChanges(false);
        toast.success("Draft saved");
        return result.data;
      }
      return null;
    },
    [activeDraft, saveDraft]
  );

  const handleApprove = useCallback(
    async (
      payload: AiIntakeUpdatePayload,
      saveFirst: boolean
    ): Promise<AiIntakeDraft | null> => {
      if (!activeDraft) return null;
      if (saveFirst) {
        const saved = await saveDraft(activeDraft.id, payload);
        if (!saved.ok || !saved.data) return null;
      }
      const approved = await approveDraft(activeDraft.id);
      if (approved.ok && approved.data) {
        setHasUnsavedChanges(false);
        toast.success(
          `Request approved${
            approved.data.reference ? ` · ${approved.data.reference}` : ""
          }`
        );
        return approved.data;
      }
      return null;
    },
    [activeDraft, saveDraft, approveDraft]
  );

  const handleSelectDraft = useCallback(
    async (id: string) => {
      if (
        id === activeDraft?.id ||
        isLoadingDraft ||
        isSaving ||
        isApproving ||
        isExtracting
      ) {
        return;
      }
      if (hasUnsavedChanges && typeof window !== "undefined") {
        const confirmed = window.confirm(
          "You have unsaved changes in this draft. Discard them and open another draft?"
        );
        if (!confirmed) return;
      }
      const result = await selectDraft(id);
      if (result.ok) {
        setHasUnsavedChanges(false);
      } else if (result.message) {
        toast.error(result.message);
      }
    },
    [
      activeDraft?.id,
      hasUnsavedChanges,
      isApproving,
      isExtracting,
      isLoadingDraft,
      isSaving,
      selectDraft,
    ]
  );

  const handleStartNew = useCallback(() => {
    clearActiveDraft();
    setHasUnsavedChanges(false);
    if (typeof window !== "undefined") {
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      document.getElementById("intake-source-card")?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  }, [clearActiveDraft]);

  const statusText = isExtracting
    ? "Extracting and matching catalog items…"
    : activeDraft
      ? activeDraft.status === "approved"
        ? `Approved · ${activeDraft.reference || "reference saved"}`
        : hasUnsavedChanges
          ? "Draft has unsaved edits"
          : "Draft saved to your campus workspace"
      : "Ready for a supply request";

  return (
    <div className="-mx-4 space-y-6 sm:mx-0">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-surface-forest p-4 text-on-forest shadow-bento sm:p-7 lg:p-8">
        <div
          className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full border border-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full border border-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 right-40 h-48 w-48 rounded-full bg-brand-lime/[0.08]"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0 max-w-2xl">
            <SectionEyebrow
              variant="dark"
              className="max-w-full whitespace-nowrap px-3 py-1 text-[10px] sm:px-4 sm:py-1.5 sm:text-xs"
            >
              <Sparkles
                className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5"
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">
                Intake Agent
                <span className="hidden min-[380px]:inline">
                  {" "}
                  · Bursar workspace
                </span>
              </span>
            </SectionEyebrow>

            <h1 className="mt-4 text-balance text-[1.35rem] font-bold leading-[1.2] tracking-tight text-white sm:text-3xl sm:leading-tight lg:text-[2.15rem] lg:leading-[1.12]">
              Turn a supply request into a catalog-ready draft.
            </h1>
            <p className="mt-3 max-w-xl text-xs leading-relaxed text-on-forest-muted sm:text-base">
              Upload a photo or PDF, or paste a list. The Intake Agent extracts
              requested items, matches them to the active EduDrop catalog, and
              waits for your review before anything is approved.
            </p>

            <ul
              className="mt-5 flex flex-wrap gap-2"
              aria-label="Intake Agent capabilities"
            >
              {FEATURE_PILLS.map((pill) => {
                const Icon = pill.icon;
                return (
                  <li
                    key={pill.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-on-forest backdrop-blur-sm"
                  >
                    <Icon
                      className="h-3 w-3 shrink-0 text-brand-lime"
                      aria-hidden="true"
                    />
                    {pill.label}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="hidden shrink-0 xl:block">
            <div className="w-[264px] rounded-2xl border border-white/15 bg-white/[0.07] p-4 backdrop-blur-sm">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-on-forest-muted">
                How intake works
              </p>
              <ol className="mt-3 space-y-2.5">
                {WORKFLOW_STEPS.map((step, index) => (
                  <li
                    key={step.title}
                    className="flex items-start gap-2.5 text-xs"
                  >
                    <span
                      className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-lime text-[10px] font-bold text-surface-forest"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold leading-snug text-white">
                        {step.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-on-forest-muted">
                        {step.description}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      <div className="flex items-center justify-between gap-2 px-1">
        <p
          className="min-w-0 truncate text-[11px] text-text-body/70"
          aria-live="polite"
        >
          {statusText}
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <div id="intake-source-card" className="scroll-mt-24">
            <IntakeSourceCard
              isExtracting={isExtracting}
              extractionStage={extractionStage}
              extractionStages={extractionStages}
              error={extractError}
              hasUnsavedChanges={hasUnsavedChanges}
              onExtractFile={handleExtractFile}
              onExtractText={handleExtractText}
              onClearError={clearExtractError}
            />
          </div>

          {!activeDraft && actionError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <p className="min-w-0 flex-1 leading-relaxed">{actionError}</p>
              <button
                type="button"
                onClick={clearActionError}
                aria-label="Dismiss error"
                className="shrink-0 rounded-md p-0.5 text-red-500 transition-colors hover:bg-red-100 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <IntakeDraftEditor
            draft={activeDraft}
            catalog={catalog}
            isLoadingDraft={isLoadingDraft}
            isSaving={isSaving}
            isApproving={isApproving}
            actionError={actionError}
            onDirtyChange={handleDirtyChange}
            onSave={handleSave}
            onApprove={handleApprove}
            onClearError={clearActionError}
            onStartNew={handleStartNew}
          />
        </div>

        <aside className="min-w-0">
          <IntakeHistoryPanel
            drafts={drafts}
            activeDraftId={activeDraft?.id ?? null}
            isLoadingList={isLoadingList}
            isLoadingDraft={isLoadingDraft}
            isExtracting={isExtracting}
            isSaving={isSaving}
            isApproving={isApproving}
            listError={listError}
            onSelectDraft={handleSelectDraft}
            onRefresh={() => {
              void loadList();
            }}
          />
        </aside>
      </div>
    </div>
  );
}

export default BursarIntakeWorkspace;
