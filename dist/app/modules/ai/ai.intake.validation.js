"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiIntakeValidation = void 0;
const zod_1 = require("zod");
const ai_intake_constants_1 = require("./ai.intake.constants");
const objectIdString = zod_1.z
    .string()
    .trim()
    .regex(/^[a-f\d]{24}$/i, "Invalid identifier");
const neededBySchema = zod_1.z
    .string()
    .trim()
    .max(10, "Date must use YYYY-MM-DD")
    .refine((value) => {
    if (value === "")
        return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return (!Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value);
}, "Use a valid date in YYYY-MM-DD format or leave it blank")
    .transform((value) => (value === "" ? "" : value));
const catalogSlugSchema = zod_1.z
    .union([
    zod_1.z.string().trim().max(120, "Catalog product reference is too long"),
    zod_1.z.null(),
])
    .optional()
    .transform((value) => value && value.trim() ? value.trim().toLowerCase() : null);
const intakeItemSchema = zod_1.z.object({
    id: zod_1.z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{8,64}$/, "Line item id must be 8-64 letters, numbers, underscores, or hyphens")
        .optional(),
    description: zod_1.z
        .string()
        .trim()
        .min(1, "Describe each line item")
        .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxDescriptionLength, `Line item descriptions must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxDescriptionLength} characters or fewer`),
    quantity: zod_1.z
        .number({
        invalid_type_error: "Quantity must be a number",
        required_error: "Quantity is required",
    })
        .int("Quantity must be a whole number")
        .min(1, "Quantity must be at least 1")
        .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxQuantity, `Quantity must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxQuantity} or fewer`),
    unit: zod_1.z
        .string()
        .trim()
        .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxUnitLength, `Unit must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxUnitLength} characters or fewer`)
        .optional()
        .default("units"),
    priority: zod_1.z.enum(ai_intake_constants_1.AI_INTAKE_PRIORITIES),
    notes: zod_1.z
        .string()
        .trim()
        .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxItemNotesLength, `Item note must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxItemNotesLength} characters or fewer`)
        .optional()
        .default(""),
    catalogSlug: catalogSlugSchema,
    matchConfirmed: zod_1.z.boolean().optional().default(false),
});
const itemsSchema = zod_1.z
    .array(intakeItemSchema)
    .min(1, "Add at least one line item")
    .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxItems, `A request can contain up to ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxItems} line items`)
    .superRefine((items, ctx) => {
    const seen = new Set();
    items.forEach((item, index) => {
        if (!item.id)
            return;
        if (seen.has(item.id)) {
            ctx.addIssue({
                code: zod_1.z.ZodIssueCode.custom,
                path: [index, "id"],
                message: "Line item ids must be unique",
            });
        }
        seen.add(item.id);
    });
});
const idParamsSchema = zod_1.z.object({
    params: zod_1.z.object({
        id: objectIdString,
    }),
});
exports.AiIntakeValidation = {
    extractZodSchema: zod_1.z.object({
        body: zod_1.z.object({
            text: zod_1.z
                .string()
                .trim()
                .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxTextLength, `Pasted supply lists must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxTextLength} characters or fewer`)
                .optional()
                .default(""),
            notes: zod_1.z
                .string()
                .trim()
                .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxBursarNotesLength, `Agent notes must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxBursarNotesLength} characters or fewer`)
                .optional()
                .default(""),
        }),
    }),
    listZodSchema: zod_1.z.object({}),
    idZodSchema: idParamsSchema,
    updateZodSchema: zod_1.z.object({
        params: zod_1.z.object({
            id: objectIdString,
        }),
        body: zod_1.z.object({
            title: zod_1.z
                .string()
                .trim()
                .min(1, "Add a draft title")
                .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxTitleLength, `Title must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxTitleLength} characters or fewer`),
            requestedBy: zod_1.z
                .string()
                .trim()
                .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxRequestedByLength, `Requested by must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxRequestedByLength} characters or fewer`)
                .optional()
                .default(""),
            neededBy: neededBySchema.optional().default(""),
            notes: zod_1.z
                .string()
                .trim()
                .max(ai_intake_constants_1.AI_INTAKE_LIMITS.maxDraftNotesLength, `Notes must be ${ai_intake_constants_1.AI_INTAKE_LIMITS.maxDraftNotesLength} characters or fewer`)
                .optional()
                .default(""),
            items: itemsSchema,
        }),
    }),
};
