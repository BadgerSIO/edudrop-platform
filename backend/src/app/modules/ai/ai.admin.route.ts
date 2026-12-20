import express from "express";
import verifyJWT from "../../middleware/verifyJWT";
import requireRole from "../../middleware/requireRole";
import validateRequest from "../../middleware/validateRequest";
import { AiAdminController } from "./ai.admin.controller";
import { AI_HARDENING } from "./ai.constants";
import { aiRateLimit } from "./ai.guard";
import { AiValidation } from "./ai.validation";

const router = express.Router();

router.use(verifyJWT, requireRole("admin"));

router.get(
  "/ops",
  aiRateLimit({
    bucket: "admin-read",
    ...AI_HARDENING.rateLimits.adminRead,
  }),
  validateRequest(AiValidation.adminOverviewZodSchema),
  AiAdminController.getOverview
);

router.get(
  "/conversations/latest",
  aiRateLimit({
    bucket: "admin-read",
    ...AI_HARDENING.rateLimits.adminRead,
  }),
  AiAdminController.getLatestConversation
);

router.post(
  "/runs",
  aiRateLimit({
    bucket: "admin-run",
    ...AI_HARDENING.rateLimits.adminRun,
  }),
  validateRequest(AiValidation.adminRunZodSchema),
  AiAdminController.createRun
);

export const AiAdminRoutes = router;
