"use client";

import React, { useRef, useState, type DragEvent, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  ClipboardPaste,
  FileText,
  FileUp,
  Image as ImageIcon,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatFileSize,
  INTAKE_MAX_NOTES_LENGTH,
  INTAKE_MAX_TEXT_LENGTH,
  INTAKE_SAMPLE_TEXT,
  validateIntakeFile,
} from "@/app/utility/intakeDraft";

interface IntakeSourceCardProps {
  isExtracting: boolean;
  extractionStage: number;
  extractionStages: readonly string[];
  error: string | null;
  hasUnsavedChanges: boolean;
  onExtractFile: (file: File, notes: string) => Promise<{ ok: boolean }>;
  onExtractText: (text: string, notes: string) => Promise<{ ok: boolean }>;
  onClearError: () => void;
}

type SourceMode = "file" | "text";

export function IntakeSourceCard({
  isExtracting,
  extractionStage,
  extractionStages,
  error,
  hasUnsavedChanges,
  onExtractFile,
  onExtractText,
  onClearError,
}: IntakeSourceCardProps) {
  const [mode, setMode] = useState<SourceMode>("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [agentNotes, setAgentNotes] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [activeSourceLabel, setActiveSourceLabel] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const visibleError = clientError || error;

  const clearErrors = () => {
    setClientError(null);
    onClearError();
  };

  const pickFile = (file: File | undefined | null) => {
    if (!file) return;
    const validationError = validateIntakeFile(file);
    if (validationError) {
      setSelectedFile(null);
      setClientError(validationError);
      return;
    }
    setSelectedFile(file);
    setMode("file");
    clearErrors();
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (isExtracting) return;
    const file = event.dataTransfer?.files?.[0];
    pickFile(file);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (isExtracting) return;
    setDragActive(true);
  };

  const confirmReplaceDraft = (): boolean => {
    if (!hasUnsavedChanges) return true;
    if (typeof window === "undefined") return true;
    return window.confirm(
      "You have unsaved changes in the current draft. Extracting a new request will replace this workspace. Continue?"
    );
  };

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (isExtracting) return;
    clearErrors();

    if (mode === "file") {
      if (!selectedFile) {
        setClientError("Choose a document first, or switch to Paste list.");
        return;
      }
      const validationError = validateIntakeFile(selectedFile);
      if (validationError) {
        setClientError(validationError);
        return;
      }
      if (!confirmReplaceDraft()) return;
      setActiveSourceLabel(
        `${selectedFile.type === "application/pdf" ? "PDF" : "Image"} · ${selectedFile.name}`
      );
      const result = await onExtractFile(selectedFile, agentNotes);
      if (result.ok) {
        setSelectedFile(null);
        setAgentNotes("");
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      setClientError("Paste a supply list first.");
      return;
    }
    if (!confirmReplaceDraft()) return;
    setActiveSourceLabel("Pasted list");
    const result = await onExtractText(trimmed, agentNotes);
    if (result.ok) {
      setText("");
      setAgentNotes("");
    }
  };

  const hasInput =
    mode === "file" ? Boolean(selectedFile) : text.trim().length > 0;

  return (
    <section className="overflow-hidden rounded-3xl border border-border-subtle bg-white shadow-bento">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-forest text-brand-lime">
            <FileUp className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-text-ink">
              New request
            </h2>
            <p className="truncate text-[11px] text-text-muted">
              Upload a document or paste a supply list
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-subtle bg-surface-bento/70 px-2.5 py-1 text-[11px] font-semibold text-text-body">
          <ShieldCheck
            className="h-3.5 w-3.5 text-surface-forest"
            aria-hidden="true"
          />
          Draft only
        </span>
      </header>

      <form onSubmit={handleSubmit} className="space-y-4 p-4 sm:p-6">
        <div
          role="tablist"
          aria-label="Request source"
          className="grid w-full grid-cols-2 gap-1 rounded-full border border-border-subtle bg-surface-bento/60 p-1 sm:inline-grid sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            id="intake-tab-file"
            aria-selected={mode === "file"}
            aria-controls="intake-panel-file"
            disabled={isExtracting}
            onClick={() => {
              setMode("file");
              clearErrors();
            }}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-60",
              mode === "file"
                ? "bg-surface-forest text-white shadow-sm"
                : "text-text-body hover:bg-white hover:text-text-ink"
            )}
          >
            <FileUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Upload file
          </button>
          <button
            type="button"
            role="tab"
            id="intake-tab-text"
            aria-selected={mode === "text"}
            aria-controls="intake-panel-text"
            disabled={isExtracting}
            onClick={() => {
              setMode("text");
              clearErrors();
            }}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-60",
              mode === "text"
                ? "bg-surface-forest text-white shadow-sm"
                : "text-text-body hover:bg-white hover:text-text-ink"
            )}
          >
            <ClipboardPaste className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Paste list
          </button>
        </div>

        {mode === "file" ? (
          <div
            id="intake-panel-file"
            role="tabpanel"
            aria-labelledby="intake-tab-file"
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={() => setDragActive(false)}
            className={cn(
              "rounded-2xl border-2 border-dashed p-4 transition-colors sm:p-5",
              dragActive
                ? "border-surface-forest bg-surface-forest/[0.06]"
                : "border-border-subtle bg-[#FAFBFB]",
              isExtracting && "opacity-70"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                pickFile(file);
                event.target.value = "";
              }}
              disabled={isExtracting}
            />

            {selectedFile ? (
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-forest/10 text-surface-forest">
                  {selectedFile.type === "application/pdf" ? (
                    <FileText className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <ImageIcon className="h-5 w-5" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-text-ink">
                    {selectedFile.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-text-body/80">
                    {formatFileSize(selectedFile.size)}
                    {selectedFile.type === "application/pdf"
                      ? " · PDF"
                      : " · Image"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isExtracting}
                    className="rounded-lg border border-border-subtle bg-white px-2.5 py-1.5 text-[11px] font-semibold text-text-body transition-colors hover:border-surface-forest/35 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      clearErrors();
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    disabled={isExtracting}
                    aria-label="Remove selected file"
                    title="Remove selected file"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-body transition-colors hover:bg-white hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center text-center">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-surface-forest shadow-sm"
                  aria-hidden="true"
                >
                  <FileUp className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-semibold text-text-ink">
                  Drop a supply request here
                </p>
                <p className="mt-1 text-xs leading-relaxed text-text-body/80">
                  JPG, PNG, WebP, or PDF · up to 8 MB
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isExtracting}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-surface-forest/25 bg-white px-3.5 py-1.5 text-xs font-semibold text-surface-forest transition-colors hover:border-surface-forest hover:bg-surface-forest hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
                >
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  Choose file
                </button>
              </div>
            )}
          </div>
        ) : (
          <div
            id="intake-panel-text"
            role="tabpanel"
            aria-labelledby="intake-tab-text"
            className="space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="intake-paste-text"
                className="text-xs font-semibold text-text-ink"
              >
                Supply list
              </label>
              <button
                type="button"
                onClick={() => {
                  setText(INTAKE_SAMPLE_TEXT);
                  clearErrors();
                }}
                disabled={isExtracting}
                className="text-[11px] font-semibold text-surface-forest underline decoration-surface-forest/30 underline-offset-2 transition-colors hover:decoration-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
              >
                Use sample list
              </button>
            </div>
            <textarea
              id="intake-paste-text"
              rows={6}
              value={text}
              disabled={isExtracting}
              maxLength={INTAKE_MAX_TEXT_LENGTH}
              onChange={(event) => {
                setText(event.target.value);
                if (clientError) setClientError(null);
              }}
              placeholder="Paste a supply request, wishlist, or purchase order here — quantities, units, urgency, and delivery notes."
              className="w-full resize-y rounded-2xl border border-border-subtle bg-[#FAFBFB] px-3.5 py-3 text-sm leading-relaxed text-text-ink placeholder:text-text-body/50 focus:border-surface-forest/50 focus:outline-none focus:ring-2 focus:ring-brand-lime/35 disabled:opacity-70"
            />
            <div className="flex items-center justify-between gap-2 text-[11px] text-text-body/70">
              <span>Supports mixed lists, unmatched items, and notes.</span>
              <span className="tabular-nums">
                {text.length}/{INTAKE_MAX_TEXT_LENGTH}
              </span>
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="intake-agent-notes"
            className="flex items-center justify-between gap-2 text-xs font-semibold text-text-ink"
          >
            <span>
              Extra instructions for the agent{" "}
              <span className="font-normal text-text-body/70">(optional)</span>
            </span>
            <span className="text-[11px] font-normal text-text-body/60">
              Trusted guidance
            </span>
          </label>
          <textarea
            id="intake-agent-notes"
            rows={2}
            value={agentNotes}
            disabled={isExtracting}
            maxLength={INTAKE_MAX_NOTES_LENGTH}
            onChange={(event) => setAgentNotes(event.target.value)}
            placeholder="e.g. Ignore the stationery section and deliver to the science wing."
            className="mt-1.5 w-full resize-none rounded-xl border border-border-subtle bg-white px-3 py-2 text-xs leading-relaxed text-text-ink placeholder:text-text-body/50 focus:border-surface-forest/50 focus:outline-none focus:ring-2 focus:ring-brand-lime/35 disabled:opacity-70"
          />
        </div>

        {visibleError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1 leading-relaxed">{visibleError}</p>
            <button
              type="button"
              onClick={clearErrors}
              aria-label="Dismiss error"
              className="shrink-0 rounded-md p-0.5 text-red-500 transition-colors hover:bg-red-100 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {isExtracting && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-surface-forest/15 bg-surface-forest/[0.04] p-4"
          >
            <div className="flex items-center gap-2.5">
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-surface-forest motion-reduce:animate-none"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-text-ink">
                  Extracting & matching your request
                </p>
                <p className="truncate text-[11px] text-text-body/75">
                  {activeSourceLabel || "Reading your request"}
                </p>
              </div>
            </div>
            <ol className="mt-3 space-y-2">
              {extractionStages.map((stage, index) => {
                const done = index < extractionStage;
                const active = index === extractionStage;
                return (
                  <li
                    key={stage}
                    className={cn(
                      "flex items-center gap-2 text-xs",
                      done && "text-surface-forest",
                      active && "font-semibold text-text-ink",
                      !done && !active && "text-text-body/55"
                    )}
                  >
                    {done ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : active ? (
                      <Loader2
                        className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{stage}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2.5 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="inline-flex items-start gap-1.5 text-[11px] leading-relaxed text-text-body/75 sm:items-center">
            <ShieldCheck
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surface-forest sm:mt-0"
              aria-hidden="true"
            />
            Nothing is ordered until you review and approve.
          </p>

          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
            {hasInput && (
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => {
                  if (mode === "file") {
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  } else {
                    setText("");
                  }
                  setAgentNotes("");
                  clearErrors();
                }}
                className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-border-subtle bg-white px-3.5 text-xs font-semibold text-text-body transition-colors hover:border-surface-forest/30 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50 sm:w-auto"
              >
                Clear
              </button>
            )}
            <button
              type="submit"
              disabled={isExtracting || !hasInput}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-surface-forest px-4 text-xs font-bold text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-45 sm:w-auto"
            >
              {isExtracting ? (
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Sparkles className="h-4 w-4 text-brand-lime" aria-hidden="true" />
              )}
              {isExtracting ? "Extracting…" : "Extract & match catalog"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

export default IntakeSourceCard;
