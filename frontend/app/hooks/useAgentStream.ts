"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { getCookie } from "@/app/utility/handleCookie";
import { SERVERURLAPI } from "@/lib/constants";
import type {
  AiFeedback,
  AiMessage,
  AiMessageError,
  AiRunMode,
  RecommendationArtifact,
} from "@/app/types/ai";

export const MAX_AI_MESSAGE_LENGTH = 2000;

interface LatestConversationResponse {
  success: boolean;
  message?: string;
  data?: {
    id: string;
    title?: string;
    mode?: AiRunMode;
    updatedAt?: string | null;
    messages: Array<{
      id: string;
      role: "user" | "assistant";
      content: string;
      runId?: string | null;
      artifact?: RecommendationArtifact | null;
      tools?: AiMessage["tools"];
      feedback?: AiFeedback | null;
      createdAt?: string | null;
    }>;
  } | null;
}

class AiRequestError extends Error {
  retryable: boolean;
  code?: string;

  constructor(message: string, retryable = true, code?: string) {
    super(message);
    this.name = "AiRequestError";
    this.retryable = retryable;
    this.code = code;
  }
}

function isRunMode(value: unknown): value is AiRunMode {
  return (
    value === "donor_search" || value === "donor_impact" || value === "general"
  );
}

function extractBlock(buffer: string): {
  block: string;
  rest: string;
} | null {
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
): Promise<{ message: string; code?: string }> {
  try {
    const data = await response.json();
    const message =
      typeof data?.message === "string" && data.message.trim()
        ? data.message
        : fallback;
    const code =
      typeof data?.errorCode === "string" ? data.errorCode : undefined;
    return { message, code };
  } catch {
    return { message: fallback };
  }
}

export interface UseAgentStreamResult {
  messages: AiMessage[];
  mode: AiRunMode;
  setMode: (mode: AiRunMode) => void;
  isLoadingHistory: boolean;
  historyError: string | null;
  isStreaming: boolean;
  conversationId: string | null;
  sendMessage: (text: string, overrideMode?: AiRunMode) => Promise<void>;
  stop: () => void;
  retryLast: () => void;
  startNewChat: () => void;
  submitFeedback: (
    messageId: string,
    runId: string,
    rating: "up" | "down"
  ) => Promise<boolean>;
}

export function useAgentStream(): UseAgentStreamResult {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [mode, setMode] = useState<AiRunMode>("donor_search");
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  const streamingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const conversationIdRef = useRef<string | null>(null);
  const lastAttemptRef = useRef<{ message: string; mode: AiRunMode } | null>(
    null
  );
  const mountedRef = useRef(true);

  const applyConversationId = useCallback((nextId: string | null) => {
    conversationIdRef.current = nextId;
    if (mountedRef.current) setConversationId(nextId);
  }, []);

  // Load the latest persisted donor conversation on mount.
  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    const loadLatest = async () => {
      try {
        const jwt = await getCookie("jwt");
        if (!jwt) {
          if (!cancelled) setHistoryError("Sign in again to load your chat.");
          return;
        }

        const response = await fetch(
          `${SERVERURLAPI}/ai/conversations/latest`,
          {
            method: "GET",
            headers: { Authorization: `Bearer ${jwt}` },
            cache: "no-store",
          }
        );

        if (!response.ok) {
          if (!cancelled) {
            setHistoryError("Could not load your previous conversation.");
          }
          return;
        }

        const json = (await response.json()) as LatestConversationResponse;
        if (cancelled) return;
        const data = json?.data;
        if (!data) return;

        const storedMessages: AiMessage[] = Array.isArray(data.messages)
          ? data.messages
              .filter((m) => m && (m.role === "user" || m.role === "assistant"))
              .map((m) => ({
                id: m.id,
                role: m.role,
                content: typeof m.content === "string" ? m.content : "",
                runId: m.runId || null,
                artifact: m.artifact || null,
                tools: Array.isArray(m.tools)
                  ? m.tools.map((tool, index) => ({
                      id: tool?.id || `stored-tool-${index}`,
                      name: tool?.name || "tool",
                      label: tool?.label || "Used a tool",
                      status: tool?.status === "error" ? "error" : "done",
                      summary: tool?.summary,
                      durationMs: tool?.durationMs,
                    }))
                  : [],
                feedback: m.feedback || null,
                createdAt: m.createdAt || null,
                streaming: false,
                steps: [],
                error: null,
              }))
          : [];

        if (storedMessages.length > 0) {
          setMessages(storedMessages);
          applyConversationId(data.id || null);
          if (isRunMode(data.mode)) setMode(data.mode);
          else if (storedMessages.length > 0) setMode("donor_search");
        }
      } catch {
        if (!cancelled) {
          setHistoryError("Could not load your previous conversation.");
        }
      } finally {
        if (!cancelled) setIsLoadingHistory(false);
      }
    };

    void loadLatest();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      streamingRef.current = false;
    };
  }, [applyConversationId]);

  const sendMessage = useCallback(
    async (rawText: string, overrideMode?: AiRunMode) => {
      const text = rawText.trim();
      if (!text || streamingRef.current) return;
      if (text.length > MAX_AI_MESSAGE_LENGTH) {
        toast.error(
          `Messages are limited to ${MAX_AI_MESSAGE_LENGTH} characters.`
        );
        return;
      }

      const runMode = overrideMode ?? mode;
      lastAttemptRef.current = { message: text, mode: runMode };

      const timestamp = Date.now();
      const userId = `local-user-${timestamp}`;
      const assistantId = `local-assistant-${timestamp}`;

      streamingRef.current = true;
      setIsStreaming(true);
      setHistoryError(null);

      setMessages((prev) => [
        ...prev,
        {
          id: userId,
          role: "user",
          content: text,
          createdAt: new Date().toISOString(),
        },
        {
          id: assistantId,
          role: "assistant",
          content: "",
          runId: null,
          artifact: null,
          tools: [],
          steps: [],
          feedback: null,
          createdAt: new Date().toISOString(),
          streaming: true,
          error: null,
        },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;

      const updateAssistant = (updater: (message: AiMessage) => AiMessage) => {
        if (!mountedRef.current) return;
        setMessages((prev) =>
          prev.map((message) =>
            message.id === assistantId ? updater(message) : message
          )
        );
      };

      let streamError: AiMessageError | null = null;
      let receivedDone = false;

      try {
        const jwt = await getCookie("jwt");
        if (!jwt) {
          throw new AiRequestError(
            "Your session has expired. Please sign in again.",
            false,
            "UNAUTHORIZED"
          );
        }

        const response = await fetch(`${SERVERURLAPI}/ai/runs`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            Authorization: `Bearer ${jwt}`,
          },
          body: JSON.stringify({
            message: text,
            mode: runMode,
            ...(conversationIdRef.current
              ? { conversationId: conversationIdRef.current }
              : {}),
          }),
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          const { message, code } = await readErrorMessage(
            response,
            "Copilot could not start a response. Please try again."
          );
          const retryable = !(
            response.status === 400 ||
            response.status === 401 ||
            response.status === 403 ||
            response.status === 404 ||
            response.status === 503
          );
          throw new AiRequestError(message, retryable, code);
        }

        if (!response.body) {
          throw new AiRequestError(
            "Your browser could not open a streaming connection. Please try a different browser.",
            true,
            "NO_STREAM"
          );
        }

        await consumeSseStream(response.body, (event, payload) => {
          if (!payload || typeof payload !== "object") return;

          switch (event) {
            case "run_started": {
              if (typeof payload.conversationId === "string") {
                applyConversationId(payload.conversationId);
              }
              if (typeof payload.runId === "string") {
                const runId = payload.runId;
                updateAssistant((message) => ({ ...message, runId }));
              }
              break;
            }
            case "step": {
              if (typeof payload.id !== "string") break;
              const step = {
                id: payload.id,
                label:
                  typeof payload.label === "string"
                    ? payload.label
                    : "Working",
                status: payload.status === "done" ? "done" : "running",
              } as const;
              updateAssistant((message) => {
                const steps = [...(message.steps || [])];
                const index = steps.findIndex((item) => item.id === step.id);
                if (index >= 0) steps[index] = { ...steps[index], ...step };
                else steps.push({ ...step });
                return { ...message, steps };
              });
              break;
            }
            case "tool_call": {
              if (typeof payload.id !== "string") break;
              const tool = {
                id: payload.id,
                name: typeof payload.name === "string" ? payload.name : "tool",
                label:
                  typeof payload.label === "string"
                    ? payload.label
                    : "Using a tool",
                argsSummary:
                  typeof payload.argsSummary === "string"
                    ? payload.argsSummary
                    : undefined,
                status: "running" as const,
              };
              updateAssistant((message) => {
                const tools = [...(message.tools || [])];
                const index = tools.findIndex((item) => item.id === tool.id);
                if (index >= 0) tools[index] = { ...tools[index], ...tool };
                else tools.push(tool);
                return { ...message, tools };
              });
              break;
            }
            case "tool_result": {
              if (typeof payload.id !== "string") break;
              updateAssistant((message) => {
                const tools = [...(message.tools || [])];
                const index = tools.findIndex(
                  (item) => item.id === payload.id
                );
                const finished = {
                  id: payload.id,
                  name:
                    typeof payload.name === "string"
                      ? payload.name
                      : tools[index]?.name || "tool",
                  label:
                    typeof payload.label === "string"
                      ? payload.label
                      : tools[index]?.label || "Used a tool",
                  status: (payload.ok ? "done" : "error") as "done" | "error",
                  summary:
                    typeof payload.summary === "string"
                      ? payload.summary
                      : undefined,
                  durationMs:
                    typeof payload.durationMs === "number"
                      ? payload.durationMs
                      : undefined,
                };
                if (index >= 0) {
                  tools[index] = { ...tools[index], ...finished };
                } else {
                  tools.push(finished);
                }
                return { ...message, tools };
              });
              break;
            }
            case "token": {
              if (typeof payload.delta === "string" && payload.delta) {
                const delta = payload.delta;
                updateAssistant((message) => ({
                  ...message,
                  content: message.content + delta,
                }));
              }
              break;
            }
            case "artifact": {
              if (payload.kind === "recommendations") {
                const artifact = payload as RecommendationArtifact;
                updateAssistant((message) => ({ ...message, artifact }));
              }
              break;
            }
            case "feedback_ready": {
              if (typeof payload.runId === "string") {
                const runId = payload.runId;
                updateAssistant((message) => ({ ...message, runId }));
              }
              break;
            }
            case "error": {
              streamError = {
                message:
                  typeof payload.message === "string"
                    ? payload.message
                    : "Something went wrong while generating a response.",
                retryable: Boolean(payload.retryable),
                code:
                  typeof payload.code === "string" ? payload.code : undefined,
              };
              updateAssistant((message) => ({
                ...message,
                error: streamError,
              }));
              break;
            }
            case "done": {
              receivedDone = true;
              if (typeof payload.conversationId === "string") {
                applyConversationId(payload.conversationId);
              }
              if (typeof payload.runId === "string") {
                const runId = payload.runId;
                updateAssistant((message) => ({ ...message, runId }));
              }
              break;
            }
            default:
              break;
          }
        });

        updateAssistant((message) => {
          if (streamError) {
            return { ...message, streaming: false, error: streamError };
          }
          if (!receivedDone) {
            return {
              ...message,
              streaming: false,
              error: {
                message:
                  "The connection ended before Copilot finished. Please try again.",
                retryable: true,
                code: "STREAM_INTERRUPTED",
              },
            };
          }
          return { ...message, streaming: false, error: null };
        });
      } catch (error) {
        const aborted =
          controller.signal.aborted ||
          (error instanceof DOMException && error.name === "AbortError");

        let errorInfo: AiMessageError;
        if (aborted) {
          errorInfo = {
            message: "You stopped this response.",
            retryable: true,
            code: "AI_ABORTED",
          };
        } else if (error instanceof AiRequestError) {
          errorInfo = {
            message: error.message,
            retryable: error.retryable,
            code: error.code,
          };
        } else {
          errorInfo = {
            message:
              "Could not reach Copilot. Check your connection and try again.",
            retryable: true,
            code: "NETWORK",
          };
        }

        if (!controller.signal.aborted) {
          updateAssistant((message) => ({
            ...message,
            streaming: false,
            error: errorInfo,
          }));
        } else {
          updateAssistant((message) => ({
            ...message,
            streaming: false,
            error: {
              message: "You stopped this response.",
              retryable: true,
              code: "AI_ABORTED",
            },
          }));
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          streamingRef.current = false;
          if (mountedRef.current) setIsStreaming(false);
        }
      }
    },
    [applyConversationId, mode]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const retryLast = useCallback(() => {
    const attempt = lastAttemptRef.current;
    if (!attempt || streamingRef.current) return;

    setMessages((prev) => {
      const next = [...prev];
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
      return next;
    });

    void sendMessage(attempt.message, attempt.mode);
  }, [sendMessage]);

  const startNewChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    streamingRef.current = false;
    setIsStreaming(false);
    setMessages([]);
    setConversationId(null);
    conversationIdRef.current = null;
    lastAttemptRef.current = null;
    setHistoryError(null);
  }, []);

  const submitFeedback = useCallback(
    async (
      messageId: string,
      runId: string,
      rating: "up" | "down"
    ): Promise<boolean> => {
      try {
        const jwt = await getCookie("jwt");
        if (!jwt) {
          toast.error("Sign in again to send feedback.");
          return false;
        }

        const response = await fetch(`${SERVERURLAPI}/ai/feedback`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${jwt}`,
          },
          body: JSON.stringify({ runId, rating }),
        });

        if (!response.ok) {
          const { message } = await readErrorMessage(
            response,
            "Could not save feedback. Please try again."
          );
          throw new Error(message);
        }

        const json = await response.json();
        const saved = json?.data;
        setMessages((prev) =>
          prev.map((message) =>
            message.id === messageId
              ? {
                  ...message,
                  feedback: {
                    rating:
                      saved?.rating === "down" || saved?.rating === "up"
                        ? saved.rating
                        : rating,
                    comment: saved?.comment ?? null,
                  },
                }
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
    messages,
    mode,
    setMode,
    isLoadingHistory,
    historyError,
    isStreaming,
    conversationId,
    sendMessage,
    stop,
    retryLast,
    startNewChat,
    submitFeedback,
  };
}

export default useAgentStream;
