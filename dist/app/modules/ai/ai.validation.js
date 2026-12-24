"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiValidation = void 0;
const zod_1 = require("zod");
const ai_admin_constants_1 = require("./ai.admin.constants");
const ai_constants_1 = require("./ai.constants");
const objectIdString = zod_1.z
    .string()
    .trim()
    .regex(/^[a-f\d]{24}$/i, "Invalid identifier");
exports.AiValidation = {
    createRunZodSchema: zod_1.z.object({
        body: zod_1.z.object({
            conversationId: objectIdString.optional(),
            mode: zod_1.z.enum(ai_constants_1.DONOR_RUN_MODES).optional(),
            message: zod_1.z
                .string()
                .trim()
                .min(1, "Message is required")
                .max(ai_constants_1.AI_LIMITS.maxMessageLength, "Message is too long"),
        }),
    }),
    adminRunZodSchema: zod_1.z.object({
        body: zod_1.z.object({
            conversationId: objectIdString.optional(),
            message: zod_1.z
                .string()
                .trim()
                .min(1, "Message is required")
                .max(ai_constants_1.AI_LIMITS.maxMessageLength, "Message is too long"),
        }),
    }),
    adminOverviewZodSchema: zod_1.z.object({
        query: zod_1.z.object({
            range: zod_1.z.enum(ai_admin_constants_1.ADMIN_OPS_RANGES).optional(),
        }),
    }),
    submitFeedbackZodSchema: zod_1.z.object({
        body: zod_1.z.object({
            runId: objectIdString,
            rating: zod_1.z.enum(["up", "down"]),
            comment: zod_1.z
                .string()
                .trim()
                .max(600, "Feedback note must be 600 characters or fewer")
                .optional(),
        }),
    }),
};
