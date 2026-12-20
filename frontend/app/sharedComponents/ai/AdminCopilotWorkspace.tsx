"use client";

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  Activity,
  ArrowUp,
  ArrowUpRight,
  ClipboardList,
  Gauge,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
} from "lucide-react";
import {
  MAX_ADMIN_AI_MESSAGE_LENGTH,
  useAdminAgentStream,
} from "@/app/hooks/useAdminAgentStream";
import AdminAgentMessage from "./AdminAgentMessage";

interface AdminCopilotWorkspaceProps {
  onRunCompleted?: () => void;
  onFeedbackSubmitted?: () => void;
}

const STARTER_PROMPTS = [
  {
    label: "Platform ops brief",
    prompt:
      "Give me a platform ops brief: which schools have urgent unmet needs, and where should I focus first?",
    hint: "Checks metrics, schools, and open campus needs.",
    icon: Gauge,
  },
  {
    label: "AI usage & feedback",
    prompt:
      "Summarize AI usage, failed runs, and recent feedback so I know if anything needs attention.",
    hint: "Reads run telemetry, failures, and ratings.",
    icon: Activity,
  },
  {
    label: "Intake review queue",
    prompt:
      "Which bursar intake drafts still need review or were recently approved? Show me the latest ones.",
    hint: "Checks campus intake drafts and references.",
    icon: ClipboardList,
  },
  {
    label: "Order pipeline check",
    prompt:
      "Show me orders that are still pending or processing, including any unpaid ones.",
    hint: "Reviews sponsorship order status.",
    icon: ShoppingBag,
  },
];

export function AdminCopilotWorkspace({
  onRunCompleted,
  onFeedbackSubmitted,
}: AdminCopilotWorkspaceProps) {
  const {
    messages,
    isLoadingHistory,
    historyError,
    isStreaming,
    sendMessage,
    stop,
    retryLast,
    startNewChat,
    submitFeedback,
  } = useAdminAgentStream();

  const [draft, setDraft] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoScrollRef = useRef(true);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    autoScrollRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 96;
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !autoScrollRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, isStreaming]);

  const ask = useCallback(
    (prompt: string) => {
      const trimmed = prompt.trim();
      if (!trimmed || isStreaming) return;
      autoScrollRef.current = true;
      void sendMessage(trimmed).then(() => {
        onRunCompleted?.();
      });
    },
    [isStreaming, onRunCompleted, sendMessage]
  );

  const handleSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isStreaming) return;
    setDraft("");
    ask(trimmed);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const handleRetry = useCallback(() => {
    if (isStreaming) return;
    autoScrollRef.current = true;
    void retryLast().then(() => {
      onRunCompleted?.();
    });
  }, [isStreaming, onRunCompleted, retryLast]);

  const handleNewChat = useCallback(() => {
    startNewChat();
    setDraft("");
    autoScrollRef.current = true;
    textareaRef.current?.focus();
  }, [startNewChat]);

  const hasMessages = messages.length > 0;
  const statusText = isStreaming
    ? "Reviewing live platform data…"
    : hasMessages
      ? "Conversation saved to your admin account"
      : "Ready when you are";

  return (
    <section
      aria-label="Admin Copilot workspace"
      className="overflow-hidden rounded-3xl border border-border-subtle bg-white shadow-bento"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-forest text-brand-lime">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {isStreaming && (
              <span
                className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-white bg-brand-lime motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-text-ink">
              Admin Copilot
            </h2>
            <div
              className="truncate text-[11px] text-text-muted"
              aria-live="polite"
            >
              {statusText}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-border-subtle bg-surface-bento/70 px-2.5 py-1 text-[11px] font-semibold text-text-body min-[380px]:inline-flex">
            <Lock className="h-3 w-3 text-surface-forest" aria-hidden="true" />
            Read-only tools
          </span>
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-subtle bg-white px-3 py-1.5 text-xs font-semibold text-text-body transition-colors hover:border-surface-forest/30 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New chat
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface-bento/45 px-4 py-3 sm:px-6">
        <p className="inline-flex min-w-0 items-start gap-1.5 text-[11px] leading-relaxed text-text-body/80 sm:items-center">
          <ShieldCheck
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surface-forest sm:mt-0"
            aria-hidden="true"
          />
          Admin Copilot reads live EduDrop data and cannot change records.
        </p>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-text-muted">
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          History saved
        </span>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-[min(58vh,540px)] min-h-[360px] overflow-y-auto bg-[#FAFBFB] px-3 py-4 sm:px-6 sm:py-5"
        aria-label="Admin Copilot conversation"
      >
        {isLoadingHistory ? (
          <div
            className="flex h-full min-h-[300px] flex-col items-center justify-center gap-2 text-text-muted"
            role="status"
          >
            <Loader2
              className="h-5 w-5 animate-spin text-surface-forest"
              aria-hidden="true"
            />
            <p className="text-xs font-medium">
              Loading your recent admin conversation…
            </p>
          </div>
        ) : !hasMessages ? (
          <div className="flex min-h-[320px] flex-col justify-center gap-6 py-2">
            <div className="flex flex-col items-center text-center">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-forest text-brand-lime shadow-sm"
                aria-hidden="true"
              >
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-balance text-lg font-bold tracking-tight text-text-ink sm:text-xl">
                What should we check across EduDrop?
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-text-muted sm:text-sm">
                Ask for an operations brief grounded in live AI telemetry,
                schools, campus needs, intake drafts, orders, and audit events.
              </p>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-text-ink">
                  Try a starter question
                </h4>
                <span className="text-[11px] text-text-muted">
                  Tap to ask Admin Copilot
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      disabled={isStreaming}
                      onClick={() => ask(item.prompt)}
                      className="group flex h-full flex-col items-start gap-1.5 rounded-2xl border border-border-subtle bg-white p-3.5 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-surface-forest/35 hover:shadow-bento focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-50"
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-surface-forest/10 text-surface-forest transition-colors group-hover:bg-surface-forest group-hover:text-brand-lime">
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <ArrowUpRight
                          className="h-3.5 w-3.5 text-text-muted transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-surface-forest"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="text-xs font-semibold leading-snug text-text-ink">
                        {item.label}
                      </span>
                      <span className="text-[11px] leading-relaxed text-text-muted">
                        {item.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {historyError && (
              <p className="text-center text-[11px] text-amber-700">
                {historyError}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {messages.map((message, index) => (
              <AdminAgentMessage
                key={message.id}
                message={message}
                canRetry={index === messages.length - 1 && !isStreaming}
                onRetry={handleRetry}
                onFeedback={
                  message.role === "assistant" && message.runId
                    ? async (rating) => {
                        const saved = await submitFeedback(
                          message.id,
                          message.runId as string,
                          rating
                        );
                        if (saved) onFeedbackSubmitted?.();
                        return saved;
                      }
                    : undefined
                }
                disabled={isStreaming}
              />
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-border-subtle bg-white px-4 py-3.5 sm:px-6">
        <form
          onSubmit={handleSubmit}
          className="flex items-end gap-2 rounded-2xl border border-border-subtle bg-surface-bento/40 p-2 transition-colors focus-within:border-surface-forest/45 focus-within:ring-2 focus-within:ring-brand-lime/35"
        >
          <label htmlFor="admin-copilot-input" className="sr-only">
            Message Admin Copilot
          </label>
          <textarea
            id="admin-copilot-input"
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={MAX_ADMIN_AI_MESSAGE_LENGTH}
            placeholder={
              isStreaming
                ? "Admin Copilot is replying…"
                : "Ask about AI usage, schools, needs, intake, or orders…"
            }
            className="max-h-[132px] min-h-[40px] flex-1 resize-none appearance-none border-0 bg-transparent px-2 py-2 text-sm leading-relaxed text-text-ink placeholder:text-text-muted focus:border-0 focus:outline-none focus:ring-0"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={stop}
              aria-label="Stop generating response"
              title="Stop generating"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-text-ink text-white transition-colors hover:bg-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="Send message"
              title="Send message"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-forest text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:pointer-events-none disabled:opacity-40"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </form>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-[11px] text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck
              className="h-3.5 w-3.5 shrink-0 text-surface-forest"
              aria-hidden="true"
            />
            Read-only by design — changes happen in admin screens.
          </span>
          <span className="tabular-nums">
            {draft.length > 1800
              ? `${draft.length}/${MAX_ADMIN_AI_MESSAGE_LENGTH}`
              : "Enter to send · Shift+Enter for new line"}
          </span>
        </div>
      </div>
    </section>
  );
}

export default AdminCopilotWorkspace;
