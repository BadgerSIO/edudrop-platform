import express from "express";
import verifyJWT from "../../middleware/verifyJWT";
import requireRole from "../../middleware/requireRole";
import validateRequest from "../../middleware/validateRequest";
import { AiAdminController } from "./ai.admin.controller";
import { AiValidation } from "./ai.validation";

const router = express.Router();

router.use(verifyJWT, requireRole("admin"));

router.get(
  "/ops",
  validateRequest(AiValidation.adminOverviewZodSchema),
  AiAdminController.getOverview
);

router.get("/conversations/latest", AiAdminController.getLatestConversation);

router.post(
  "/runs",
  validateRequest(AiValidation.adminRunZodSchema),
  AiAdminController.createRun
);

export const AiAdminRoutes = router;
