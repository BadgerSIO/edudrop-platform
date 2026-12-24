import { z } from "zod";
import { PUBLIC_CHAT_LIMITS } from "./publicChat.constants";

const sessionIdSchema = z
  .string()
  .trim()
  .min(8, "Session identifier is too short")
  .max(64, "Session identifier is too long")
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid session identifier");

const historyMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z
    .string()
    .trim()
    .min(1, "History message cannot be empty")
    .max(
      PUBLIC_CHAT_LIMITS.maxHistoryMessageChars,
      "History message is too long"
    ),
});

const chatBodySchema = z.object({
  sessionId: sessionIdSchema,
  message: z
    .string()
    .trim()
    .min(1, "Please enter a question")
    .max(
      PUBLIC_CHAT_LIMITS.maxMessageLength,
      `Message must be ${PUBLIC_CHAT_LIMITS.maxMessageLength} characters or fewer`
    ),
  history: z
    .array(historyMessageSchema)
    .max(
      PUBLIC_CHAT_LIMITS.maxHistoryMessages,
      `History must contain at most ${PUBLIC_CHAT_LIMITS.maxHistoryMessages} messages`
    )
    .optional(),
});

const feedbackBodySchema = z.object({
  runId: z.string().trim().uuid("Invalid run identifier"),
  rating: z.enum(["up", "down"]),
});

export const PublicChatValidation = {
  chatZodSchema: z.object({
    body: chatBodySchema,
  }),
  feedbackZodSchema: z.object({
    body: feedbackBodySchema,
  }),
  adminOverviewZodSchema: z.object({
    query: z.object({
      range: z.enum(["7d", "30d", "all"]).optional(),
    }),
  }),
  toolSchemas: {
    searchProducts: z.object({
      query: z.string().trim().max(120).optional(),
      limit: z.number().int().min(1).max(8).optional(),
    }),
    searchSchools: z.object({
      query: z.string().trim().max(120).optional(),
      limit: z.number().int().min(1).max(8).optional(),
    }),
    searchUnmetNeeds: z.object({
      schoolSlug: z.string().trim().max(100).optional(),
      query: z.string().trim().max(120).optional(),
      priority: z.enum(["high", "medium", "low"]).optional(),
      limit: z.number().int().min(1).max(8).optional(),
    }),
    getSchoolDetails: z.object({
      slug: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .regex(/^[a-z0-9-]+$/i, "Invalid school slug"),
    }),
    searchKnowledge: z.object({
      query: z.string().trim().max(200).optional(),
    }),
    recommendItems: z.object({
      items: z
        .array(
          z.object({
            kind: z.enum(["product", "school", "need"]),
            slug: z.string().trim().min(1).max(120),
            productSlug: z.string().trim().max(120).optional(),
            itemTitle: z.string().trim().max(160).optional(),
            reason: z.string().trim().max(400).optional(),
          })
        )
        .min(1)
        .max(PUBLIC_CHAT_LIMITS.maxRecommendations),
    }),
  },
};
