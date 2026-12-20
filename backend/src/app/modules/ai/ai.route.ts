import express from "express";
import verifyJWT from "../../middleware/verifyJWT";
import requireRole from "../../middleware/requireRole";
import validateRequest from "../../middleware/validateRequest";
import { AiController } from "./ai.controller";
import { AiValidation } from "./ai.validation";

const router = express.Router();

router.get("/health", AiController.getHealth);

router.post(
  "/runs",
  verifyJWT,
  requireRole("donar"),
  validateRequest(AiValidation.createRunZodSchema),
  AiController.createRun
);

router.get(
  "/conversations/latest",
  verifyJWT,
  requireRole("donar"),
  AiController.getLatestConversation
);

router.post(
  "/feedback",
  verifyJWT,
  requireRole("donar", "bursar", "admin"),
  validateRequest(AiValidation.submitFeedbackZodSchema),
  AiController.submitFeedback
);

export const AiRoutes = router;
