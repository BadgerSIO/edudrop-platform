import express from "express";
import verifyJWT from "../../middleware/verifyJWT";
import requireRole from "../../middleware/requireRole";
import validateRequest from "../../middleware/validateRequest";
import { AiIntakeController } from "./ai.intake.controller";
import { uploadIntakeDocument } from "./ai.intake.upload";
import { AiIntakeValidation } from "./ai.intake.validation";

const router = express.Router();

router.use(verifyJWT, requireRole("bursar"));

router.get("/", AiIntakeController.listDrafts);

router.post(
  "/extract",
  uploadIntakeDocument,
  validateRequest(AiIntakeValidation.extractZodSchema),
  AiIntakeController.extract
);

router.get(
  "/:id",
  validateRequest(AiIntakeValidation.idZodSchema),
  AiIntakeController.getOne
);

router.patch(
  "/:id",
  validateRequest(AiIntakeValidation.updateZodSchema),
  AiIntakeController.update
);

router.post(
  "/:id/approve",
  validateRequest(AiIntakeValidation.idZodSchema),
  AiIntakeController.approve
);

export const AiIntakeRoutes = router;
