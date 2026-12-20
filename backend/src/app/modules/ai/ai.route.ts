import express from "express";
import verifyJWT from "../../middleware/verifyJWT";
import requireRole from "../../middleware/requireRole";
import validateRequest from "../../middleware/validateRequest";
import { AiController } from "./ai.controller";
import { AiAdminRoutes } from "./ai.admin.route";
import { AI_HARDENING } from "./ai.constants";
import { aiRateLimit } from "./ai.guard";
import { AiIntakeRoutes } from "./ai.intake.route";
import { AiValidation } from "./ai.validation";

const router = express.Router();

router.get("/health", AiController.getHealth);

router.use("/admin", AiAdminRoutes);

router.use("/bursar/intake", AiIntakeRoutes);

router.post(
  "/runs",
  verifyJWT,
  requireRole("donar"),
  aiRateLimit({
    bucket: "donor-run",
    ...AI_HARDENING.rateLimits.donorRun,
  }),
  validateRequest(AiValidation.createRunZodSchema),
  AiController.createRun
);

router.get(
  "/conversations/latest",
  verifyJWT,
  requireRole("donar"),
  aiRateLimit({
    bucket: "donor-read",
    ...AI_HARDENING.rateLimits.donorRead,
  }),
  AiController.getLatestConversation
);

router.post(
  "/feedback",
  verifyJWT,
  requireRole("donar", "bursar", "admin"),
  aiRateLimit({
    bucket: "feedback",
    ...AI_HARDENING.rateLimits.feedback,
  }),
  validateRequest(AiValidation.submitFeedbackZodSchema),
  AiController.submitFeedback
);

export const AiRoutes = router;
