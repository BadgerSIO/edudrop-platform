"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { SERVERURLAPI } from "@/lib/constants";
import type {
  PublicAssistantActivity,
  PublicAssistantCard,
  PublicAssistantMessage,
  PublicAssistantMessageError,
  PublicAssistantRating,
} from "@/app/types/publicAssistant";

export const MAX_PUBLIC_ASSISTANT_MESSAGE_LENGTH = 1200;
const MAX_HISTORY_MESSAGES = 8;
const MAX_HISTORY_MESSAGE_CHARS = 2000;

const STORAGE_KEY = "edudrop-public-assistant-v1";
const SESSION_KEY = "edudrop-public-assistant-session-v1";

class PublicAssistantRequestError extends Error {
  retryable: boolean;
  code?: string;

  constructor(message: string, retryable = true, code?: string) {
    super(message);
    this.name = "PublicAssistantRequestError";
    this.retryable = retryable;
    this.code = code;
  }
}

function createSessionId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `session_${crypto.randomUUID()}`;
    }
  } catch {
    // Fall through to the non-crypto fallback below.
  }
  const random = Math.random().toString(36).slice(2, 12);
  return `session_${Date.now().toString(36)}${random}`;
}

function getSessionId(): string {
  if (typeof window === "undefined") return createSessionId();
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const next = createSessionId();
    window.sessionStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return createSessionId();
  }
}

function isPersistableMessage(message: PublicAssistantMessage): boolean {
  if (message.streaming) return false;
  if (message.role === "user") return Boolean(message.content.trim());
  return Boolean(
    message.content.trim() ||
      message.runId ||
      (message.cards && message.cards.length > 0)
  );
}

function sanitizeMessageForStorage(
  message: PublicAssistantMessage
): PublicAssistantMessage {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    runId: message.runId || null,
    cards: message.cards || [],
    activity: message.activity || [],
    statusLabel: null,
    feedback: message.feedback || null,
    createdAt: message.createdAt,
    streaming: false,
    error: message.error || null,
  };
}

function loadStoredMessages(): PublicAssistantMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item: any) =>
          item &&
          (item.role === "user" || item.role === "assistant") &&
          typeof item.id === "string" &&
          typeof item.content === "string"
      )
      .slice(-40)
      .map((item: any) => ({
        id: item.id,
        role: item.role,
        content: item.content,
        runId: typeof item.runId === "string" ? item.runId : null,
        cards: Array.isArray(item.cards) ? item.cards : [],
        activity: Array.isArray(item.activity) ? item.activity : [],
        statusLabel: null,
        feedback:
          item.feedback === "up" || item.feedback === "down"
            ? item.feedback
            : null,
        createdAt:
          typeof item.createdAt === "string"
            ? item.createdAt
            : new Date().toISOString(),
        streaming: false,
        error: item.error || null,
      }));
  } catch {
    return [];
  }
}

function extractBlock(buffer: string): { block: string; rest: string } | null {
  const match = /\r?\n\r?\n/.exec(buffer);
  if (!match || match.index === undefined) return null;
  return {
    block: buffer.slice(0, match.index),
    rest: buffer.slice(match.index + match[0].length),
  };
}

function parseSseBlock(block: string): { event: string; data: unknown } | null {
  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  const payload = dataLines.join("\n").trim();
  if (!payload) return null;

  try {
    return { event: eventName, data: JSON.parse(payload) };
  } catch {
    return null;
  }
}

async function consumeSseStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: string, payload: any) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let extracted = extractBlock(buffer);
      while (extracted) {
        const parsed = parseSseBlock(extracted.block);
        if (parsed) onEvent(parsed.event, parsed.data);
        buffer = extracted.rest;
        extracted = extractBlock(buffer);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      const parsed = parseSseBlock(buffer);
      if (parsed) onEvent(parsed.event, parsed.data);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Reader already released after cancellation.
    }
  }
}

async function readErrorMessage(
  response: Response,
  fallback: string
): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.message === "string" && data.message.trim()) {
      return data.message;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function buildHistory(
  messages: PublicAssistantMessage[]
): Array<{ role: "user" | "assistant"; content: string }> {
  return messages
    .filter(
      (message) =>
        message.role === "user" ||
        (message.role === "assistant" &&
          !message.error &&
          Boolean(message.content.trim()))
    )
    .filter((message) => Boolean(message.content.trim()))
    .slice(-MAX_HISTORY_MESSAGES)
    .map((message) => ({
      role: message.role,
      content: message.content.trim().slice(0, MAX_HISTORY_MESSAGE_CHARS),
    }));
}

function normalizeCard(raw: any): PublicAssistantCard | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.kind !== "product" && raw.kind !== "school" && raw.kind !== "need") {
    return null;
  }
  if (
    typeof raw.id !== "string" ||
    typeof raw.title !== "string" ||
    typeof raw.href !== "string" ||
    !raw.href.startsWith("/") ||
    raw.href.startsWith("//")
  ) {
    return null;
  }
  return raw as PublicAssistantCard;
}

const DEFAULT_STATUS_LABELS: Record<string, string> = {
  search_products: "Checking the product catalog…",
  search_schools: "Checking partner schools…",
  search_unmet_needs: "Reviewing campus needs…",
  get_school_details: "Reading school details…",
  search_knowledge: "Reading EduDrop information…",
  recommend_items: "Preparing verified cards…",
};

export interface UsePublicAssistantResult {
  status: "checking" | "available" | "hidden";
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  messages: PublicAssistantMessage[];
  isStreaming: boolean;
  sendMessage: (text: string) => Promise<void>;
  stop: () => void;
  retryLast: () => void;
  startNewChat: () => void;
  submitFeedback: (
    messageId: string,
    runId: string,
    rating: PublicAssistantRating
  ) => Promise<boolean>;
}

export function usePublicAssistant(): UsePublicAssistantResult {
  const [status, setStatus] = useState<"checking" | "available" | "hidden">(
    "checking"
  );
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<PublicAssistantMessage[]>([]);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);

  const streamingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastAttemptRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const sessionIdRef = useRef<string | null>(null);
  const messagesRef = useRef<PublicAssistantMessage[]>([]);

  useEffect(() => {
    mountedRef.current = true;
    setMessages(loadStoredMessages());
    setHasHydrated(true);
    if (!sessionIdRef.current) {
      sessionIdRef.current = getSessionId();
    }

    const controller = new AbortController();
    const loadStatus = async () => {
      try {
        const response = await fetch(`${SERVERURLAPI}/public-chat/status`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        const json = await response.json();
        if (!mountedRef.current || controller.signal.aborted) return;
        setStatus(
          response.ok && json?.data?.enabled === true ? "available" : "hidden"
        );
      } catch {
        if (!mountedRef.current || controller.signal.aborted) return;
        setStatus("hidden");
      }
    };

    void loadStatus();

    return () => {
      controller.abort();
      mountedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
      streamingRef.current = false;
    };
  }, []);

  useEffect(() => {
    messagesRef.current = messages;
    if (typeof window === "undefined") return;
    // Never overwrite stored history before hydration or with a half-streamed turn.
    if (!hasHydrated || messages.some((message) => message.streaming)) return;
    try {
      const persisted = messages
        .filter(isPersistableMessage)
        .slice(-40)
        .map(sanitizeMessageForStorage);
      if (persisted.length === 0) {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
      }
    } catch {
      // sessionStorage can be unavailable in locked-down privacy modes.
    }
  }, [messages, hasHydrated]);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((value) => !value), []);

  const sendMessage = useCallback(async (rawText: string) => {
    const text = rawText.trim();
    if (!text || streamingRef.current) return;
    if (text.length > MAX_PUBLIC_ASSISTANT_MESSAGE_LENGTH) {
      toast.error(
        `Questions are limited to ${MAX_PUBLIC_ASSISTANT_MESSAGE_LENGTH} characters.`
      );
      return;
    }

    // Snapshot the history before appending the new turn.
    const history = buildHistory(messagesRef.current);
    lastAttemptRef.current = text;

    const timestamp = Date.now();
    const userId = `public-user-${timestamp}`;
    const assistantId = `public-assistant-${timestamp}`;

    streamingRef.current = true;
    setIsStreaming(true);

    const userMessage: PublicAssistantMessage = {
      id: userId,
      role: "user",
      content: text,
      createdAt: new Date().toISOString(),
    };
    const assistantPlaceholder: PublicAssistantMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      runId: null,
      cards: [],
      activity: [],
      statusLabel: "Understanding your question…",
      feedback: null,
      createdAt: new Date().toISOString(),
      streaming: true,
      error: null,
    };

    setMessages((prev) => [...prev, userMessage, assistantPlaceholder]);
    messagesRef.current = [
      ...messagesRef.current,
      userMessage,
      assistantPlaceholder,
    ];

    const controller = new AbortController();
    abortRef.current = controller;

    const updateAssistant = (
      updater: (message: PublicAssistantMessage) => PublicAssistantMessage
    ) => {
      if (!mountedRef.current) return;
      setMessages((prev) =>
        prev.map((message) =>
          message.id === assistantId ? updater(message) : message
        )
      );
    };

    let streamError: PublicAssistantMessageError | null = null;
    let receivedDone = false;

    try {
      if (!sessionIdRef.current) {
        sessionIdRef.current = getSessionId();
      }

      const response = await fetch(`${SERVERURLAPI}/public-chat/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          message: text,
          history,
        }),
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        const message = await readErrorMessage(
          response,
          "The assistant could not answer right now. Please try again."
        );
        const retryable = response.status === 429 || response.status === 504;
        throw new PublicAssistantRequestError(message, retryable);
      }

      if (!response.body) {
        throw new PublicAssistantRequestError(
          "Your browser could not open a streaming connection. Please try again.",
          true,
          "NO_STREAM"
        );
      }

      await consumeSseStream(response.body, (event, payload) => {
        if (!payload || typeof payload !== "object") return;

        switch (event) {
          case "status": {
            const stage =
              typeof payload.stage === "string" ? payload.stage : "status";
            const label =
              typeof payload.label === "string" && payload.label.trim()
                ? payload.label
                : "Working…";

            if (typeof payload.tool === "string" && payload.tool) {
              const tool = payload.tool;
              const state =
                payload.state === "running"
                  ? "running"
                  : payload.state === "error"
                    ? "error"
                    : "done";
              updateAssistant((message) => {
                const activity = [...(message.activity || [])];
                if (state === "running") {
                  activity.push({
                    id: `${tool}-${activity.length}-${Date.now()}`,
                    stage,
                    label,
                    tool,
                    status: "running",
                  });
                } else {
                  let index = -1;
                  for (let i = activity.length - 1; i >= 0; i -= 1) {
                    if (
                      activity[i].tool === tool &&
                      activity[i].status === "running"
                    ) {
                      index = i;
                      break;
                    }
                  }
                  if (index >= 0) {
                    activity[index] = {
                      ...activity[index],
                      label,
                      status: state,
                    };
                  } else {
                    activity.push({
                      id: `${tool}-${activity.length}-${Date.now()}`,
                      stage,
                      label,
                      tool,
                      status: state,
                    });
                  }
                }
                return {
                  ...message,
                  statusLabel: state === "running" ? label : message.statusLabel,
                  activity,
                };
              });
            } else {
              updateAssistant((message) => ({
                ...message,
                statusLabel: label,
              }));
            }
            break;
          }
          case "token": {
            if (typeof payload.delta === "string" && payload.delta) {
              const delta = payload.delta;
              updateAssistant((message) => ({
                ...message,
                content: message.content + delta,
                statusLabel: null,
              }));
            }
            break;
          }
          case "recommendations": {
            const items = Array.isArray(payload.items) ? payload.items : [];
            const seen = new Set<string>();
            const cards: PublicAssistantCard[] = [];
            for (const raw of items) {
              const card = normalizeCard(raw);
              if (!card || seen.has(card.id)) continue;
              seen.add(card.id);
              cards.push(card);
              if (cards.length >= 4) break;
            }
            updateAssistant((message) => ({
              ...message,
              cards,
            }));
            break;
          }
          case "done": {
            receivedDone = true;
            const runId =
              typeof payload.runId === "string" ? payload.runId : null;
            updateAssistant((message) => ({
              ...message,
              runId,
              streaming: false,
              statusLabel: null,
            }));
            break;
          }
          case "error": {
            streamError = {
              message:
                typeof payload.message === "string"
                  ? payload.message
                  : "The assistant could not answer right now. Please try again.",
              retryable: Boolean(payload.retryable),
              code:
                typeof payload.code === "string" ? payload.code : undefined,
            };
            updateAssistant((message) => ({
              ...message,
              streaming: false,
              statusLabel: null,
              error: streamError,
            }));
            break;
          }
          default:
            break;
        }
      });

      updateAssistant((message) => {
        if (streamError) {
          return {
            ...message,
            streaming: false,
            statusLabel: null,
            error: streamError,
          };
        }
        if (!receivedDone) {
          return {
            ...message,
            streaming: false,
            statusLabel: null,
            error: {
              message:
                "The connection ended before the assistant finished. Please try again.",
              retryable: true,
              code: "STREAM_INTERRUPTED",
            },
          };
        }
        return { ...message, streaming: false, statusLabel: null, error: null };
      });
    } catch (error) {
      const aborted =
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError");

      let errorInfo: PublicAssistantMessageError;
      if (aborted) {
        errorInfo = {
          message: "You stopped this response.",
          retryable: true,
          code: "ABORTED",
        };
      } else if (error instanceof PublicAssistantRequestError) {
        errorInfo = {
          message: error.message,
          retryable: error.retryable,
          code: error.code,
        };
      } else {
        errorInfo = {
          message:
            "Could not reach the assistant. Check your connection and try again.",
          retryable: true,
          code: "NETWORK",
        };
      }

      updateAssistant((message) => ({
        ...message,
        streaming: false,
        statusLabel: null,
        error: errorInfo,
      }));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        streamingRef.current = false;
        if (mountedRef.current) setIsStreaming(false);
      }
    }
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const retryLast = useCallback(() => {
    const attempt = lastAttemptRef.current;
    if (!attempt || streamingRef.current) return;

    const next = [...messagesRef.current];
    for (let index = next.length - 1; index >= 0; index -= 1) {
      const item = next[index];
      if (item.role === "assistant" && item.error) {
        next.splice(index, 1);
        const previous = next[index - 1];
        if (previous && previous.role === "user") {
          next.splice(index - 1, 1);
        }
        break;
      }
    }
    messagesRef.current = next;
    setMessages(next);

    void sendMessage(attempt);
  }, [sendMessage]);

  const startNewChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    streamingRef.current = false;
    setIsStreaming(false);
    setMessages([]);
    messagesRef.current = [];
    lastAttemptRef.current = null;
    try {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(STORAGE_KEY);
        window.sessionStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // Ignore storage access errors.
    }
    sessionIdRef.current = createSessionId();
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(SESSION_KEY, sessionIdRef.current);
      } catch {
        // Ignore storage access errors.
      }
    }
  }, []);

  const submitFeedback = useCallback(
    async (
      messageId: string,
      runId: string,
      rating: PublicAssistantRating
    ): Promise<boolean> => {
      try {
        const response = await fetch(`${SERVERURLAPI}/public-chat/feedback`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ runId, rating }),
        });
        if (!response.ok) {
          const message = await readErrorMessage(
            response,
            "Could not save feedback. Please try again."
          );
          throw new Error(message);
        }
        const json = await response.json();
        const savedRating: PublicAssistantRating =
          json?.data?.rating === "down" ? "down" : "up";
        setMessages((prev) =>
          prev.map((message) =>
            message.id === messageId
              ? { ...message, feedback: savedRating }
              : message
          )
        );
        return true;
      } catch (error) {
        toast.error(
          error instanceof Error && error.message
            ? error.message
            : "Could not save feedback. Please try again."
        );
        return false;
      }
    },
    []
  );

  return {
    status,
    isOpen,
    open,
    close,
    toggle,
    messages,
    isStreaming,
    sendMessage,
    stop,
    retryLast,
    startNewChat,
    submitFeedback,
  };
}

export default usePublicAssistant;
