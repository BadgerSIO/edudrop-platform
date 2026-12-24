"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PublicChatValidation = void 0;
const zod_1 = require("zod");
const publicChat_constants_1 = require("./publicChat.constants");
const sessionIdSchema = zod_1.z
    .string()
    .trim()
    .min(8, "Session identifier is too short")
    .max(64, "Session identifier is too long")
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid session identifier");
const historyMessageSchema = zod_1.z.object({
    role: zod_1.z.enum(["user", "assistant"]),
    content: zod_1.z
        .string()
        .trim()
        .min(1, "History message cannot be empty")
        .max(publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessageChars, "History message is too long"),
});
const chatBodySchema = zod_1.z.object({
    sessionId: sessionIdSchema,
    message: zod_1.z
        .string()
        .trim()
        .min(1, "Please enter a question")
        .max(publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxMessageLength, `Message must be ${publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxMessageLength} characters or fewer`),
    history: zod_1.z
        .array(historyMessageSchema)
        .max(publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessages, `History must contain at most ${publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessages} messages`)
        .optional(),
});
const feedbackBodySchema = zod_1.z.object({
    runId: zod_1.z.string().trim().uuid("Invalid run identifier"),
    rating: zod_1.z.enum(["up", "down"]),
});
exports.PublicChatValidation = {
    chatZodSchema: zod_1.z.object({
        body: chatBodySchema,
    }),
    feedbackZodSchema: zod_1.z.object({
        body: feedbackBodySchema,
    }),
    adminOverviewZodSchema: zod_1.z.object({
        query: zod_1.z.object({
            range: zod_1.z.enum(["7d", "30d", "all"]).optional(),
        }),
    }),
    toolSchemas: {
        searchProducts: zod_1.z.object({
            query: zod_1.z.string().trim().max(120).optional(),
            limit: zod_1.z.number().int().min(1).max(8).optional(),
        }),
        searchSchools: zod_1.z.object({
            query: zod_1.z.string().trim().max(120).optional(),
            limit: zod_1.z.number().int().min(1).max(8).optional(),
        }),
        searchUnmetNeeds: zod_1.z.object({
            schoolSlug: zod_1.z.string().trim().max(100).optional(),
            query: zod_1.z.string().trim().max(120).optional(),
            priority: zod_1.z.enum(["high", "medium", "low"]).optional(),
            limit: zod_1.z.number().int().min(1).max(8).optional(),
        }),
        getSchoolDetails: zod_1.z.object({
            slug: zod_1.z
                .string()
                .trim()
                .min(1)
                .max(100)
                .regex(/^[a-z0-9-]+$/i, "Invalid school slug"),
        }),
        searchKnowledge: zod_1.z.object({
            query: zod_1.z.string().trim().max(200).optional(),
        }),
        recommendItems: zod_1.z.object({
            items: zod_1.z
                .array(zod_1.z.object({
                kind: zod_1.z.enum(["product", "school", "need"]),
                slug: zod_1.z.string().trim().min(1).max(120),
                productSlug: zod_1.z.string().trim().max(120).optional(),
                itemTitle: zod_1.z.string().trim().max(160).optional(),
                reason: zod_1.z.string().trim().max(400).optional(),
            }))
                .min(1)
                .max(publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxRecommendations),
        }),
    },
};
