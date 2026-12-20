import { Request, RequestHandler, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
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
