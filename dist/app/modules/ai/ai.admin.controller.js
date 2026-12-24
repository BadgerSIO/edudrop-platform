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
exports.AiAdminController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const ai_admin_agent_1 = require("./ai.admin.agent");
const ai_admin_service_1 = require("./ai.admin.service");
const ai_constants_1 = require("./ai.constants");
const ai_guard_1 = require("./ai.guard");
const createRun = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c;
    const actorId = String(((_a = res.locals.user) === null || _a === void 0 ? void 0 : _a._id) || "");
    const slot = (0, ai_guard_1.acquireAiRunSlot)("admin", actorId);
    if (!slot.acquired) {
        res.setHeader("Retry-After", String(slot.retryAfterSeconds));
        return next(new ApiError_1.default(http_status_1.default.TOO_MANY_REQUESTS, "An Admin Copilot response is already in progress for your account. Please wait for it to finish or stop it, then try again."));
    }
    let prepared;
    try {
        const conversationId = typeof ((_b = req.body) === null || _b === void 0 ? void 0 : _b.conversationId) === "string" &&
            req.body.conversationId.trim()
            ? req.body.conversationId.trim()
            : undefined;
        prepared = yield (0, ai_admin_agent_1.prepareAdminRun)({
            user: res.locals.user,
            message: String(((_c = req.body) === null || _c === void 0 ? void 0 : _c.message) || "").trim(),
            conversationId,
        });
    }
    catch (error) {
        (0, ai_guard_1.releaseAiRunSlot)("admin", actorId, slot.token);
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
        yield (0, ai_admin_agent_1.streamPreparedAdminRun)({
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
        (0, ai_guard_1.releaseAiRunSlot)("admin", actorId, slot.token);
        if (!res.writableEnded && !res.destroyed) {
            res.end();
        }
    }
});
const getLatestConversation = (0, catchAsync_1.default)((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _d;
    const conversation = yield (0, ai_admin_service_1.getLatestAdminConversation)(String(((_d = res.locals.user) === null || _d === void 0 ? void 0 : _d._id) || ""));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: conversation
            ? "Conversation retrieved successfully"
            : "No conversation found",
        data: conversation,
    });
}));
const getOverview = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _e;
    const rawRange = typeof ((_e = req.query) === null || _e === void 0 ? void 0 : _e.range) === "string" ? req.query.range.trim() : "";
    const range = rawRange === "7d" || rawRange === "all" ? rawRange : "30d";
    const overview = yield (0, ai_admin_service_1.getAdminAiOpsOverview)(range);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "AI operations overview retrieved successfully",
        data: overview,
    });
}));
exports.AiAdminController = {
    createRun,
    getLatestConversation,
    getOverview,
};
