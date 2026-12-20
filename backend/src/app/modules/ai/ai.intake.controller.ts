import { Request, RequestHandler, Response } from "express";
import httpStatus from "http-status";
import ApiError from "../../../error/ApiError";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { acquireAiRunSlot, releaseAiRunSlot } from "./ai.guard";
import {
  approveBursarIntakeDraft,
  extractBursarIntakeDraft,
  getBursarIntakeDraft,
  listBursarIntakeDrafts,
  updateBursarIntakeDraft,
} from "./ai.intake.service";

const listDrafts: RequestHandler = catchAsync(
  async (_req: Request, res: Response) => {
    const data = await listBursarIntakeDrafts(res.locals.user);
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Intake drafts retrieved successfully",
      data,
    });
  }
);

const extract: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    const actorId = String(res.locals.user?._id || "");
    const slot = acquireAiRunSlot("bursar-intake", actorId);
    if (!slot.acquired) {
      res.setHeader("Retry-After", String(slot.retryAfterSeconds));
      throw new ApiError(
        httpStatus.TOO_MANY_REQUESTS,
        "An intake extraction is already in progress for your account. Please wait for it to finish and try again."
      );
    }

    try {
      const data = await extractBursarIntakeDraft({
        user: res.locals.user,
        file: req.file,
        text: req.body?.text,
        notes: req.body?.notes,
      });
      sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Catalog draft prepared successfully",
        data,
      });
    } finally {
      releaseAiRunSlot("bursar-intake", actorId, slot.token);
    }
  }
);

const getOne: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    const draft = await getBursarIntakeDraft({
      user: res.locals.user,
      draftId: String(req.params.id || ""),
    });
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Intake draft retrieved successfully",
      data: draft,
    });
  }
);

const update: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    const draft = await updateBursarIntakeDraft({
      user: res.locals.user,
      draftId: String(req.params.id || ""),
      payload: req.body,
    });
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Intake draft saved successfully",
      data: draft,
    });
  }
);

const approve: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    const draft = await approveBursarIntakeDraft({
      user: res.locals.user,
      draftId: String(req.params.id || ""),
    });
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Intake request approved successfully",
      data: draft,
    });
  }
);

export const AiIntakeController = {
  listDrafts,
  extract,
  getOne,
  update,
  approve,
};
