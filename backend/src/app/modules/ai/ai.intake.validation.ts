import { z } from "zod";
import {
  AI_INTAKE_LIMITS,
  AI_INTAKE_PRIORITIES,
} from "./ai.intake.constants";

const objectIdString = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, "Invalid identifier");

const neededBySchema = z
  .string()
  .trim()
  .max(10, "Date must use YYYY-MM-DD")
  .refine((value) => {
    if (value === "") return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Use a valid date in YYYY-MM-DD format or leave it blank")
  .transform((value) => (value === "" ? "" : value));

const catalogSlugSchema = z
  .union([
    z.string().trim().max(120, "Catalog product reference is too long"),
    z.null(),
  ])
  .optional()
  .transform((value) =>
    value && value.trim() ? value.trim().toLowerCase() : null
  );

const intakeItemSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z0-9_-]{8,64}$/,
      "Line item id must be 8-64 letters, numbers, underscores, or hyphens"
    )
    .optional(),
  description: z
    .string()
    .trim()
    .min(1, "Describe each line item")
    .max(
      AI_INTAKE_LIMITS.maxDescriptionLength,
      `Line item descriptions must be ${AI_INTAKE_LIMITS.maxDescriptionLength} characters or fewer`
    ),
  quantity: z
    .number({
      invalid_type_error: "Quantity must be a number",
      required_error: "Quantity is required",
    })
    .int("Quantity must be a whole number")
    .min(1, "Quantity must be at least 1")
    .max(
      AI_INTAKE_LIMITS.maxQuantity,
      `Quantity must be ${AI_INTAKE_LIMITS.maxQuantity} or fewer`
    ),
  unit: z
    .string()
    .trim()
    .max(
      AI_INTAKE_LIMITS.maxUnitLength,
      `Unit must be ${AI_INTAKE_LIMITS.maxUnitLength} characters or fewer`
    )
    .optional()
    .default("units"),
  priority: z.enum(AI_INTAKE_PRIORITIES),
  notes: z
    .string()
    .trim()
    .max(
      AI_INTAKE_LIMITS.maxItemNotesLength,
      `Item note must be ${AI_INTAKE_LIMITS.maxItemNotesLength} characters or fewer`
    )
    .optional()
    .default(""),
  catalogSlug: catalogSlugSchema,
  matchConfirmed: z.boolean().optional().default(false),
});

const itemsSchema = z
  .array(intakeItemSchema)
  .min(1, "Add at least one line item")
  .max(
    AI_INTAKE_LIMITS.maxItems,
    `A request can contain up to ${AI_INTAKE_LIMITS.maxItems} line items`
  )
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (!item.id) return;
      if (seen.has(item.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, "id"],
          message: "Line item ids must be unique",
        });
      }
      seen.add(item.id);
    });
  });

const idParamsSchema = z.object({
  params: z.object({
    id: objectIdString,
  }),
});

export const AiIntakeValidation = {
  extractZodSchema: z.object({
    body: z.object({
      text: z
        .string()
        .trim()
        .max(
          AI_INTAKE_LIMITS.maxTextLength,
          `Pasted supply lists must be ${AI_INTAKE_LIMITS.maxTextLength} characters or fewer`
        )
        .optional()
        .default(""),
      notes: z
        .string()
        .trim()
        .max(
          AI_INTAKE_LIMITS.maxBursarNotesLength,
          `Agent notes must be ${AI_INTAKE_LIMITS.maxBursarNotesLength} characters or fewer`
        )
        .optional()
        .default(""),
    }),
  }),
  listZodSchema: z.object({}),
  idZodSchema: idParamsSchema,
  updateZodSchema: z.object({
    params: z.object({
      id: objectIdString,
    }),
    body: z.object({
      title: z
        .string()
        .trim()
        .min(1, "Add a draft title")
        .max(
          AI_INTAKE_LIMITS.maxTitleLength,
          `Title must be ${AI_INTAKE_LIMITS.maxTitleLength} characters or fewer`
        ),
      requestedBy: z
        .string()
        .trim()
        .max(
          AI_INTAKE_LIMITS.maxRequestedByLength,
          `Requested by must be ${AI_INTAKE_LIMITS.maxRequestedByLength} characters or fewer`
        )
        .optional()
        .default(""),
      neededBy: neededBySchema.optional().default(""),
      notes: z
        .string()
        .trim()
        .max(
          AI_INTAKE_LIMITS.maxDraftNotesLength,
          `Notes must be ${AI_INTAKE_LIMITS.maxDraftNotesLength} characters or fewer`
        )
        .optional()
        .default(""),
      items: itemsSchema,
    }),
  }),
};
