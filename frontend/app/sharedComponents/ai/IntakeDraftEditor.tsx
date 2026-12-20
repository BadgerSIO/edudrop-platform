"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  FileText,
  Loader2,
  Package,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/app/utility/orderStage";
import {
  buildIntakeUpdatePayload,
  computeEditableIntakeTotals,
  countBlockingIntakeItems,
  formatIntakeDateTime,
  INTAKE_DOCUMENT_TYPE_LABELS,
  INTAKE_MAX_DESCRIPTION_LENGTH,
  INTAKE_MAX_ITEM_NOTES_LENGTH,
  INTAKE_MAX_ITEMS,
  INTAKE_MAX_NOTES_LENGTH,
  INTAKE_MAX_QUANTITY,
  INTAKE_MAX_TITLE_LENGTH,
  INTAKE_PRIORITY_LABELS,
  intakeDraftToForm,
  intakeSourceLabel,
  makeEmptyEditableItem,
  validateIntakeForm,
  type EditableIntakeForm,
  type EditableIntakeItem,
} from "@/app/utility/intakeDraft";
import type {
  AiIntakeCatalogOption,
  AiIntakeDraft,
  AiIntakeDraftItem,
  AiIntakeUpdatePayload,
} from "@/app/types/ai";

interface IntakeDraftEditorProps {
  draft: AiIntakeDraft | null;
  catalog: AiIntakeCatalogOption[];
  isLoadingDraft: boolean;
  isSaving: boolean;
  isApproving: boolean;
  actionError: string | null;
  onDirtyChange: (dirty: boolean) => void;
  onSave: (payload: AiIntakeUpdatePayload) => Promise<AiIntakeDraft | null>;
  onApprove: (
    payload: AiIntakeUpdatePayload,
    saveFirst: boolean
  ) => Promise<AiIntakeDraft | null>;
  onClearError: () => void;
  onStartNew: () => void;
}

const INPUT_CLASS =
  "w-full rounded-xl border border-border-subtle bg-white px-3 py-2 text-sm text-text-ink placeholder:text-text-body/45 transition-colors focus:border-surface-forest/50 focus:outline-none focus:ring-2 focus:ring-brand-lime/35 disabled:opacity-60";
const LABEL_CLASS =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-body/75";

function MatchStatusPill({
  state,
}: {
  state: "matched" | "review" | "unmatched";
}) {
  if (state === "matched") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-surface-forest/20 bg-surface-forest/10 px-2 py-0.5 text-[10px] font-bold text-surface-forest">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Matched
      </span>
    );
  }
  if (state === "review") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
        <AlertCircle className="h-3 w-3" aria-hidden="true" />
        Confirm match
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
      <AlertCircle className="h-3 w-3" aria-hidden="true" />
      Needs catalog
    </span>
  );
}

function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "warn" | "good";
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-border-subtle bg-white px-3 py-2.5">
      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-text-body/70">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 truncate text-sm font-bold tabular-nums sm:text-base",
          tone === "warn" && "text-amber-700",
          tone === "good" && "text-surface-forest",
          tone === "default" && "text-text-ink"
        )}
      >
        {value}
      </p>
      {hint && (
        <p className="mt-0.5 truncate text-[10px] text-text-body/65">{hint}</p>
      )}
    </div>
  );
}

function ReadOnlyItemRow({
  item,
  index,
}: {
  item: AiIntakeDraftItem;
  index: number;
}) {
  return (
    <li className="rounded-2xl border border-border-subtle bg-[#FAFBFB] p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-forest/10 text-[11px] font-bold text-surface-forest">
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold text-text-ink">
              {item.description}
            </p>
            <p className="mt-0.5 text-[11px] text-text-body/75">
              {item.quantity} {item.unit} · {INTAKE_PRIORITY_LABELS[item.priority]} priority
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-bold tabular-nums text-text-ink">
            {typeof item.lineTotal === "number" ? formatUsd(item.lineTotal) : "—"}
          </p>
          {typeof item.unitPrice === "number" && (
            <p className="text-[10px] text-text-body/65">
              {formatUsd(item.unitPrice)} each
            </p>
          )}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-white px-2 py-0.5 font-medium text-text-body">
          <Package className="h-3 w-3 text-surface-forest" aria-hidden="true" />
          {item.productTitle || "Unmatched item"}
        </span>
        {item.category && (
          <span className="rounded-full border border-border-subtle bg-white px-2 py-0.5 text-text-body/70">
            {item.category}
          </span>
        )}
        {item.notes && (
          <span className="text-text-body/75">Note: {item.notes}</span>
        )}
      </div>
    </li>
  );
}

export function IntakeDraftEditor({
  draft,
  catalog,
  isLoadingDraft,
  isSaving,
  isApproving,
  actionError,
  onDirtyChange,
  onSave,
  onApprove,
  onClearError,
  onStartNew,
}: IntakeDraftEditorProps) {
  const [form, setForm] = useState<EditableIntakeForm | null>(null);
  const [dirty, setDirty] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmApprove, setConfirmApprove] = useState(false);

  // Hydrate local editable state whenever the server draft changes (open/save/approve).
  useEffect(() => {
    if (!draft) {
      setForm(null);
      setDirty(false);
      setFormError(null);
      setConfirmApprove(false);
      onDirtyChange(false);
      return;
    }
    setForm(intakeDraftToForm(draft));
    setDirty(false);
    setFormError(null);
    setConfirmApprove(false);
    onDirtyChange(false);
  }, [draft, onDirtyChange]);

  const catalogBySlug = useMemo(
    () => new Map(catalog.map((option) => [option.slug, option])),
    [catalog]
  );

  const totals = useMemo(
    () =>
      form
        ? computeEditableIntakeTotals(form.items, catalog)
        : draft?.totals ?? null,
    [form, catalog, draft]
  );

  const blockingCount = useMemo(
    () =>
      form ? countBlockingIntakeItems(form.items, catalog) : 0,
    [form, catalog]
  );

  const isReadOnly = draft?.status === "approved";
  const isBusy = isSaving || isApproving || isLoadingDraft;

  const setDirtyState = (value: boolean) => {
    setDirty(value);
    onDirtyChange(value);
  };

  const patchForm = (updater: (previous: EditableIntakeForm) => EditableIntakeForm) => {
    setForm((previous) => (previous ? updater(previous) : previous));
    setFormError(null);
    setConfirmApprove(false);
    if (actionError) onClearError();
    if (!dirty) setDirtyState(true);
  };

  const updateItem = (itemId: string, patch: Partial<EditableIntakeItem>) => {
    patchForm((previous) => ({
      ...previous,
      items: previous.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleCatalogChange = (itemId: string, slug: string) => {
    patchForm((previous) => ({
      ...previous,
      items: previous.items.map((item) => {
        if (item.id !== itemId) return item;
        if (!slug) {
          return {
            ...item,
            catalogSlug: "",
            matchConfirmed: false,
            matchConfidence: "none",
            matchSource: "unmatched",
            matchReason:
              "Choose a catalog product so this item can be approved.",
          };
        }
        return {
          ...item,
          catalogSlug: slug,
          matchConfirmed: true,
          matchConfidence: "high",
          matchSource: "manual",
          matchReason: "Catalog product selected manually.",
        };
      }),
    }));
  };

  const handleConfirmMatch = (itemId: string) => {
    updateItem(itemId, {
      matchConfirmed: true,
      matchConfidence: "high",
      matchSource: "manual",
      matchReason: "Catalog match confirmed by you.",
    });
  };

  const handleAddItem = () => {
    if (!form) return;
    if (form.items.length >= INTAKE_MAX_ITEMS) {
      setFormError(
        `A request can contain up to ${INTAKE_MAX_ITEMS} line items.`
      );
      return;
    }
    patchForm((previous) => ({
      ...previous,
      items: [...previous.items, makeEmptyEditableItem()],
    }));
  };

  const handleRemoveItem = (itemId: string) => {
    if (!form) return;
    if (form.items.length <= 1) {
      setFormError("Keep at least one line item in the request.");
      return;
    }
    patchForm((previous) => ({
      ...previous,
      items: previous.items.filter((item) => item.id !== itemId),
    }));
  };

  const validateBeforeAction = (): boolean => {
    if (!form) return false;
    const error = validateIntakeForm(form);
    if (error) {
      setFormError(error);
      return false;
    }
    if (blockingCount > 0) {
      setFormError(
        blockingCount === 1
          ? "1 line item still needs a catalog match or confirmation before approval."
          : `${blockingCount} line items still need a catalog match or confirmation before approval.`
      );
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (!draft || !form || isBusy) return;
    const error = validateIntakeForm(form);
    if (error) {
      setFormError(error);
      return;
    }
    const saved = await onSave(buildIntakeUpdatePayload(form));
    if (saved) {
      setFormError(null);
      setConfirmApprove(false);
      setDirtyState(false);
    }
  };

  const handleRequestApproval = () => {
    if (!draft || !form || isBusy) return;
    const error = validateIntakeForm(form);
    if (error) {
      setFormError(error);
      return;
    }
    if (blockingCount > 0) {
      setFormError(
        blockingCount === 1
          ? "1 line item still needs a catalog match or confirmation before approval."
          : `${blockingCount} line items still need a catalog match or confirmation before approval.`
      );
      return;
    }
    setFormError(null);
    setConfirmApprove(true);
  };

  const handleConfirmApproval = async () => {
    if (!draft || !form || isBusy) return;
    if (!validateBeforeAction()) return;
    const approved = await onApprove(buildIntakeUpdatePayload(form), dirty);
    if (approved) {
      setConfirmApprove(false);
      setFormError(null);
      setDirtyState(false);
    }
  };

  if (!draft) {
    return (
      <section
        aria-label="Draft workspace"
        className="rounded-3xl border border-dashed border-border-subtle bg-white p-5 text-center shadow-bento sm:p-8"
      >
        <div
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-forest/10 text-surface-forest"
          aria-hidden="true"
        >
          {isLoadingDraft ? (
            <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" />
          ) : (
            <ClipboardList className="h-5 w-5" />
          )}
        </div>
        <h2 className="mt-3 text-balance text-base font-bold tracking-tight text-text-ink sm:text-lg">
          {isLoadingDraft
            ? "Opening your intake draft…"
            : "Your reviewed draft will appear here"}
        </h2>
        <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-text-body/80 sm:text-sm">
          Upload a document or paste a list above. The agent extracts requested
          supplies, matches them against the active catalog, and leaves every
          item editable for your review before approval.
        </p>
        <ul className="mx-auto mt-4 flex max-w-xl flex-wrap items-center justify-center gap-2 text-[11px] font-medium text-text-body/80">
          {["1 · Extract", "2 · Review & edit", "3 · Approve reference"].map(
            (step) => (
              <li
                key={step}
                className="rounded-full border border-border-subtle bg-surface-bento/60 px-2.5 py-1"
              >
                {step}
              </li>
            )
          )}
        </ul>
      </section>
    );
  }

  const sourceLabel = intakeSourceLabel(
    draft.source.type,
    draft.source.fileName
  );
  const headerTitle = draft.title || "Supply request draft";

  return (
    <section
      aria-label="Draft workspace"
      aria-busy={isLoadingDraft}
      className="overflow-hidden rounded-3xl border border-border-subtle bg-white shadow-bento"
    >
      <header className="flex flex-col gap-2 border-b border-border-subtle px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-3 sm:px-6">
        <div className="flex min-w-0 items-start gap-2.5 sm:flex-1">
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
              isReadOnly
                ? "bg-surface-forest text-brand-lime"
                : "bg-surface-forest/10 text-surface-forest"
            )}
            aria-hidden="true"
          >
            {isReadOnly ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <ClipboardList className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 break-words text-sm font-bold text-text-ink">
                {headerTitle}
              </h2>
              {draft.status === "approved" ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-surface-forest/20 bg-surface-forest/10 px-2 py-0.5 text-[10px] font-bold text-surface-forest">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Approved
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  Draft
                </span>
              )}
            </div>
            <p className="mt-0.5 break-words text-[11px] text-text-body/70">
              {sourceLabel} · {draft.school.name}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {isLoadingDraft && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-bento/70 px-2.5 py-1 text-[11px] font-semibold text-text-body">
              <Loader2
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Opening…
            </span>
          )}
          {!isReadOnly && dirty && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              <span
                className="h-1.5 w-1.5 rounded-full bg-amber-500"
                aria-hidden="true"
              />
              Unsaved changes
            </span>
          )}
          {!isReadOnly && !dirty && form && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-bento/70 px-2.5 py-1 text-[11px] font-semibold text-text-body">
              Saved
            </span>
          )}
        </div>
      </header>

      <div className={cn(isLoadingDraft && "pointer-events-none opacity-60")}>
        {isReadOnly ? (
          <div className="space-y-5 p-4 sm:p-6">
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-surface-forest/20 bg-surface-forest/[0.05] p-3.5 sm:p-4"
            >
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-forest text-brand-lime"
                aria-hidden="true"
              >
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-text-ink">
                  Approved ·{" "}
                  <span className="break-all font-mono">
                    {draft.reference || "Reference pending"}
                  </span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-text-body/80">
                  This locks a reviewed snapshot of the catalog items. It does
                  not place an order or change campus needs.
                </p>
                <p className="mt-1.5 text-[11px] text-text-body/70">
                  Approved{" "}
                  {draft.approvedByName
                    ? `by ${draft.approvedByName}`
                    : "by this bursar account"}{" "}
                  on {formatIntakeDateTime(draft.approvedAt)}
                </p>
              </div>
            </div>

            {draft.summary && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-border-subtle bg-[#FAFBFB] p-3.5">
                <Sparkles
                  className="mt-0.5 h-4 w-4 shrink-0 text-surface-forest"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-text-body/70">
                    Agent summary
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-text-body">
                    {draft.summary}
                  </p>
                </div>
              </div>
            )}

            <dl className="grid grid-cols-1 gap-3 rounded-2xl border border-border-subtle bg-white p-3.5 min-[420px]:grid-cols-2 sm:grid-cols-4 sm:p-4">
              <div className="min-w-0">
                <dt className={LABEL_CLASS}>Requested by</dt>
                <dd className="break-words text-sm font-semibold text-text-ink">
                  {draft.requestedBy || "—"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={LABEL_CLASS}>Needed by</dt>
                <dd className="text-sm font-semibold text-text-ink">
                  {draft.neededBy || "—"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={LABEL_CLASS}>Document type</dt>
                <dd className="text-sm font-semibold text-text-ink">
                  {INTAKE_DOCUMENT_TYPE_LABELS[draft.documentType] || "Document"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={LABEL_CLASS}>Reference</dt>
                <dd className="break-all text-sm font-semibold text-text-ink">
                  {draft.reference || "—"}
                </dd>
              </div>
              {draft.notes && (
                <div className="min-w-0 min-[420px]:col-span-2 sm:col-span-4">
                  <dt className={LABEL_CLASS}>Notes</dt>
                  <dd className="whitespace-pre-line break-words text-xs leading-relaxed text-text-body">
                    {draft.notes}
                  </dd>
                </div>
              )}
            </dl>

            {totals && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <StatCard label="Line items" value={String(totals.itemCount)} />
                <StatCard
                  label="Matched"
                  value={`${totals.matchedItemCount}/${totals.itemCount}`}
                  tone="good"
                />
                <StatCard
                  label="Total quantity"
                  value={String(totals.totalQuantity)}
                />
                <StatCard
                  label="Catalog estimate"
                  value={formatUsd(totals.estimatedTotal)}
                />
              </div>
            )}

            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-text-body/75">
                Approved line items
              </h3>
              <ol className="space-y-2.5">
                {draft.items.map((item, index) => (
                  <ReadOnlyItemRow key={item.id} item={item} index={index} />
                ))}
              </ol>
            </div>

            <div className="flex flex-col gap-2.5 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-relaxed text-text-body/70">
                Need to submit another request? Start a new draft from the
                intake form above.
              </p>
              <button
                type="button"
                onClick={onStartNew}
                className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-surface-forest px-4 text-xs font-bold text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime sm:w-auto"
              >
                Start new request
              </button>
            </div>
          </div>
        ) : !form ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 px-4 py-12 text-xs font-medium text-text-body/75"
          >
            <Loader2
              className="h-4 w-4 animate-spin text-surface-forest motion-reduce:animate-none"
              aria-hidden="true"
            />
            Preparing the editable draft…
          </div>
        ) : (
          <div className="space-y-5 p-4 sm:p-6">
            {draft.summary && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-surface-forest/15 bg-surface-forest/[0.04] p-3.5">
                <Sparkles
                  className="mt-0.5 h-4 w-4 shrink-0 text-surface-forest"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-text-body/70">
                    Agent summary
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-text-body">
                    {draft.summary}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="intake-draft-title" className={LABEL_CLASS}>
                  Request title
                </label>
                <input
                  id="intake-draft-title"
                  type="text"
                  value={form.title}
                  maxLength={INTAKE_MAX_TITLE_LENGTH}
                  disabled={isBusy}
                  onChange={(event) =>
                    patchForm((previous) => ({
                      ...previous,
                      title: event.target.value,
                    }))
                  }
                  placeholder="e.g. Science Wing Hydration Restock"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="intake-draft-requested-by" className={LABEL_CLASS}>
                  Requested by
                </label>
                <input
                  id="intake-draft-requested-by"
                  type="text"
                  value={form.requestedBy}
                  maxLength={100}
                  disabled={isBusy}
                  onChange={(event) =>
                    patchForm((previous) => ({
                      ...previous,
                      requestedBy: event.target.value,
                    }))
                  }
                  placeholder="Name, role, or department"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="intake-draft-needed-by" className={LABEL_CLASS}>
                  Needed by
                </label>
                <input
                  id="intake-draft-needed-by"
                  type="date"
                  value={form.neededBy}
                  disabled={isBusy}
                  onChange={(event) =>
                    patchForm((previous) => ({
                      ...previous,
                      neededBy: event.target.value,
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="intake-draft-notes" className={LABEL_CLASS}>
                  Delivery or request notes
                </label>
                <textarea
                  id="intake-draft-notes"
                  rows={2}
                  value={form.notes}
                  maxLength={INTAKE_MAX_NOTES_LENGTH}
                  disabled={isBusy}
                  onChange={(event) =>
                    patchForm((previous) => ({
                      ...previous,
                      notes: event.target.value,
                    }))
                  }
                  placeholder="Delivery instructions or context for this request."
                  className={cn(INPUT_CLASS, "resize-y")}
                />
              </div>
            </div>

            {totals && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <StatCard label="Line items" value={String(totals.itemCount)} />
                <StatCard
                  label="Matched"
                  value={`${totals.matchedItemCount}/${totals.itemCount}`}
                  tone="good"
                />
                <StatCard
                  label="Needs review"
                  value={String(totals.needsReviewCount)}
                  tone={totals.needsReviewCount > 0 ? "warn" : "good"}
                />
                <StatCard
                  label="Catalog estimate"
                  value={formatUsd(totals.estimatedTotal)}
                />
              </div>
            )}

            <div>
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-text-body/75">
                  Line items ({form.items.length})
                </h3>
                <p className="text-[11px] text-text-body/65">
                  Prices come from the active catalog when saved.
                </p>
              </div>

              <ol className="space-y-3">
                {form.items.map((item, index) => {
                  const option = item.catalogSlug
                    ? catalogBySlug.get(item.catalogSlug)
                    : undefined;
                  const unmatched = !option;
                  const needsReview = Boolean(option) && !item.matchConfirmed;
                  const quantityNumber = Number(item.quantity);
                  const validQuantity =
                    /^\d+$/.test(item.quantity.trim()) &&
                    Number.isInteger(quantityNumber) &&
                    quantityNumber >= 1 &&
                    quantityNumber <= INTAKE_MAX_QUANTITY;
                  const lineTotal =
                    option && validQuantity
                      ? option.price * quantityNumber
                      : null;

                  return (
                    <li
                      key={item.id}
                      className={cn(
                        "rounded-2xl border p-3.5 sm:p-4",
                        unmatched
                          ? "border-red-200 bg-red-50/30"
                          : needsReview
                            ? "border-amber-200 bg-amber-50/30"
                            : "border-border-subtle bg-[#FAFBFB]"
                      )}
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-forest/10 text-[11px] font-bold text-surface-forest">
                            {index + 1}
                          </span>
                          <span className="text-xs font-bold text-text-ink">
                            Line item
                          </span>
                          <MatchStatusPill
                            state={
                              unmatched
                                ? "unmatched"
                                : needsReview
                                  ? "review"
                                  : "matched"
                            }
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          disabled={isBusy || form.items.length <= 1}
                          aria-label={`Remove line item ${index + 1}`}
                          title={
                            form.items.length <= 1
                              ? "Keep at least one line item"
                              : "Remove line item"
                          }
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-body/70 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-35"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label
                            htmlFor={`intake-item-desc-${item.id}`}
                            className={LABEL_CLASS}
                          >
                            Requested item
                          </label>
                          <input
                            id={`intake-item-desc-${item.id}`}
                            type="text"
                            value={item.description}
                            maxLength={INTAKE_MAX_DESCRIPTION_LENGTH}
                            disabled={isBusy}
                            onChange={(event) =>
                              updateItem(item.id, {
                                description: event.target.value,
                              })
                            }
                            placeholder="Describe the item as written on the request"
                            className={INPUT_CLASS}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`intake-item-catalog-${item.id}`}
                            className={LABEL_CLASS}
                          >
                            Catalog match
                          </label>
                          <select
                            id={`intake-item-catalog-${item.id}`}
                            value={item.catalogSlug}
                            disabled={isBusy}
                            onChange={(event) =>
                              handleCatalogChange(item.id, event.target.value)
                            }
                            className={cn(INPUT_CLASS, "pr-8")}
                          >
                            <option value="">
                              Not matched — choose a catalog product
                            </option>
                            {catalog.map((catalogOption) => (
                              <option
                                key={catalogOption.slug}
                                value={catalogOption.slug}
                              >
                                {catalogOption.title} ·{" "}
                                {catalogOption.priceLabel}
                              </option>
                            ))}
                          </select>

                          {unmatched && (
                            <div className="mt-2 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] leading-relaxed text-red-700">
                              <AlertCircle
                                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                No active catalog product selected. Choose one
                                above before approving.
                              </span>
                            </div>
                          )}

                          {needsReview && option && (
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                              <span className="min-w-0 flex-1">
                                {item.matchReason ||
                                  "Confirm that this catalog product matches the requested item."}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleConfirmMatch(item.id)}
                                disabled={isBusy}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 transition-colors hover:border-amber-500 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-50"
                              >
                                <CheckCircle2
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Confirm match
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                          <div className="min-w-0">
                            <label
                              htmlFor={`intake-item-qty-${item.id}`}
                              className={LABEL_CLASS}
                            >
                              Quantity
                            </label>
                            <input
                              id={`intake-item-qty-${item.id}`}
                              type="number"
                              min={1}
                              max={INTAKE_MAX_QUANTITY}
                              step={1}
                              inputMode="numeric"
                              value={item.quantity}
                              disabled={isBusy}
                              onChange={(event) =>
                                updateItem(item.id, {
                                  quantity: event.target.value,
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="min-w-0">
                            <label
                              htmlFor={`intake-item-unit-${item.id}`}
                              className={LABEL_CLASS}
                            >
                              Unit
                            </label>
                            <input
                              id={`intake-item-unit-${item.id}`}
                              type="text"
                              value={item.unit}
                              maxLength={24}
                              disabled={isBusy}
                              onChange={(event) =>
                                updateItem(item.id, { unit: event.target.value })
                              }
                              placeholder="case"
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="col-span-2 min-w-0 sm:col-span-1">
                            <label
                              htmlFor={`intake-item-priority-${item.id}`}
                              className={LABEL_CLASS}
                            >
                              Priority
                            </label>
                            <select
                              id={`intake-item-priority-${item.id}`}
                              value={item.priority}
                              disabled={isBusy}
                              onChange={(event) =>
                                updateItem(item.id, {
                                  priority: event.target
                                    .value as EditableIntakeItem["priority"],
                                })
                              }
                              className={cn(INPUT_CLASS, "pr-8")}
                            >
                              {(
                                Object.keys(
                                  INTAKE_PRIORITY_LABELS
                                ) as Array<keyof typeof INTAKE_PRIORITY_LABELS>
                              ).map((priority) => (
                                <option key={priority} value={priority}>
                                  {INTAKE_PRIORITY_LABELS[priority]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`intake-item-note-${item.id}`}
                            className={LABEL_CLASS}
                          >
                            Item note{" "}
                            <span className="font-normal normal-case text-text-body/60">
                              (optional)
                            </span>
                          </label>
                          <input
                            id={`intake-item-note-${item.id}`}
                            type="text"
                            value={item.notes}
                            maxLength={INTAKE_MAX_ITEM_NOTES_LENGTH}
                            disabled={isBusy}
                            onChange={(event) =>
                              updateItem(item.id, { notes: event.target.value })
                            }
                            placeholder="e.g. Deliver to Room 204"
                            className={INPUT_CLASS}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border-subtle/80 pt-2.5 text-[11px]">
                          <span className="min-w-0 break-words text-text-body/70">
                            {option ? (
                              <>
                                <span className="inline-flex items-center gap-1 font-semibold text-text-ink">
                                  <Package
                                    className="h-3 w-3 text-surface-forest"
                                    aria-hidden="true"
                                  />
                                  {option.title}
                                </span>{" "}
                                · {option.category} · {option.priceLabel}
                                {option.packagingType === "Case" &&
                                option.quantityPerCase
                                  ? ` · ${option.quantityPerCase} per case`
                                  : ""}
                              </>
                            ) : (
                              "No catalog price until an item is matched."
                            )}
                          </span>
                          {lineTotal !== null && (
                            <span className="shrink-0 font-bold tabular-nums text-text-ink">
                              Line total {formatUsd(lineTotal)}
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <button
                type="button"
                onClick={handleAddItem}
                disabled={isBusy || form.items.length >= INTAKE_MAX_ITEMS}
                className="mt-3 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border-subtle bg-white text-xs font-semibold text-text-body transition-colors hover:border-surface-forest/40 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add line item
              </button>
            </div>

            <div className="space-y-3 border-t border-border-subtle pt-4">
              {actionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="min-w-0 flex-1 leading-relaxed">
                    {actionError}
                  </p>
                  <button
                    type="button"
                    onClick={onClearError}
                    aria-label="Dismiss error"
                    className="shrink-0 rounded-md p-0.5 text-red-500 transition-colors hover:bg-red-100 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="min-w-0 flex-1 leading-relaxed">{formError}</p>
                  <button
                    type="button"
                    onClick={() => setFormError(null)}
                    aria-label="Dismiss error"
                    className="shrink-0 rounded-md p-0.5 text-red-500 transition-colors hover:bg-red-100 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {confirmApprove ? (
                <div className="rounded-2xl border border-surface-forest/20 bg-surface-forest/[0.04] p-3.5 sm:p-4">
                  <div className="flex items-start gap-2.5">
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-forest text-brand-lime"
                      aria-hidden="true"
                    >
                      <ShieldCheck className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-text-ink">
                        Approve this request?
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-text-body/80">
                        {dirty
                          ? "Your edits will be saved first, then this draft is locked and an intake reference is generated."
                          : "This draft is locked and an intake reference is generated."}{" "}
                        It does not place an order or change campus needs.
                      </p>
                      <p className="mt-1.5 text-[11px] font-semibold text-text-ink">
                        {totals?.itemCount ?? form.items.length} line items ·{" "}
                        {formatUsd(totals?.estimatedTotal ?? 0)} catalog estimate
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      onClick={() => setConfirmApprove(false)}
                      disabled={isBusy}
                      className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-border-subtle bg-white px-4 text-xs font-semibold text-text-body transition-colors hover:border-surface-forest/30 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50 sm:w-auto"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmApproval}
                      disabled={isBusy}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-surface-forest px-4 text-xs font-bold text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-50 sm:w-auto"
                    >
                      {isApproving || isSaving ? (
                        <Loader2
                          className="h-4 w-4 animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2
                          className="h-4 w-4 text-brand-lime"
                          aria-hidden="true"
                        />
                      )}
                      {isApproving
                        ? "Approving…"
                        : isSaving
                          ? "Saving edits…"
                          : dirty
                            ? "Save & approve"
                            : "Confirm approval"}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 font-semibold",
                        dirty ? "text-amber-800" : "text-surface-forest"
                      )}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          dirty ? "bg-amber-500" : "bg-surface-forest"
                        )}
                        aria-hidden="true"
                      />
                      {dirty ? "Unsaved changes" : "All changes saved"}
                    </span>
                    {blockingCount > 0 && (
                      <span className="inline-flex items-center gap-1.5 text-amber-800">
                        <AlertCircle
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        {blockingCount === 1
                          ? "1 item must be matched or confirmed before approval."
                          : `${blockingCount} items must be matched or confirmed before approval.`}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="inline-flex items-start gap-1.5 text-[11px] leading-relaxed text-text-body/70 sm:max-w-[300px]">
                      <ShieldCheck
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surface-forest sm:mt-0"
                        aria-hidden="true"
                      />
                      Approval creates an internal intake reference only — no order
                      is placed.
                    </p>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={handleSave}
                        disabled={!dirty || isBusy}
                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle bg-white px-4 text-xs font-semibold text-text-body transition-colors hover:border-surface-forest/35 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-45 sm:w-auto"
                      >
                        {isSaving && !isApproving ? (
                          <Loader2
                            className="h-4 w-4 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                        ) : (
                          <FileText className="h-4 w-4" aria-hidden="true" />
                        )}
                        {isSaving && !isApproving ? "Saving…" : "Save draft"}
                      </button>
                      <button
                        type="button"
                        onClick={handleRequestApproval}
                        disabled={isBusy || blockingCount > 0}
                        title={
                          blockingCount > 0
                            ? "Match or confirm every line item before approving"
                            : "Review and approve this request"
                        }
                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-surface-forest px-4 text-xs font-bold text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-45 sm:w-auto"
                      >
                        <CheckCircle2
                          className="h-4 w-4 text-brand-lime"
                          aria-hidden="true"
                        />
                        Approve request
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default IntakeDraftEditor;
