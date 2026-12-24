import { NextFunction, Request, RequestHandler, Response } from "express";
import httpStatus from "http-status";
import ApiError from "../../../error/ApiError";
import config from "../../../config";
import { PUBLIC_CHAT_LIMITS } from "./publicChat.constants";

interface PublicChatRateBucket {
  limit: number;
  windowMs: number;
}

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 1000;
const MAX_TRACKED_KEYS = 5000;

const rateWindows = new Map<string, number[]>();
const activeRunSlots = new Map<string, { token: string; expiresAt: number }>();
let lastSweepAt = 0;

function resolveClientIp(req: Request): string {
  const forwarded = req.ip || req.socket?.remoteAddress || "unknown";
  return String(forwarded);
}

function sweepIfNeeded(now: number): void {
  if (now - lastSweepAt < SWEEP_INTERVAL_MS) return;
  lastSweepAt = now;

  for (const [key, timestamps] of rateWindows) {
    const fresh = timestamps.filter((timestamp) => now - timestamp < DAY_MS);
    if (fresh.length === 0) rateWindows.delete(key);
    else rateWindows.set(key, fresh);
  }
  for (const [key, entry] of activeRunSlots) {
    if (entry.expiresAt <= now) activeRunSlots.delete(key);
  }
  if (rateWindows.size > MAX_TRACKED_KEYS) {
    const excess = rateWindows.size - MAX_TRACKED_KEYS;
    let removed = 0;
    for (const key of rateWindows.keys()) {
      rateWindows.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

/**
 * Counts one request against both a per-minute and a UTC-day window for the
 * client IP. Returns remaining counts and retry metadata when limited.
 */
export function consumePublicChatRateLimit(
  req: Request,
  bucket: string,
  perMinute: number,
  perDay: number
): { allowed: true } | { allowed: false; retryAfterSeconds: number; reason: "minute" | "day" } {
  const now = Date.now();
  sweepIfNeeded(now);
  const key = `${bucket}:${resolveClientIp(req)}`;
  const existing = rateWindows.get(key) || [];
  const fresh = existing.filter((timestamp) => now - timestamp < DAY_MS);
  const minuteWindow = fresh.filter((timestamp) => now - timestamp < MINUTE_MS);
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const todayCount = fresh.filter(
    (timestamp) => timestamp >= dayStart.getTime()
  ).length;

  if (minuteWindow.length >= perMinute) {
    const oldest = minuteWindow[0] ?? now;
    return {
      allowed: false,
      reason: "minute",
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((MINUTE_MS - (now - oldest)) / 1000)
      ),
    };
  }
  if (todayCount >= perDay) {
    const tomorrow = dayStart.getTime() + DAY_MS;
    return {
      allowed: false,
      reason: "day",
      retryAfterSeconds: Math.max(1, Math.ceil((tomorrow - now) / 1000)),
    };
  }

  fresh.push(now);
  rateWindows.set(key, fresh);
  return { allowed: true };
}

export function acquirePublicChatRunSlot(
  req: Request
): { acquired: true; token: string } | { acquired: false; retryAfterSeconds: number } {
  const now = Date.now();
  sweepIfNeeded(now);
  const key = resolveClientIp(req);
  const existing = activeRunSlots.get(key);
  if (existing && existing.expiresAt > now) {
    return {
      acquired: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
    };
  }
  const token = `${now}-${Math.random().toString(36).slice(2)}`;
  activeRunSlots.set(key, {
    token,
    expiresAt: now + PUBLIC_CHAT_LIMITS.overallRunTimeoutMs + 5000,
  });
  return { acquired: true, token };
}

export function releasePublicChatRunSlot(req: Request, token: string): void {
  const key = resolveClientIp(req);
  const existing = activeRunSlots.get(key);
  if (existing?.token === token) activeRunSlots.delete(key);
}

export function isPublicChatProviderReady(): boolean {
  const { enabled, provider, anthropicApiKey, claudeModel } = config.publicChat;
  if (!enabled) return false;
  if (config.env === "production" && provider === "mock" && !config.publicChat.allowMockInProduction) {
    return false;
  }
  if (provider === "claude") {
    return Boolean(anthropicApiKey && claudeModel);
  }
  return true;
}

export function isPublicChatAvailable(): boolean {
  return isPublicChatProviderReady();
}

export function assertPublicChatReady(): void {
  const { enabled, provider } = config.publicChat;
  if (!enabled) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      "The EduDrop Assistant is currently unavailable."
    );
  }
  if (
    config.env === "production" &&
    provider === "mock" &&
    !config.publicChat.allowMockInProduction
  ) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      "The EduDrop Assistant is currently unavailable."
    );
  }
  if (provider === "claude" && (!config.publicChat.anthropicApiKey || !config.publicChat.claudeModel)) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      "The EduDrop Assistant is currently unavailable."
    );
  }
}

export function publicChatRateLimit(
  bucket: string,
  perMinute: number,
  perDay: number
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = consumePublicChatRateLimit(req, bucket, perMinute, perDay);
    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      return next(
        new ApiError(
          httpStatus.TOO_MANY_REQUESTS,
          result.reason === "minute"
            ? "You're asking a lot of questions right now. Please wait a moment and try again."
            : "You've reached today's question limit. Please try again tomorrow."
        )
      );
    }
    return next();
  };
}

export function resetPublicChatGuardForTests(): void {
  rateWindows.clear();
  activeRunSlots.clear();
  lastSweepAt = 0;
}
