"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadIntakeDocument = exports.matchesIntakeFileSignature = exports.normalizeIntakeMime = void 0;
const path_1 = __importDefault(require("path"));
const multer_1 = __importDefault(require("multer"));
const http_status_1 = __importDefault(require("http-status"));
const ApiError_1 = __importDefault(require("../../../error/ApiError"));
const ai_intake_constants_1 = require("./ai.intake.constants");
const MIME_ALIASES = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
};
const ALLOWED_EXTENSIONS = {
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"],
    "image/webp": [".webp"],
    "application/pdf": [".pdf"],
};
function normalizeIntakeMime(mimeType) {
    const normalized = String(mimeType || "")
        .trim()
        .toLowerCase();
    return MIME_ALIASES[normalized] || normalized;
}
exports.normalizeIntakeMime = normalizeIntakeMime;
function matchesIntakeFileSignature(buffer, mimeType) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0)
        return false;
    const normalizedMime = normalizeIntakeMime(mimeType);
    if (normalizedMime === "image/jpeg") {
        return (buffer.length >= 3 &&
            buffer[0] === 0xff &&
            buffer[1] === 0xd8 &&
            buffer[2] === 0xff);
    }
    if (normalizedMime === "image/png") {
        const pngSignature = Buffer.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        ]);
        return (buffer.length >= pngSignature.length &&
            buffer.subarray(0, pngSignature.length).equals(pngSignature));
    }
    if (normalizedMime === "image/webp") {
        return (buffer.length >= 12 &&
            buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
            buffer.subarray(8, 12).toString("ascii") === "WEBP");
    }
    if (normalizedMime === "application/pdf") {
        const headerWindow = buffer.subarray(0, Math.min(buffer.length, 1024));
        return headerWindow.indexOf(Buffer.from("%PDF-", "ascii")) >= 0;
    }
    return false;
}
exports.matchesIntakeFileSignature = matchesIntakeFileSignature;
const fileFilter = (_req, file, cb) => {
    const normalizedMime = normalizeIntakeMime(file.mimetype);
    if (!ai_intake_constants_1.AI_INTAKE_ALLOWED_MIME_TYPES.includes(normalizedMime)) {
        return cb(new ApiError_1.default(http_status_1.default.BAD_REQUEST, "Unsupported file type. Upload a JPG, PNG, or WebP image, or a PDF."));
    }
    const extension = path_1.default.extname(file.originalname || "").toLowerCase();
    const allowedExtensions = ALLOWED_EXTENSIONS[normalizedMime] || [];
    if (extension && !allowedExtensions.includes(extension)) {
        return cb(new ApiError_1.default(http_status_1.default.BAD_REQUEST, `The file extension (${extension}) does not match the uploaded file type.`));
    }
    file.mimetype = normalizedMime;
    return cb(null, true);
};
const uploader = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: {
        fileSize: ai_intake_constants_1.AI_INTAKE_LIMITS.maxFileBytes,
        files: 1,
        fields: 4,
        fieldSize: 16 * 1024,
    },
    fileFilter,
}).single("document");
const uploadIntakeDocument = (req, res, next) => {
    uploader(req, res, (error) => {
        if (!error) {
            if (req.file) {
                if (!matchesIntakeFileSignature(req.file.buffer, req.file.mimetype)) {
                    return next(new ApiError_1.default(http_status_1.default.BAD_REQUEST, "The uploaded file content does not match its type. Upload a real JPG, PNG, WebP image, or PDF."));
                }
            }
            return next();
        }
        if (error instanceof multer_1.default.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return next(new ApiError_1.default(http_status_1.default.REQUEST_ENTITY_TOO_LARGE, "Document is too large. Upload an image or PDF up to 8 MB."));
            }
            if (error.code === "LIMIT_UNEXPECTED_FILE" ||
                error.code === "LIMIT_FILE_COUNT") {
                return next(new ApiError_1.default(http_status_1.default.BAD_REQUEST, 'Upload a single document using the "document" field.'));
            }
            if (error.code === "LIMIT_FIELD_VALUE") {
                return next(new ApiError_1.default(http_status_1.default.BAD_REQUEST, "The pasted text or notes are too long."));
            }
            return next(new ApiError_1.default(http_status_1.default.BAD_REQUEST, error.message || "Could not read the uploaded document."));
        }
        return next(error);
    });
};
exports.uploadIntakeDocument = uploadIntakeDocument;
