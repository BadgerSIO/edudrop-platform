import path from "path";
import multer from "multer";
import { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import ApiError from "../../../error/ApiError";
import {
  AI_INTAKE_ALLOWED_MIME_TYPES,
  AI_INTAKE_LIMITS,
} from "./ai.intake.constants";

const MIME_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
};

const ALLOWED_EXTENSIONS: Record<string, string[]> = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "application/pdf": [".pdf"],
};

export function normalizeIntakeMime(mimeType?: string | null): string {
  const normalized = String(mimeType || "")
    .trim()
    .toLowerCase();
  return MIME_ALIASES[normalized] || normalized;
}

const fileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  const normalizedMime = normalizeIntakeMime(file.mimetype);
  if (
    !(AI_INTAKE_ALLOWED_MIME_TYPES as readonly string[]).includes(normalizedMime)
  ) {
    return cb(
      new ApiError(
        httpStatus.BAD_REQUEST,
        "Unsupported file type. Upload a JPG, PNG, or WebP image, or a PDF."
      )
    );
  }

  const extension = path.extname(file.originalname || "").toLowerCase();
  const allowedExtensions = ALLOWED_EXTENSIONS[normalizedMime] || [];
  if (extension && !allowedExtensions.includes(extension)) {
    return cb(
      new ApiError(
        httpStatus.BAD_REQUEST,
        `The file extension (${extension}) does not match the uploaded file type.`
      )
    );
  }

  file.mimetype = normalizedMime;
  return cb(null, true);
};

const uploader = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: AI_INTAKE_LIMITS.maxFileBytes,
    files: 1,
    fields: 4,
    fieldSize: 16 * 1024,
  },
  fileFilter,
}).single("document");

export const uploadIntakeDocument = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  uploader(req, res, (error: unknown) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(
          new ApiError(
            httpStatus.REQUEST_ENTITY_TOO_LARGE,
            "Document is too large. Upload an image or PDF up to 8 MB."
          )
        );
      }
      if (
        error.code === "LIMIT_UNEXPECTED_FILE" ||
        error.code === "LIMIT_FILE_COUNT"
      ) {
        return next(
          new ApiError(
            httpStatus.BAD_REQUEST,
            'Upload a single document using the "document" field.'
          )
        );
      }
      if (error.code === "LIMIT_FIELD_VALUE") {
        return next(
          new ApiError(
            httpStatus.BAD_REQUEST,
            "The pasted text or notes are too long."
          )
        );
      }
      return next(
        new ApiError(
          httpStatus.BAD_REQUEST,
          error.message || "Could not read the uploaded document."
        )
      );
    }

    return next(error);
  });
};
