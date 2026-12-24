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
exports.AiIntakeController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const ai_guard_1 = require("./ai.guard");
const ai_intake_service_1 = require("./ai.intake.service");
const listDrafts = (0, catchAsync_1.default)((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const data = yield (0, ai_intake_service_1.listBursarIntakeDrafts)(res.locals.user);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Intake drafts retrieved successfully",
        data,
    });
}));
const extract = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c;
    const actorId = String(((_a = res.locals.user) === null || _a === void 0 ? void 0 : _a._id) || "");
    const slot = (0, ai_guard_1.acquireAiRunSlot)("bursar-intake", actorId);
    if (!slot.acquired) {
        res.setHeader("Retry-After", String(slot.retryAfterSeconds));
        throw new ApiError_1.default(http_status_1.default.TOO_MANY_REQUESTS, "An intake extraction is already in progress for your account. Please wait for it to finish and try again.");
    }
    try {
        const data = yield (0, ai_intake_service_1.extractBursarIntakeDraft)({
            user: res.locals.user,
            file: req.file,
            text: (_b = req.body) === null || _b === void 0 ? void 0 : _b.text,
            notes: (_c = req.body) === null || _c === void 0 ? void 0 : _c.notes,
        });
        (0, sendResponse_1.default)(res, {
            statusCode: http_status_1.default.CREATED,
            success: true,
            message: "Catalog draft prepared successfully",
            data,
        });
    }
    finally {
        (0, ai_guard_1.releaseAiRunSlot)("bursar-intake", actorId, slot.token);
    }
}));
const getOne = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const draft = yield (0, ai_intake_service_1.getBursarIntakeDraft)({
        user: res.locals.user,
        draftId: String(req.params.id || ""),
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Intake draft retrieved successfully",
        data: draft,
    });
}));
const update = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const draft = yield (0, ai_intake_service_1.updateBursarIntakeDraft)({
        user: res.locals.user,
        draftId: String(req.params.id || ""),
        payload: req.body,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Intake draft saved successfully",
        data: draft,
    });
}));
const approve = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const draft = yield (0, ai_intake_service_1.approveBursarIntakeDraft)({
        user: res.locals.user,
        draftId: String(req.params.id || ""),
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Intake request approved successfully",
        data: draft,
    });
}));
exports.AiIntakeController = {
    listDrafts,
    extract,
    getOne,
    update,
    approve,
};
