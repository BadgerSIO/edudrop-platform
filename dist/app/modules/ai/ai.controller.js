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
exports.AiController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const ai_constants_1 = require("./ai.constants");
const ai_agent_1 = require("./ai.agent");
const ai_guard_1 = require("./ai.guard");
const ai_service_1 = require("./ai.service");
const createRun = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    const actorId = String(((_a = res.locals.user) === null || _a === void 0 ? void 0 : _a._id) || "");
    const slot = (0, ai_guard_1.acquireAiRunSlot)("donor", actorId);
    if (!slot.acquired) {
        res.setHeader("Retry-After", String(slot.retryAfterSeconds));
        return next(new ApiError_1.default(http_status_1.default.TOO_MANY_REQUESTS, "A Copilot response is already in progress for your account. Please wait for it to finish or stop it, then try again."));
    }
    let prepared;
    try {
        const rawMode = (_b = req.body) === null || _b === void 0 ? void 0 : _b.mode;
        const mode = rawMode === "donor_impact" || rawMode === "general" || rawMode === "donor_search"
            ? rawMode
            : "donor_search";
        const conversationId = typeof ((_c = req.body) === null || _c === void 0 ? void 0 : _c.conversationId) === "string" && req.body.conversationId.trim()
            ? req.body.conversationId.trim()
            : undefined;
        prepared = yield (0, ai_agent_1.prepareDonorRun)({
            email: res.locals.email || "",
            user: res.locals.user,
            message: String(((_d = req.body) === null || _d === void 0 ? void 0 : _d.message) || "").trim(),
            mode,
            conversationId,
        });
    }
    catch (error) {
        (0, ai_guard_1.releaseAiRunSlot)("donor", actorId, slot.token);
        return next(error);
    }
    const abortController = new AbortController();
    let timedOut = false;
    let overallTimer = null;
    let heartbeat = null;
    const onClose = () => {
        if (!res.writableEnded) {
            abortController.abort(new Error("client_closed"));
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
        }, ai_constants_1.AI_LIMITS.overallRunTimeoutMs);
        heartbeat = setInterval(() => {
            if (!res.writableEnded && !res.destroyed) {
                try {
                    res.write(": keep-alive\n\n");
                }
                catch (_a) {
                    // Connection closed between checks; close handler will abort the run.
                }
            }
        }, ai_constants_1.AI_LIMITS.heartbeatMs);
        yield (0, ai_agent_1.streamPreparedDonorRun)({
            res,
            prepared,
            signal: abortController.signal,
            isTimedOut: () => timedOut,
        });
    }
    finally {
        if (overallTimer)
            clearTimeout(overallTimer);
        if (heartbeat)
            clearInterval(heartbeat);
        res.off("close", onClose);
        (0, ai_guard_1.releaseAiRunSlot)("donor", actorId, slot.token);
        if (!res.writableEnded && !res.destroyed) {
            res.end();
        }
    }
});
const getLatestConversation = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _e;
    const conversation = yield (0, ai_service_1.getLatestDonorConversation)(String(((_e = res.locals.user) === null || _e === void 0 ? void 0 : _e._id) || ""));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: conversation
            ? "Conversation retrieved successfully"
            : "No conversation found",
        data: conversation,
    });
}));
const submitFeedback = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _f, _g, _h, _j, _k;
    const feedback = yield (0, ai_service_1.submitRunFeedback)({
        userId: String(((_f = res.locals.user) === null || _f === void 0 ? void 0 : _f._id) || ""),
        userRole: String(((_g = res.locals.user) === null || _g === void 0 ? void 0 : _g.role) || ""),
        runId: String(((_h = req.body) === null || _h === void 0 ? void 0 : _h.runId) || ""),
        rating: (_j = req.body) === null || _j === void 0 ? void 0 : _j.rating,
        comment: typeof ((_k = req.body) === null || _k === void 0 ? void 0 : _k.comment) === "string" ? req.body.comment : undefined,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Feedback saved successfully",
        data: feedback,
    });
}));
const getHealth = (0, catchAsync_1.default)((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "AI service status",
        data: (0, ai_service_1.getAiHealth)(),
    });
}));
exports.AiController = {
    createRun,
    getLatestConversation,
    submitFeedback,
    getHealth,
};
