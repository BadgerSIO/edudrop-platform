"use client";

import React, { useCallback } from "react";
import {
  Activity,
  ClipboardList,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import SectionEyebrow from "@/app/sharedComponents/ui/SectionEyebrow";
import { useAdminAiOps } from "@/app/hooks/useAdminAiOps";
import AdminOpsOverview from "./AdminOpsOverview";
import AdminPublicAssistantOps from "./AdminPublicAssistantOps";
import AdminCopilotWorkspace from "./AdminCopilotWorkspace";

const WORKFLOW_STEPS = [
  {
    title: "Inspect live telemetry",
    description: "Run volume, success rate, latency, tokens, and feedback.",
  },
  {
    title: "Review exceptions",
    description: "Failed runs, intake drafts, and the latest audit trail.",
  },
  {
    title: "Ask for an ops brief",
    description: "Admin Copilot calls read-only tools on live platform data.",
  },
  {
    title: "Open verified records",
    description: "Insight cards link to exact schools, needs, orders, or runs.",
  },
];

const FEATURE_PILLS = [
  { label: "Run & token telemetry", icon: Activity },
  { label: "Intake oversight", icon: ClipboardList },
  { label: "Feedback & audit trail", icon: ShieldCheck },
  { label: "Read-only Admin Copilot", icon: Lock },
];

export function AdminAiOpsWorkspace() {
  const { range, setRange, overview, isLoading, error, refresh } =
    useAdminAiOps();

  const handleRunCompleted = useCallback(() => {
    void refresh();
  }, [refresh]);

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
                AI Ops
                <span className="hidden min-[360px]:inline">
                  {" "}
                  · Admin control room
                </span>
              </span>
            </SectionEyebrow>

            <h1 className="mt-4 text-balance text-[1.35rem] font-bold leading-[1.2] tracking-tight text-white sm:text-3xl sm:leading-tight lg:text-[2.15rem] lg:leading-[1.12]">
              Operate every AI workflow from one control room.
            </h1>
            <p className="mt-3 max-w-xl text-xs leading-relaxed text-on-forest-muted sm:text-base">
              Monitor Copilot and Intake Agent runs, review feedback and audit
              trails, and ask the Admin Copilot for platform oversight —
              read-only by design.
            </p>

            <ul
              className="mt-5 flex flex-wrap gap-2"
              aria-label="AI Ops capabilities"
            >
              {FEATURE_PILLS.map((pill) => {
                const Icon = pill.icon;
                return (
                  <li
                    key={pill.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-on-forest backdrop-blur-sm"
                  >
                    <Icon
                      className="h-3 w-3 shrink-0 text-brand-lime"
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
                How AI Ops works
              </p>
              <ol className="mt-3 space-y-2.5">
                {WORKFLOW_STEPS.map((step, index) => (
                  <li
                    key={step.title}
                    className="flex items-start gap-2.5 text-xs"
                  >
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

      <AdminOpsOverview
        overview={overview}
        isLoading={isLoading}
        error={error}
        range={range}
        onRangeChange={setRange}
        onRefresh={() => {
          void refresh();
        }}
      />

      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-text-ink">
            Public Assistant
          </h2>
          <p className="mt-0.5 text-[11px] text-text-body/70">
            Anonymous storefront guide — usage, feedback, top questions, and
            daily spend cap
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-subtle bg-white px-2.5 py-1 text-[11px] font-semibold text-text-body">
          <Sparkles className="h-3 w-3 text-surface-forest" aria-hidden="true" />
          Public widget
        </span>
      </div>

      <AdminPublicAssistantOps />

      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-text-ink">
            Admin Copilot
          </h2>
          <p className="mt-0.5 text-[11px] text-text-body/70">
            Ask for an operations brief grounded in live platform data
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-subtle bg-white px-2.5 py-1 text-[11px] font-semibold text-text-body">
          <Lock className="h-3 w-3 text-surface-forest" aria-hidden="true" />
          Admin only
        </span>
      </div>

      <AdminCopilotWorkspace
        onRunCompleted={handleRunCompleted}
        onFeedbackSubmitted={handleRunCompleted}
      />
    </div>
  );
}

export default AdminAiOpsWorkspace;
