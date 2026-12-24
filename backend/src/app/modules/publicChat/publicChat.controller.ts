import { NextFunction, Request, RequestHandler, Response } from "express";
import httpStatus from "http-status";
import ApiError from "../../../error/ApiError";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { PUBLIC_CHAT_LIMITS } from "./publicChat.constants";
import { PublicChatError } from "./publicChat.errors";
import {
  acquirePublicChatRunSlot,
  assertPublicChatReady,
  isPublicChatAvailable,
  releasePublicChatRunSlot,
} from "./publicChat.guard";
import { reservePublicChatBudget, settlePublicChatBudget } from "./publicChat.budget";
import { streamPublicChatRun } from "./publicChat.orchestrator";
import {
  getPublicChatAdminOverview,
  savePublicChatFeedback,
} from "./publicChat.service";
import { PublicChatAdminRange, PublicChatHistoryMessage } from "./publicChat.types";

const getStatus: RequestHandler = (_req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Public assistant status",
    data: { enabled: isPublicChatAvailable() },
  });
};

const parseHistory = (raw: unknown): PublicChatHistoryMessage[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-PUBLIC_CHAT_LIMITS.maxHistoryMessages)
    .map((item: any) => ({
      role: item?.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(item?.content || ""),
    }))
    .filter((item) => item.content.trim().length > 0);
};

const createChatRun: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    assertPublicChatReady();
  } catch (error) {
    return next(error);
  }

  const sessionId = String(req.body?.sessionId || "").trim();
  const message = String(req.body?.message || "").trim();
  const history = parseHistory(req.body?.history);

  if (!sessionId || !message) {
    return next(
      new ApiError(httpStatus.BAD_REQUEST, "Message is required")
    );
  }

  let slot = acquirePublicChatRunSlot(req);
  if (!slot.acquired) {
    // A visitor who stopped and retried immediately can arrive before the
    // aborted request's close event frees the slot. Wait briefly for it.
    const deadline = Date.now() + 750;
    while (!slot.acquired && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      slot = acquirePublicChatRunSlot(req);
    }
  }
  if (!slot.acquired) {
    res.setHeader("Retry-After", String(slot.retryAfterSeconds));
    return next(
      new ApiError(
        httpStatus.TOO_MANY_REQUESTS,
        "A response is already in progress. Please wait for it to finish or stop it, then try again."
      )
    );
  }

  let reservation;
  try {
    reservation = await reservePublicChatBudget();
  } catch (error) {
    releasePublicChatRunSlot(req, slot.token);
    if (error instanceof PublicChatError) {
      if (error.httpStatus === 429) {
        const secondsUntilTomorrow = Math.max(
          1,
          Math.ceil(
            (new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`).getTime() +
              24 * 60 * 60 * 1000 -
              Date.now()) /
              1000
          )
        );
        res.setHeader("Retry-After", String(secondsUntilTomorrow));
      }
      return next(new ApiError(error.httpStatus, error.message));
    }
    return next(error);
  }

  const abortController = new AbortController();
  let timedOut = false;
  let clientClosed = false;
  let overallTimer: NodeJS.Timeout | null = null;
  let heartbeat: NodeJS.Timeout | null = null;
  let result: Awaited<ReturnType<typeof streamPublicChatRun>> | null = null;

  const onClose = () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort(new Error("client_closed"));
      // Free the per-client run slot immediately so a visitor who stopped and
      // retried right away is not blocked while the aborted run settles.
      releasePublicChatRunSlot(req, slot.token);
    }
  };

  try {
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof (res as any).flushHeaders === "function") {
      (res as any).flushHeaders();
    }
    res.write(": connected\n\n");
    res.on("close", onClose);

    overallTimer = setTimeout(() => {
      timedOut = true;
      abortController.abort(new Error("timeout"));
    }, PUBLIC_CHAT_LIMITS.overallRunTimeoutMs);

    heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        try {
          res.write(": keep-alive\n\n");
        } catch {
          // Socket closed between checks; close handler aborts the run.
        }
      }
    }, PUBLIC_CHAT_LIMITS.heartbeatMs);

    result = await streamPublicChatRun({
      res,
      sessionId,
      message,
      history,
      signal: abortController.signal,
      isTimedOut: () => timedOut,
      isClientClosed: () => clientClosed,
    });
  } catch (error) {
    if (!res.writableEnded && !res.destroyed) {
      try {
        res.write(
          `event: error\ndata: ${JSON.stringify({
            code: "UNEXPECTED",
            message: "The assistant could not complete the request. Please try again.",
            retryable: true,
          })}\n\n`
        );
      } catch {
        // Ignore socket errors while reporting.
      }
    }
  } finally {
    if (overallTimer) clearTimeout(overallTimer);
    if (heartbeat) clearInterval(heartbeat);
    res.off("close", onClose);
    if (reservation) {
      await settlePublicChatBudget(reservation, {
        actualCostUsd: result?.costUsd ?? 0,
        completed: result?.status === "completed",
        reachedProvider: true,
      });
    }
    releasePublicChatRunSlot(req, slot.token);
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
};

const submitFeedback: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    try {
      const feedback = await savePublicChatFeedback({
        runId: String(req.body?.runId || "").trim(),
        rating: req.body?.rating === "down" ? "down" : "up",
      });
      sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: feedback.recorded
          ? "Feedback recorded successfully"
          : "Feedback already recorded for this response",
        data: feedback,
      });
    } catch (error: any) {
      if (error?.statusCode === httpStatus.NOT_FOUND) {
        throw new ApiError(httpStatus.NOT_FOUND, "Run not found");
      }
      throw error;
    }
  }
);

const getAdminOverview: RequestHandler = catchAsync(
  async (req: Request, res: Response) => {
    const rawRange =
      typeof req.query?.range === "string" ? req.query.range.trim() : "";
    const range: PublicChatAdminRange =
      rawRange === "7d" || rawRange === "all" ? rawRange : "30d";
    const overview = await getPublicChatAdminOverview(range);
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Public assistant operations overview retrieved successfully",
      data: overview,
    });
  }
);

export const PublicChatController = {
  getStatus,
  createChatRun,
  submitFeedback,
  getAdminOverview,
};
