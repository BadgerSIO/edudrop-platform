import express from "express";
import verifyJWT from "../../middleware/verifyJWT";
import requireRole from "../../middleware/requireRole";
import validateRequest from "../../middleware/validateRequest";
import { AiIntakeController } from "./ai.intake.controller";
import { AI_HARDENING } from "./ai.constants";
import { aiRateLimit } from "./ai.guard";
import { uploadIntakeDocument } from "./ai.intake.upload";
import { AiIntakeValidation } from "./ai.intake.validation";

const router = express.Router();

router.use(verifyJWT, requireRole("bursar"));

const intakeReadLimit = aiRateLimit({
  bucket: "intake-read",
  ...AI_HARDENING.rateLimits.intakeRead,
});
const intakeExtractLimit = aiRateLimit({
  bucket: "intake-extract",
  ...AI_HARDENING.rateLimits.intakeExtract,
});
const intakeWriteLimit = aiRateLimit({
  bucket: "intake-write",
  ...AI_HARDENING.rateLimits.intakeWrite,
});

router.get("/", intakeReadLimit, AiIntakeController.listDrafts);

router.post(
  "/extract",
  intakeExtractLimit,
  uploadIntakeDocument,
  validateRequest(AiIntakeValidation.extractZodSchema),
  AiIntakeController.extract
);

router.get(
  "/:id",
  intakeReadLimit,
  validateRequest(AiIntakeValidation.idZodSchema),
  AiIntakeController.getOne
);

router.patch(
  "/:id",
  intakeWriteLimit,
  validateRequest(AiIntakeValidation.updateZodSchema),
  AiIntakeController.update
);

router.post(
  "/:id/approve",
  intakeWriteLimit,
  validateRequest(AiIntakeValidation.idZodSchema),
  AiIntakeController.approve
);

export const AiIntakeRoutes = router;
