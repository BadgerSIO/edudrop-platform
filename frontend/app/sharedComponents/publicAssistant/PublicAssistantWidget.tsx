"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  HeartHandshake,
  Info,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  School,
  Send,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { usePublicAssistant } from "@/app/hooks/usePublicAssistant";
import type {
  PublicAssistantActivity,
  PublicAssistantMessage,
  PublicAssistantRating,
} from "@/app/types/publicAssistant";
import { cn } from "@/lib/utils";
import PublicAssistantCards from "./PublicAssistantCards";
import PublicAssistantMessageBody from "./PublicAssistantMessageBody";

const HIDDEN_PATH_PREFIXES = [
  "/login",
  "/register",
  "/admin-login",
  "/bursar-login",
  "/forget-reset",
  "/checkout",
  "/transaction",
  "/monthly-transaction",
];

export function isPublicAssistantHiddenPath(pathname: string | null): boolean {
  if (!pathname) return false;
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return HIDDEN_PATH_PREFIXES.some(
    (prefix) =>
      normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

interface StarterPrompt {
  label: string;
  hint: string;
  prompt: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STARTER_PROMPTS: StarterPrompt[] = [
  {
    label: "Urgent campus needs",
    hint: "Find partner schools with high-priority open needs.",
    prompt: "Which partner schools have urgent campus needs right now?",
    icon: Droplets,
  },
  {
    label: "Classroom supplies",
    hint: "Browse hydration products in the live catalog.",
    prompt:
      "Show me classroom water dispensers and hydration supplies in the catalog.",
    icon: Package,
  },
  {
    label: "How sponsorship works",
    hint: "Learn how funding, payment, and delivery work.",
    prompt: "How does EduDrop sponsorship and delivery work?",
    icon: HeartHandshake,
  },
  {
    label: "Schools needing water",
    hint: "See which schools need clean drinking water.",
    prompt:
      "Which schools need clean drinking water, and where are they located?",
    icon: School,
  },
];

function ActivityList({ activity }: { activity: PublicAssistantActivity[] }) {
  if (!activity || activity.length === 0) return null;
  return (
    <ul
      className="mb-2 flex flex-wrap gap-1.5"
      aria-label="Assistant research activity"
    >
      {activity.map((item) => (
        <li
          key={item.id}
          className={cn(
            "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-snug",
            item.status === "running"
              ? "border-surface-forest/20 bg-surface-forest/[0.06] text-surface-forest"
              : item.status === "error"
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-border-subtle bg-white text-text-muted"
          )}
        >
          {item.status === "running" ? (
            <Loader2
              className="h-2.5 w-2.5 shrink-0 animate-spin"
              aria-hidden="true"
            />
          ) : item.status === "error" ? (
            <AlertCircle
              className="h-2.5 w-2.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              className="h-2.5 w-2.5 shrink-0 text-surface-forest"
              aria-hidden="true"
            />
          )}
          <span className="min-w-0 break-words">{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

function AssistantFeedback({
  message,
  onSubmit,
  disabled,
}: {
  message: PublicAssistantMessage;
  onSubmit: (
    messageId: string,
    runId: string,
    rating: PublicAssistantRating
  ) => Promise<boolean>;
  disabled?: boolean;
}) {
  const [saving, setSaving] = useState<PublicAssistantRating | null>(null);
  const current = message.feedback || null;
  const runId = message.runId || null;

  if (!runId) return null;

  const handleRate = async (rating: PublicAssistantRating) => {
    if (disabled || saving || current || !runId) return;
    setSaving(rating);
    try {
      await onSubmit(message.id, runId, rating);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span className="text-[11px] text-text-muted">
        {current
          ? "Thanks — your feedback was saved."
          : "Was this answer helpful?"}
      </span>

      {current ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-surface-forest">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Saved
        </span>
      ) : (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleRate("up")}
            disabled={disabled || saving !== null}
            aria-label="Rate answer helpful"
            title="Helpful"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border-subtle bg-white text-text-body transition-all hover:border-surface-forest/40 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
          >
            {saving === "up" ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleRate("down")}
            disabled={disabled || saving !== null}
            aria-label="Rate answer not helpful"
            title="Not helpful"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border-subtle bg-white text-text-body transition-all hover:border-surface-forest/40 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
          >
            {saving === "down" ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </div>
  );
}

function AssistantMessageView({
  message,
  canRetry,
  onRetry,
  onFeedback,
  isStreaming,
}: {
  message: PublicAssistantMessage;
  canRetry: boolean;
  onRetry: () => void;
  onFeedback: (
    messageId: string,
    runId: string,
    rating: PublicAssistantRating
  ) => Promise<boolean>;
  isStreaming: boolean;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-surface-forest px-3.5 py-2.5 text-[13px] leading-relaxed text-white shadow-sm">
          {message.content}
        </div>
      </div>
    );
  }

  const hasContent = Boolean(message.content.trim());
  const showBubble =
    hasContent || Boolean(message.streaming) || Boolean(message.statusLabel);
  const activity = message.activity || [];
  const cards = message.cards || [];
  const error = message.error || null;

  return (
    <div className="flex min-w-0 items-start gap-2">
      <div
        className="mt-0.5 hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-forest text-brand-lime shadow-sm sm:flex"
        aria-hidden="true"
      >
        <Sparkles className="h-3.5 w-3.5" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-text-ink">
            EduDrop Assistant
          </span>
          <span className="rounded-full border border-surface-forest/15 bg-surface-forest/[0.06] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-surface-forest">
            AI guide
          </span>
        </div>

        <ActivityList activity={activity} />

        {showBubble && (
          <div
            className="min-w-0 break-words rounded-2xl rounded-tl-md border border-border-subtle bg-white px-3 py-2.5 text-[13px] leading-relaxed text-text-body shadow-xs"
            aria-live={message.streaming ? "polite" : undefined}
          >
            {hasContent ? (
              <>
                <PublicAssistantMessageBody content={message.content} />
                {message.streaming && (
                  <div className="mt-2 flex items-center gap-1.5 border-t border-border-subtle/70 pt-2 text-[11px] text-text-muted">
                    <Loader2
                      className="h-3 w-3 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                    <span>{message.statusLabel || "Composing…"}</span>
                  </div>
                )}
              </>
            ) : message.streaming ? (
              <span className="flex items-center gap-2 text-xs text-text-muted">
                <Loader2
                  className="h-3.5 w-3.5 shrink-0 animate-spin"
                  aria-hidden="true"
                />
                <span>{message.statusLabel || "Thinking…"}</span>
              </span>
            ) : null}
          </div>
        )}

        {cards.length > 0 && <PublicAssistantCards cards={cards} />}

        {error && (
          <div
            role="alert"
            className="mt-2 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/85 px-3 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="flex items-start gap-2">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span className="leading-relaxed">{error.message}</span>
            </span>
            {error.retryable && canRetry && (
              <button
                type="button"
                onClick={onRetry}
                disabled={isStreaming}
                className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50 sm:self-auto"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Try again
              </button>
            )}
          </div>
        )}

        {!message.streaming && !error && (
          <AssistantFeedback
            message={message}
            onSubmit={onFeedback}
            disabled={isStreaming}
          />
        )}
      </div>
    </div>
  );
}

export function PublicAssistantWidget() {
  const pathname = usePathname();
  const {
    status,
    isOpen,
    open,
    close,
    messages,
    isStreaming,
    sendMessage,
    stop,
    retryLast,
    startNewChat,
    submitFeedback,
  } = usePublicAssistant();

  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const hidden = isPublicAssistantHiddenPath(pathname);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, close]);

  useEffect(() => {
    if (!isOpen) return;
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(max-width: 639px)").matches) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(min-width: 640px)").matches) return;
    const timeout = setTimeout(() => textareaRef.current?.focus(), 80);
    return () => clearTimeout(timeout);
  }, [isOpen]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  useEffect(() => {
    if (!isOpen) return;
    const el = scrollRef.current;
    if (!el) return;
    if (messages.length === 0) {
      el.scrollTop = 0;
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isOpen]);

  const handleSend = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      if (!text || isStreaming) return;
      void sendMessage(text);
    },
    [isStreaming, sendMessage]
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!input.trim() || isStreaming) return;
    const text = input;
    setInput("");
    handleSend(text);
  };

  const handleStarter = (prompt: string) => {
    if (isStreaming) return;
    handleSend(prompt);
  };

  const handleNewChat = () => {
    startNewChat();
    setInput("");
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches) {
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  };

  if (hidden || status !== "available") return null;

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={open}
          aria-label="Open Ask EduDrop assistant"
          aria-expanded={isOpen}
          aria-controls="public-assistant-panel"
          className="fixed bottom-4 right-4 z-[110] inline-flex items-center gap-2 rounded-full border border-white/10 bg-surface-forest px-4 py-3 text-sm font-bold text-white shadow-[0_10px_30px_rgba(10,60,40,0.28)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:ring-offset-2 sm:bottom-5 sm:right-5"
        >
          <span
            className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-lime text-surface-forest"
            aria-hidden="true"
          >
            <Sparkles className="h-3 w-3" />
          </span>
          Ask EduDrop
        </button>
      )}

      {isOpen && (
        <div
          id="public-assistant-panel"
          role="dialog"
          aria-label="EduDrop Assistant"
          className="fixed inset-0 z-[120] flex h-[100dvh] w-full flex-col overflow-hidden bg-white sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[min(680px,calc(100dvh-2.5rem))] sm:w-[400px] sm:rounded-3xl sm:border sm:border-border-subtle sm:shadow-2xl"
        >
          <header className="flex shrink-0 items-start justify-between gap-2 bg-surface-forest px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-on-forest sm:pt-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-lime text-surface-forest"
                  aria-hidden="true"
                >
                  <Sparkles className="h-3 w-3" />
                </span>
                <h2 className="text-sm font-bold tracking-tight text-white">
                  EduDrop Assistant
                </h2>
                <span className="rounded-full bg-brand-lime px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-surface-forest">
                  AI guide
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-on-forest-muted">
                Explore schools, campus needs, supplies, and sponsorship.
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleNewChat}
                aria-label="Start a new chat"
                title="New chat"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-white/15 bg-white/[0.07] px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden min-[360px]:inline">New chat</span>
              </button>
              <button
                type="button"
                onClick={close}
                aria-label="Close assistant"
                title="Close"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.07] text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="flex shrink-0 items-start gap-1.5 border-b border-border-subtle bg-surface-bento/75 px-3.5 py-2 text-[10px] leading-snug text-text-muted sm:px-4">
            <Info
              className="mt-0.5 h-3 w-3 shrink-0 text-surface-forest"
              aria-hidden="true"
            />
            <p>
              AI guide — answers use live EduDrop data but can make mistakes.
              Verify details on school, product, or contact pages.
            </p>
          </div>

          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#FAFBFB] px-3 py-4 sm:px-4"
          >
            {messages.length === 0 ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-border-subtle bg-white p-4 shadow-xs">
                  <div className="flex items-start gap-2.5">
                    <span
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-forest text-brand-lime"
                      aria-hidden="true"
                    >
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold leading-snug text-text-ink">
                        Hi — I&apos;m your EduDrop guide
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-text-body">
                        I can help you find verified partner schools, open
                        campus needs, and catalog supplies — or explain how
                        sponsorship works. I can&apos;t access orders, accounts,
                        or private data.
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-2 px-1">
                    <h3 className="text-xs font-bold text-text-ink">
                      Try a question
                    </h3>
                    <span className="text-[10px] text-text-muted">
                      Tap to ask
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {STARTER_PROMPTS.map((starter) => {
                      const Icon = starter.icon;
                      return (
                        <button
                          key={starter.label}
                          type="button"
                          onClick={() => handleStarter(starter.prompt)}
                          disabled={isStreaming}
                          className="group flex w-full items-start gap-2.5 rounded-xl border border-border-subtle bg-white p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-surface-forest/35 hover:shadow-bento focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-50"
                        >
                          <span
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-forest/10 text-surface-forest transition-colors group-hover:bg-surface-forest group-hover:text-brand-lime"
                            aria-hidden="true"
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-snug text-text-ink">
                              {starter.label}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-text-muted">
                              {starter.hint}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {messages.map((message, index) => (
                  <AssistantMessageView
                    key={message.id}
                    message={message}
                    canRetry={index === messages.length - 1}
                    onRetry={retryLast}
                    onFeedback={submitFeedback}
                    isStreaming={isStreaming}
                  />
                ))}
              </div>
            )}
          </div>

          <footer className="shrink-0 border-t border-border-subtle bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-4">
            <form
              onSubmit={handleSubmit}
              className="flex items-end gap-2 rounded-2xl border border-border-subtle bg-white p-1.5 transition-colors focus-within:border-surface-forest/45 focus-within:ring-2 focus-within:ring-brand-lime/40"
            >
              <label htmlFor="public-assistant-input" className="sr-only">
                Ask the EduDrop Assistant
              </label>
              <textarea
                id="public-assistant-input"
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    if (!input.trim() || isStreaming) return;
                    const text = input;
                    setInput("");
                    handleSend(text);
                  }
                }}
                maxLength={1200}
                placeholder="Ask about schools, needs, or supplies…"
                aria-label="Ask the EduDrop Assistant"
                className="max-h-[120px] min-h-[38px] w-full min-w-0 resize-none border-0 bg-transparent px-2 py-2 text-[13px] leading-relaxed text-text-ink placeholder:text-text-muted focus:outline-none focus:ring-0"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={stop}
                  aria-label="Stop response"
                  title="Stop response"
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-surface-forest px-3 text-xs font-semibold text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:ring-offset-1"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span className="hidden min-[360px]:inline">Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  aria-label="Send question"
                  title="Send"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-forest text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </form>

            <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[10px] text-text-muted">
              <span className="hidden sm:inline">
                Enter to send · Shift+Enter for a new line
              </span>
              <span className="sm:hidden">
                AI guide · answers can make mistakes
              </span>
              {input.length > 1000 && (
                <span className="shrink-0 tabular-nums">
                  {input.length}/1200
                </span>
              )}
            </div>
          </footer>
        </div>
      )}
    </>
  );
}

export default PublicAssistantWidget;
