import { NextFunction, Request, RequestHandler, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { AI_LIMITS, AiRunMode } from "./ai.constants";
import {
  PreparedDonorRun,
  prepareDonorRun,
  streamPreparedDonorRun,
} from "./ai.agent";
import {
  getAiHealth,
  getLatestDonorConversation,
  submitRunFeedback,
} from "./ai.service";

const createRun: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  let prepared: PreparedDonorRun;
  try {
    const rawMode = req.body?.mode;
    const mode: AiRunMode =
      rawMode === "donor_impact" || rawMode === "general" || rawMode === "donor_search"
        ? rawMode
        : "donor_search";
    const conversationId =
      typeof req.body?.conversationId === "string" && req.body.conversationId.trim()
        ? req.body.conversationId.trim()
        : undefined;

    prepared = await prepareDonorRun({
      email: res.locals.email || "",
      user: res.locals.user,
      message: String(req.body?.message || "").trim(),
      mode,
      conversationId,
    });
  } catch (error) {
    return next(error);
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof (res as any).flushHeaders === "function") {
    (res as any).flushHeaders();
  }
  res.write(": connected\n\n");

  const abortController = new AbortController();
  let timedOut = false;

  const onClose = () => {
    if (!res.writableEnded) {
      abortController.abort(new Error("client_closed"));
    }
  };
  res.on("close", onClose);

  const overallTimer = setTimeout(() => {
    timedOut = true;
    abortController.abort(new Error("timeout"));
  }, AI_LIMITS.overallRunTimeoutMs);

  const heartbeat = setInterval(() => {
    if (!res.writableEnded && !res.destroyed) {
      try {
        res.write(": keep-alive\n\n");
      } catch {
        // Connection closed between checks; close handler will abort the run.
      }
    }
  }, AI_LIMITS.heartbeatMs);

  try {
    await streamPreparedDonorRun({
      res,
      prepared,
      signal: abortController.signal,
      isTimedOut: () => timedOut,
    });
  } finally {
    clearTimeout(overallTimer);
    clearInterval(heartbeat);
    res.off("close", onClose);
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
};

const getLatestConversation: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    const conversation = await getLatestDonorConversation(
      String(res.locals.user?._id || "")
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: conversation
        ? "Conversation retrieved successfully"
        : "No conversation found",
      data: conversation,
    });
  }
);

const submitFeedback: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    const feedback = await submitRunFeedback({
      userId: String(res.locals.user?._id || ""),
      userRole: String(res.locals.user?.role || ""),
      runId: String(req.body?.runId || ""),
      rating: req.body?.rating,
      comment:
        typeof req.body?.comment === "string" ? req.body.comment : undefined,
    });

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Feedback saved successfully",
      data: feedback,
    });
  }
);

const getHealth: RequestHandler = catchAsync(
  async (_req: Request, res: Response) => {
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "AI service status",
      data: getAiHealth(),
    });
  }
);

export const AiController = {
  createRun,
  getLatestConversation,
  submitFeedback,
  getHealth,
};
