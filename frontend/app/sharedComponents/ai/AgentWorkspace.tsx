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
  ArrowUp,
  Compass,
  HeartHandshake,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  ShieldCheck,
  Sparkles,
  Square,
  Wrench,
} from "lucide-react";
import {
  MAX_AI_MESSAGE_LENGTH,
  useAgentStream,
} from "@/app/hooks/useAgentStream";
import type { AiRunMode } from "@/app/types/ai";
import SectionEyebrow from "@/app/sharedComponents/ui/SectionEyebrow";
import AgentMessage from "./AgentMessage";
import StarterPrompts from "./StarterPrompts";
import { cn } from "@/lib/utils";

const MODES: Array<{
  value: AiRunMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: "donor_search", label: "Find needs", icon: Compass },
  { value: "donor_impact", label: "My impact", icon: HeartHandshake },
];

const WORKFLOW_STEPS = [
  {
    title: "Understands your goal",
    description: "Picks the right donor tools for the question.",
  },
  {
    title: "Searches live EduDrop data",
    description: "Schools, campus needs, catalog prices, your impact.",
  },
  {
    title: "Verifies before recommending",
    description: "Cards are resolved server-side from the database.",
  },
  {
    title: "Learns from your rating",
    description: "Thumbs up or down is saved with the run.",
  },
];

const FEATURE_PILLS = [
  { label: "Live tool calls", icon: Wrench },
  { label: "Verified catalog data", icon: ShieldCheck },
  { label: "Saved chat history", icon: MessageSquare },
  { label: "Private to your account", icon: Lock },
];

export function AgentWorkspace() {
  const {
    messages,
    mode,
    setMode,
    isLoadingHistory,
    historyError,
    isStreaming,
    sendMessage,
    stop,
    retryLast,
    startNewChat,
    submitFeedback,
  } = useAgentStream();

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
      void sendMessage(trimmed);
    },
    [isStreaming, sendMessage]
  );

  const handleSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isStreaming) return;
    setDraft("");
    ask(trimmed);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const handleRetry = useCallback(() => {
    if (isStreaming) return;
    autoScrollRef.current = true;
    retryLast();
  }, [isStreaming, retryLast]);

  const handleNewChat = useCallback(() => {
    startNewChat();
    setDraft("");
    autoScrollRef.current = true;
    textareaRef.current?.focus();
  }, [startNewChat]);

  const hasMessages = messages.length > 0;
  const statusText = isStreaming
    ? "Researching live EduDrop data…"
    : hasMessages
      ? "Conversation saved to your account"
      : "Ready when you are";

  return (
    <div className="-mx-4 space-y-6 sm:mx-0">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-surface-forest p-4 text-on-forest shadow-bento sm:p-7 lg:p-8">
        <div
          className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full border border-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full border border-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 right-40 h-48 w-48 rounded-full bg-brand-lime/[0.08]"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0 max-w-2xl">
            <SectionEyebrow
              variant="dark"
              className="max-w-full whitespace-nowrap px-3 py-1 text-[10px] sm:px-4 sm:py-1.5 sm:text-xs"
            >
              <Sparkles
                className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5"
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">
                <span className="hidden min-[360px]:inline">EduDrop </span>
                Copilot · Beta
              </span>
            </SectionEyebrow>

            <h1 className="mt-4 text-balance text-[1.375rem] font-bold leading-[1.2] tracking-tight text-white sm:text-3xl sm:leading-tight lg:text-[2.15rem] lg:leading-[1.12]">
              Find the campus need where your giving goes furthest.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-on-forest-muted sm:text-base">
              A role-aware AI assistant grounded in live campus needs, catalog
              prices, and your own verified impact — with every tool step
              visible while it works.
            </p>

            <ul className="mt-5 flex flex-wrap gap-2" aria-label="Copilot capabilities">
              {FEATURE_PILLS.map((pill) => {
                const Icon = pill.icon;
                return (
                  <li
                    key={pill.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-on-forest backdrop-blur-sm"
                  >
                    <Icon
                      className="h-3 w-3 text-brand-lime"
                      aria-hidden="true"
                    />
                    {pill.label}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="hidden shrink-0 xl:block">
            <div className="w-[264px] rounded-2xl border border-white/15 bg-white/[0.07] p-4 backdrop-blur-sm">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-on-forest-muted">
                How Copilot answers
              </p>
              <ol className="mt-3 space-y-2.5">
                {WORKFLOW_STEPS.map((step, index) => (
                  <li key={step.title} className="flex items-start gap-2.5 text-xs">
                    <span
                      className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-lime text-[10px] font-bold text-surface-forest"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold leading-snug text-white">
                        {step.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-on-forest-muted">
                        {step.description}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Workspace */}
      <section className="overflow-hidden rounded-3xl border border-border-subtle bg-white shadow-bento">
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
                <span className="min-[400px]:hidden">Copilot</span>
                <span className="hidden min-[400px]:inline">
                  Copilot workspace
                </span>
              </h2>
              <div
                className="truncate text-[11px] text-text-muted"
                aria-live="polite"
              >
                {statusText}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-subtle bg-white px-3 py-1.5 text-xs font-semibold text-text-body transition-colors hover:border-surface-forest/30 hover:text-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New chat
          </button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border-subtle bg-surface-bento/45 px-4 py-3 sm:px-6">
          <div
            role="group"
            aria-label="Copilot mode"
            className="grid w-full grid-cols-2 rounded-full border border-border-subtle bg-white p-1 shadow-xs min-[380px]:inline-flex min-[380px]:w-auto"
          >
            {MODES.map((item) => {
              const Icon = item.icon;
              const active = mode === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(item.value)}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime sm:px-3",
                    active
                      ? "bg-surface-forest text-white shadow-sm"
                      : "text-text-body hover:bg-surface-bento hover:text-text-ink"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-[380px]:hidden">
                    {item.value === "donor_search" ? "Needs" : "Impact"}
                  </span>
                  <span className="hidden min-[380px]:inline">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="hidden items-center gap-1.5 text-[11px] text-text-muted sm:inline-flex">
            <Lock
              className="h-3.5 w-3.5 text-surface-forest"
              aria-hidden="true"
            />
            Scoped to your donor account
          </p>
        </div>

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="h-[min(60vh,580px)] min-h-[380px] overflow-y-auto bg-[#FAFBFB] px-3 py-4 sm:px-6 sm:py-5"
          aria-label="Copilot conversation"
        >
          {isLoadingHistory ? (
            <div
              className="flex h-full min-h-[320px] flex-col items-center justify-center gap-2 text-text-muted"
              role="status"
            >
              <Loader2
                className="h-5 w-5 animate-spin text-surface-forest"
                aria-hidden="true"
              />
              <p className="text-xs font-medium">
                Loading your recent conversation…
              </p>
            </div>
          ) : !hasMessages ? (
            <div className="flex min-h-[340px] flex-col justify-center gap-6 py-2">
              <div className="flex flex-col items-center text-center">
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-forest text-brand-lime shadow-sm"
                  aria-hidden="true"
                >
                  <Sparkles className="h-5 w-5" />
                </div>
                <h2 className="mt-3 text-balance text-lg font-bold tracking-tight text-text-ink sm:text-xl">
                  Where should your next sponsorship go?
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-text-muted sm:text-sm">
                  Ask about schools, urgent campus needs, hydration supplies, or
                  your own verified giving. Copilot researches with live tools
                  and shows its work.
                </p>
              </div>

              <StarterPrompts
                mode={mode}
                onSelect={ask}
                disabled={isStreaming}
              />

              {historyError && (
                <p className="text-center text-[11px] text-amber-700">
                  {historyError}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {messages.map((message, index) => (
                <AgentMessage
                  key={message.id}
                  message={message}
                  canRetry={index === messages.length - 1 && !isStreaming}
                  onRetry={handleRetry}
                  onFeedback={
                    message.role === "assistant" && message.runId
                      ? (rating) =>
                          submitFeedback(message.id, message.runId as string, rating)
                      : undefined
                  }
                  disabled={isStreaming}
                />
              ))}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="border-t border-border-subtle bg-white px-4 py-3.5 sm:px-6">
          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 rounded-2xl border border-border-subtle bg-surface-bento/40 p-2 transition-colors focus-within:border-surface-forest/45 focus-within:ring-2 focus-within:ring-brand-lime/35"
          >
            <label htmlFor="copilot-input" className="sr-only">
              Message EduDrop Copilot
            </label>
            <textarea
              id="copilot-input"
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              maxLength={MAX_AI_MESSAGE_LENGTH}
              placeholder={
                isStreaming
                  ? "Copilot is replying…"
                  : mode === "donor_impact"
                    ? "Ask about your giving impact…"
                    : "Ask where to give next…"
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
                <Square
                  className="h-3.5 w-3.5 fill-current"
                  aria-hidden="true"
                />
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
              Recommendations are resolved from live EduDrop data.
            </span>
            <span className="tabular-nums">
              {draft.length > 1800
                ? `${draft.length}/${MAX_AI_MESSAGE_LENGTH}`
                : "Enter to send · Shift+Enter for new line"}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default AgentWorkspace;
