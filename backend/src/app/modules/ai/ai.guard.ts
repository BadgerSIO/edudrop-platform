import { randomUUID } from "crypto";
import { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import ApiError from "../../../error/ApiError";
import { AI_HARDENING } from "./ai.constants";

interface AiRateLimitOptions {
  bucket: string;
  limit: number;
  windowMs: number;
  message?: string;
}

interface RunSlotEntry {
  token: string;
  expiresAt: number;
}

const rateWindows = new Map<string, number[]>();
const activeRunSlots = new Map<string, RunSlotEntry>();
let lastSweepAt = 0;

function resolveActorKey(req: Request, res: Response): string {
  const userId = res.locals.user?._id;
  if (userId) return `user:${String(userId)}`;
  const forwarded = req.ip || req.socket?.remoteAddress || "unknown";
  return `ip:${String(forwarded)}`;
}

function sweepIfNeeded(now: number): void {
  if (now - lastSweepAt < AI_HARDENING.rateLimitSweepIntervalMs) return;
  lastSweepAt = now;

  for (const [key, timestamps] of rateWindows) {
    const fresh = timestamps.filter(
      (timestamp) => now - timestamp < AI_HARDENING.maxRateLimitWindowMs
    );
    if (fresh.length === 0) rateWindows.delete(key);
    else rateWindows.set(key, fresh);
  }

  for (const [key, entry] of activeRunSlots) {
    if (entry.expiresAt <= now) activeRunSlots.delete(key);
  }

  if (rateWindows.size > AI_HARDENING.maxTrackedKeys) {
    const excess = rateWindows.size - AI_HARDENING.maxTrackedKeys;
    let removed = 0;
    for (const key of rateWindows.keys()) {
      rateWindows.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function aiRateLimit(options: AiRateLimitOptions) {
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    sweepIfNeeded(now);

    const key = `${options.bucket}:${resolveActorKey(req, res)}`;
    const existing = rateWindows.get(key) || [];
    const recent = existing.filter(
      (timestamp) => now - timestamp < options.windowMs
    );

    if (recent.length >= options.limit) {
      const oldest = recent[0] ?? now;
      const retryAfterMs = Math.max(
        1000,
        options.windowMs - (now - oldest)
      );
      const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.setHeader("X-RateLimit-Limit", String(options.limit));
      res.setHeader("X-RateLimit-Remaining", "0");
      res.setHeader(
        "X-RateLimit-Reset",
        String(Math.ceil((oldest + options.windowMs) / 1000))
      );
      const message =
        options.message ||
        `Too many AI requests. Please wait ${retryAfterSeconds} second${
          retryAfterSeconds === 1 ? "" : "s"
        } and try again.`;
      return next(
        new ApiError(httpStatus.TOO_MANY_REQUESTS, message)
      );
    }

    recent.push(now);
    rateWindows.set(key, recent);
    res.setHeader("X-RateLimit-Limit", String(options.limit));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(0, options.limit - recent.length))
    );
    return next();
  };
}

export function acquireAiRunSlot(
  scope: "donor" | "admin" | "bursar-intake",
  userId: string
): { acquired: true; token: string } | { acquired: false; retryAfterSeconds: number } {
  const now = Date.now();
  sweepIfNeeded(now);
  const key = `${scope}:${userId || "unknown"}`;
  const existing = activeRunSlots.get(key);
  if (existing && existing.expiresAt > now) {
    return {
      acquired: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((existing.expiresAt - now) / 1000)
      ),
    };
  }

  const token = randomUUID();
  activeRunSlots.set(key, {
    token,
    expiresAt: now + AI_HARDENING.runSlotTtlMs,
  });
  return { acquired: true, token };
}

export function releaseAiRunSlot(
  scope: "donor" | "admin" | "bursar-intake",
  userId: string,
  token: string
): void {
  const key = `${scope}:${userId || "unknown"}`;
  const existing = activeRunSlots.get(key);
  if (existing?.token === token) {
    activeRunSlots.delete(key);
  }
}

export function resetAiGuardStateForTests(): void {
  rateWindows.clear();
  activeRunSlots.clear();
  lastSweepAt = 0;
}
