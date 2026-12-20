import { NextFunction, Request, RequestHandler, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import {
  PreparedAdminRun,
  prepareAdminRun,
  streamPreparedAdminRun,
} from "./ai.admin.agent";
import { AdminOpsRange } from "./ai.admin.constants";
import {
  getAdminAiOpsOverview,
  getLatestAdminConversation,
} from "./ai.admin.service";
import { AI_LIMITS } from "./ai.constants";

const createRun: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  let prepared: PreparedAdminRun;
  try {
    const conversationId =
      typeof req.body?.conversationId === "string" &&
      req.body.conversationId.trim()
        ? req.body.conversationId.trim()
        : undefined;
    prepared = await prepareAdminRun({
      user: res.locals.user,
      message: String(req.body?.message || "").trim(),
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
    await streamPreparedAdminRun({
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
  async (_req: Request, res: Response) => {
    const conversation = await getLatestAdminConversation(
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

const getOverview: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    const rawRange =
      typeof req.query?.range === "string" ? req.query.range.trim() : "";
    const range: AdminOpsRange =
      rawRange === "7d" || rawRange === "all" ? rawRange : "30d";
    const overview = await getAdminAiOpsOverview(range);
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "AI operations overview retrieved successfully",
      data: overview,
    });
  }
);

export const AiAdminController = {
  createRun,
  getLatestConversation,
  getOverview,
};
