import express from "express";
import verifyJWT from "../../middleware/verifyJWT";
import requireRole from "../../middleware/requireRole";
import validateRequest from "../../middleware/validateRequest";
import { PUBLIC_CHAT_LIMITS } from "./publicChat.constants";
import { PublicChatController } from "./publicChat.controller";
import { publicChatRateLimit } from "./publicChat.guard";
import { PublicChatValidation } from "./publicChat.validation";

const router = express.Router();

router.get("/status", PublicChatController.getStatus);

router.post(
  "/chat",
  publicChatRateLimit(
    "chat",
    PUBLIC_CHAT_LIMITS.rateLimits.chatPerMinute,
    PUBLIC_CHAT_LIMITS.rateLimits.chatPerDay
  ),
  validateRequest(PublicChatValidation.chatZodSchema),
  PublicChatController.createChatRun
);

router.post(
  "/feedback",
  publicChatRateLimit(
    "feedback",
    PUBLIC_CHAT_LIMITS.rateLimits.feedbackPerMinute,
    PUBLIC_CHAT_LIMITS.rateLimits.feedbackPerDay
  ),
  validateRequest(PublicChatValidation.feedbackZodSchema),
  PublicChatController.submitFeedback
);

router.get(
  "/admin/overview",
  verifyJWT,
  requireRole("admin"),
  publicChatRateLimit("admin-read", 60, 1000),
  validateRequest(PublicChatValidation.adminOverviewZodSchema),
  PublicChatController.getAdminOverview
);

export const PublicChatRoutes = router;
