import type {
  AiIntakeCatalogOption,
  AiIntakeDocumentType,
  AiIntakeDraft,
  AiIntakeDraftItem,
  AiIntakeMatchConfidence,
  AiIntakeMatchSource,
  AiIntakePriority,
  AiIntakeSourceType,
  AiIntakeTotals,
  AiIntakeUpdatePayload,
} from "@/app/types/ai";

export const INTAKE_MAX_FILE_BYTES = 8 * 1024 * 1024;
export const INTAKE_MAX_TEXT_LENGTH = 8000;
export const INTAKE_MAX_NOTES_LENGTH = 1000;
export const INTAKE_MAX_TITLE_LENGTH = 120;
export const INTAKE_MAX_DESCRIPTION_LENGTH = 300;
export const INTAKE_MAX_ITEM_NOTES_LENGTH = 300;
export const INTAKE_MAX_ITEMS = 40;
export const INTAKE_MAX_QUANTITY = 9999;

export const INTAKE_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const INTAKE_ALLOWED_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".pdf",
] as const;

export const INTAKE_SAMPLE_TEXT = `Science wing restock request — please order the following:
- 2 cases 500 mL spring water
- 1 case paper towels
- 3 cases 15 liter spring water (urgent for lab)
- 4 boxes of blue pens
Requested by: Dr. Alvarez, Science Dept.
Needed by: 2027-01-15
Deliver to the main office and keep cases intact.`;

export const INTAKE_EXTRACTION_STAGES = [
  "Reading the request",
  "Matching active catalog products",
  "Preparing your editable draft",
] as const;

export const INTAKE_DOCUMENT_TYPE_LABELS: Record<AiIntakeDocumentType, string> = {
  supply_request: "Supply request",
  purchase_order: "Purchase order",
  wishlist: "Wishlist",
  invoice: "Invoice",
  other: "Document",
};

export const INTAKE_PRIORITY_LABELS: Record<AiIntakePriority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

export interface EditableIntakeItem {
  id: string;
  description: string;
  quantity: string;
  unit: string;
  priority: AiIntakePriority;
  notes: string;
  catalogSlug: string;
  matchConfirmed: boolean;
  matchConfidence: AiIntakeMatchConfidence;
  matchSource: AiIntakeMatchSource;
  matchReason: string | null;
}

export interface EditableIntakeForm {
  title: string;
  requestedBy: string;
  neededBy: string;
  notes: string;
  items: EditableIntakeItem[];
}

export function createLocalItemId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeMime(mimeType?: string | null): string {
  const value = String(mimeType || "")
    .trim()
    .toLowerCase();
  if (value === "image/jpg" || value === "image/pjpeg") return "image/jpeg";
  return value;
}

export function validateIntakeFile(file: File): string | null {
  const mime = normalizeMime(file.type);
  const lowerName = file.name.toLowerCase();
  const hasAllowedExtension = INTAKE_ALLOWED_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );
  if (
    !(INTAKE_ALLOWED_MIME_TYPES as readonly string[]).includes(mime) &&
    !hasAllowedExtension
  ) {
    return "Unsupported file type. Upload a JPG, PNG, or WebP image, or a PDF.";
  }
  if (file.size <= 0) {
    return "That file is empty. Choose another document.";
  }
  if (file.size > INTAKE_MAX_FILE_BYTES) {
    return "File is too large. Upload a document up to 8 MB.";
  }
  return null;
}

export function formatFileSize(bytes?: number | null): string {
  const value = Number(bytes || 0);
  if (!Number.isFinite(value) || value <= 0) return "";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatIntakeDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function intakeSourceLabel(
  type: AiIntakeSourceType,
  fileName?: string | null
): string {
  if (type === "text") return "Pasted list";
  if (type === "pdf") return fileName ? `PDF · ${fileName}` : "PDF document";
  return fileName ? `Image · ${fileName}` : "Image document";
}

function toEditableItem(item: AiIntakeDraftItem): EditableIntakeItem {
  return {
    id: item.id,
    description: item.description || "",
    quantity: String(item.quantity || 1),
    unit: item.unit || "units",
    priority: item.priority || "medium",
    notes: item.notes || "",
    catalogSlug: item.catalogSlug || "",
    matchConfirmed: Boolean(item.catalogSlug) && !item.needsReview,
    matchConfidence: item.matchConfidence || "none",
    matchSource: item.matchSource || "unmatched",
    matchReason: item.matchReason || null,
  };
}

export function intakeDraftToForm(draft: AiIntakeDraft): EditableIntakeForm {
  return {
    title: draft.title || "",
    requestedBy: draft.requestedBy || "",
    neededBy: draft.neededBy || "",
    notes: draft.notes || "",
    items: (draft.items || []).map(toEditableItem),
  };
}

export function makeEmptyEditableItem(): EditableIntakeItem {
  return {
    id: createLocalItemId(),
    description: "",
    quantity: "1",
    unit: "case",
    priority: "medium",
    notes: "",
    catalogSlug: "",
    matchConfirmed: false,
    matchConfidence: "none",
    matchSource: "unmatched",
    matchReason: null,
  };
}

export function validateIntakeForm(form: EditableIntakeForm): string | null {
  const title = form.title.trim();
  if (!title) return "Add a short title for this request.";
  if (title.length > INTAKE_MAX_TITLE_LENGTH) {
    return `Title must be ${INTAKE_MAX_TITLE_LENGTH} characters or fewer.`;
  }
  if (form.requestedBy.trim().length > 100) {
    return "Requested by must be 100 characters or fewer.";
  }
  if (form.neededBy.trim()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.neededBy.trim())) {
      return "Needed by must be a valid date or left blank.";
    }
    const parsed = new Date(`${form.neededBy.trim()}T00:00:00.000Z`);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== form.neededBy.trim()
    ) {
      return "Needed by must be a valid date or left blank.";
    }
  }
  if (form.notes.trim().length > 1200) {
    return "Notes must be 1200 characters or fewer.";
  }
  if (form.items.length === 0) return "Add at least one line item.";
  if (form.items.length > INTAKE_MAX_ITEMS) {
    return `A request can contain up to ${INTAKE_MAX_ITEMS} line items.`;
  }

  for (let index = 0; index < form.items.length; index += 1) {
    const item = form.items[index];
    const label = `Item ${index + 1}`;
    const description = item.description.trim();
    if (!description) return `${label} needs a description.`;
    if (description.length > INTAKE_MAX_DESCRIPTION_LENGTH) {
      return `${label} description must be ${INTAKE_MAX_DESCRIPTION_LENGTH} characters or fewer.`;
    }
    const quantity = Number(item.quantity);
    if (
      !/^\d+$/.test(item.quantity.trim()) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > INTAKE_MAX_QUANTITY
    ) {
      return `${label} quantity must be a whole number between 1 and ${INTAKE_MAX_QUANTITY}.`;
    }
    if (item.unit.trim().length > 24) {
      return `${label} unit must be 24 characters or fewer.`;
    }
    if (item.notes.trim().length > INTAKE_MAX_ITEM_NOTES_LENGTH) {
      return `${label} note must be ${INTAKE_MAX_ITEM_NOTES_LENGTH} characters or fewer.`;
    }
  }

  return null;
}

export function buildIntakeUpdatePayload(
  form: EditableIntakeForm
): AiIntakeUpdatePayload {
  return {
    title: form.title.trim(),
    requestedBy: form.requestedBy.trim(),
    neededBy: form.neededBy.trim(),
    notes: form.notes.trim(),
    items: form.items.map((item) => ({
      id: item.id,
      description: item.description.trim(),
      quantity: Number(item.quantity),
      unit: item.unit.trim() || "units",
      priority: item.priority,
      notes: item.notes.trim(),
      catalogSlug: item.catalogSlug || null,
      matchConfirmed: item.matchConfirmed,
    })),
  };
}

export function computeEditableIntakeTotals(
  items: EditableIntakeItem[],
  catalog: AiIntakeCatalogOption[]
): AiIntakeTotals {
  const bySlug = new Map(catalog.map((option) => [option.slug, option]));
  let matchedItemCount = 0;
  let needsReviewCount = 0;
  let unmatchedItemCount = 0;
  let totalQuantity = 0;
  let estimatedTotal = 0;

  for (const item of items) {
    const quantity = Number(item.quantity);
    if (Number.isInteger(quantity) && quantity > 0) {
      totalQuantity += quantity;
    }
    const option = item.catalogSlug
      ? bySlug.get(item.catalogSlug)
      : undefined;
    if (!option) {
      unmatchedItemCount += 1;
      needsReviewCount += 1;
      continue;
    }
    matchedItemCount += 1;
    if (!item.matchConfirmed) needsReviewCount += 1;
    if (Number.isInteger(quantity) && quantity > 0) {
      estimatedTotal += option.price * quantity;
    }
  }

  return {
    itemCount: items.length,
    matchedItemCount,
    needsReviewCount,
    unmatchedItemCount,
    totalQuantity,
    estimatedTotal:
      Math.round((Number.isFinite(estimatedTotal) ? estimatedTotal : 0) * 100) /
      100,
  };
}

export function countBlockingIntakeItems(
  items: EditableIntakeItem[],
  catalog: AiIntakeCatalogOption[]
): number {
  const bySlug = new Map(catalog.map((option) => [option.slug, option]));
  return items.filter((item) => {
    const option = item.catalogSlug ? bySlug.get(item.catalogSlug) : undefined;
    return !option || !item.matchConfirmed;
  }).length;
}
