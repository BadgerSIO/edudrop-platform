import { z } from "zod";
import { ADMIN_OPS_RANGES } from "./ai.admin.constants";
import { AI_LIMITS, DONOR_RUN_MODES } from "./ai.constants";

const objectIdString = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, "Invalid identifier");

export const AiValidation = {
  createRunZodSchema: z.object({
    body: z.object({
      conversationId: objectIdString.optional(),
      mode: z.enum(DONOR_RUN_MODES).optional(),
      message: z
        .string()
        .trim()
        .min(1, "Message is required")
        .max(AI_LIMITS.maxMessageLength, "Message is too long"),
    }),
  }),
  adminRunZodSchema: z.object({
    body: z.object({
      conversationId: objectIdString.optional(),
      message: z
        .string()
        .trim()
        .min(1, "Message is required")
        .max(AI_LIMITS.maxMessageLength, "Message is too long"),
    }),
  }),
  adminOverviewZodSchema: z.object({
    query: z.object({
      range: z.enum(ADMIN_OPS_RANGES).optional(),
    }),
  }),
  submitFeedbackZodSchema: z.object({
    body: z.object({
      runId: objectIdString,
      rating: z.enum(["up", "down"]),
      comment: z
        .string()
        .trim()
        .max(600, "Feedback note must be 600 characters or fewer")
        .optional(),
    }),
  }),
};
