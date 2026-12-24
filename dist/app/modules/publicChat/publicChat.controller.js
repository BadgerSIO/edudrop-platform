"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PublicChatController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const publicChat_constants_1 = require("./publicChat.constants");
const publicChat_errors_1 = require("./publicChat.errors");
const publicChat_guard_1 = require("./publicChat.guard");
const publicChat_budget_1 = require("./publicChat.budget");
const publicChat_orchestrator_1 = require("./publicChat.orchestrator");
const publicChat_service_1 = require("./publicChat.service");
const getStatus = (_req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Public assistant status",
        data: { enabled: (0, publicChat_guard_1.isPublicChatAvailable)() },
    });
};
const parseHistory = (raw) => {
    if (!Array.isArray(raw))
        return [];
    return raw
        .slice(-publicChat_constants_1.PUBLIC_CHAT_LIMITS.maxHistoryMessages)
        .map((item) => ({
        role: (item === null || item === void 0 ? void 0 : item.role) === "assistant" ? "assistant" : "user",
        content: String((item === null || item === void 0 ? void 0 : item.content) || ""),
    }))
        .filter((item) => item.content.trim().length > 0);
};
const createChatRun = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    try {
        (0, publicChat_guard_1.assertPublicChatReady)();
    }
    catch (error) {
        return next(error);
    }
    const sessionId = String(((_a = req.body) === null || _a === void 0 ? void 0 : _a.sessionId) || "").trim();
    const message = String(((_b = req.body) === null || _b === void 0 ? void 0 : _b.message) || "").trim();
    const history = parseHistory((_c = req.body) === null || _c === void 0 ? void 0 : _c.history);
    if (!sessionId || !message) {
        return next(new ApiError_1.default(http_status_1.default.BAD_REQUEST, "Message is required"));
    }
    let slot = (0, publicChat_guard_1.acquirePublicChatRunSlot)(req);
    if (!slot.acquired) {
        // A visitor who stopped and retried immediately can arrive before the
        // aborted request's close event frees the slot. Wait briefly for it.
        const deadline = Date.now() + 750;
        while (!slot.acquired && Date.now() < deadline) {
            yield new Promise((resolve) => setTimeout(resolve, 25));
            slot = (0, publicChat_guard_1.acquirePublicChatRunSlot)(req);
        }
    }
    if (!slot.acquired) {
        res.setHeader("Retry-After", String(slot.retryAfterSeconds));
        return next(new ApiError_1.default(http_status_1.default.TOO_MANY_REQUESTS, "A response is already in progress. Please wait for it to finish or stop it, then try again."));
    }
    let reservation;
    try {
        reservation = yield (0, publicChat_budget_1.reservePublicChatBudget)();
    }
    catch (error) {
        (0, publicChat_guard_1.releasePublicChatRunSlot)(req, slot.token);
        if (error instanceof publicChat_errors_1.PublicChatError) {
            if (error.httpStatus === 429) {
                const secondsUntilTomorrow = Math.max(1, Math.ceil((new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`).getTime() +
                    24 * 60 * 60 * 1000 -
                    Date.now()) /
                    1000));
                res.setHeader("Retry-After", String(secondsUntilTomorrow));
            }
            return next(new ApiError_1.default(error.httpStatus, error.message));
        }
        return next(error);
    }
    const abortController = new AbortController();
    let timedOut = false;
    let clientClosed = false;
    let overallTimer = null;
    let heartbeat = null;
    let result = null;
    const onClose = () => {
        if (!res.writableEnded) {
            clientClosed = true;
            abortController.abort(new Error("client_closed"));
            // Free the per-client run slot immediately so a visitor who stopped and
            // retried right away is not blocked while the aborted run settles.
            (0, publicChat_guard_1.releasePublicChatRunSlot)(req, slot.token);
        }
    };
    try {
        res.status(200);
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        if (typeof res.flushHeaders === "function") {
            res.flushHeaders();
        }
        res.write(": connected\n\n");
        res.on("close", onClose);
        overallTimer = setTimeout(() => {
            timedOut = true;
            abortController.abort(new Error("timeout"));
        }, publicChat_constants_1.PUBLIC_CHAT_LIMITS.overallRunTimeoutMs);
        heartbeat = setInterval(() => {
            if (!res.writableEnded && !res.destroyed) {
                try {
                    res.write(": keep-alive\n\n");
                }
                catch (_a) {
                    // Socket closed between checks; close handler aborts the run.
                }
            }
        }, publicChat_constants_1.PUBLIC_CHAT_LIMITS.heartbeatMs);
        result = yield (0, publicChat_orchestrator_1.streamPublicChatRun)({
            res,
            sessionId,
            message,
            history,
            signal: abortController.signal,
            isTimedOut: () => timedOut,
            isClientClosed: () => clientClosed,
        });
    }
    catch (error) {
        if (!res.writableEnded && !res.destroyed) {
            try {
                res.write(`event: error\ndata: ${JSON.stringify({
                    code: "UNEXPECTED",
                    message: "The assistant could not complete the request. Please try again.",
                    retryable: true,
                })}\n\n`);
            }
            catch (_e) {
                // Ignore socket errors while reporting.
            }
        }
    }
    finally {
        if (overallTimer)
            clearTimeout(overallTimer);
        if (heartbeat)
            clearInterval(heartbeat);
        res.off("close", onClose);
        if (reservation) {
            yield (0, publicChat_budget_1.settlePublicChatBudget)(reservation, {
                actualCostUsd: (_d = result === null || result === void 0 ? void 0 : result.costUsd) !== null && _d !== void 0 ? _d : 0,
                completed: (result === null || result === void 0 ? void 0 : result.status) === "completed",
                reachedProvider: true,
            });
        }
        (0, publicChat_guard_1.releasePublicChatRunSlot)(req, slot.token);
        if (!res.writableEnded && !res.destroyed) {
            res.end();
        }
    }
});
const submitFeedback = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _f, _g;
    try {
        const feedback = yield (0, publicChat_service_1.savePublicChatFeedback)({
            runId: String(((_f = req.body) === null || _f === void 0 ? void 0 : _f.runId) || "").trim(),
            rating: ((_g = req.body) === null || _g === void 0 ? void 0 : _g.rating) === "down" ? "down" : "up",
        });
        (0, sendResponse_1.default)(res, {
            statusCode: http_status_1.default.OK,
            success: true,
            message: feedback.recorded
                ? "Feedback recorded successfully"
                : "Feedback already recorded for this response",
            data: feedback,
        });
    }
    catch (error) {
        if ((error === null || error === void 0 ? void 0 : error.statusCode) === http_status_1.default.NOT_FOUND) {
            throw new ApiError_1.default(http_status_1.default.NOT_FOUND, "Run not found");
        }
        throw error;
    }
}));
const getAdminOverview = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _h;
    const rawRange = typeof ((_h = req.query) === null || _h === void 0 ? void 0 : _h.range) === "string" ? req.query.range.trim() : "";
    const range = rawRange === "7d" || rawRange === "all" ? rawRange : "30d";
    const overview = yield (0, publicChat_service_1.getPublicChatAdminOverview)(range);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Public assistant operations overview retrieved successfully",
        data: overview,
    });
}));
exports.PublicChatController = {
    getStatus,
    createChatRun,
    submitFeedback,
    getAdminOverview,
};
