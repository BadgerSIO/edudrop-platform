"use client";

import React from "react";
import {
  Activity,
  ArrowUpRight,
  ClipboardList,
  Droplets,
  School,
  ShoppingBag,
} from "lucide-react";
import type {
  AdminInsightArtifact,
  AdminInsightItem,
  AdminInsightKind,
} from "@/app/types/ai";
import Link from "next/link";

interface AdminInsightCardsProps {
  artifact: AdminInsightArtifact;
}

const KIND_META: Record<
  AdminInsightKind,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }
> = {
  school: {
    label: "School",
    icon: School,
    accentClass: "bg-surface-forest/10 text-surface-forest",
  },
  need: {
    label: "Campus need",
    icon: Droplets,
    accentClass: "bg-sky-50 text-sky-700",
  },
  intake: {
    label: "Intake draft",
    icon: ClipboardList,
    accentClass: "bg-amber-50 text-amber-800",
  },
  order: {
    label: "Order",
    icon: ShoppingBag,
    accentClass: "bg-surface-forest/10 text-surface-forest",
  },
  run: {
    label: "AI run",
    icon: Activity,
    accentClass: "bg-violet-50 text-violet-700",
  },
};

function InsightCard({ item }: { item: AdminInsightItem }) {
  const meta = KIND_META[item.kind] || KIND_META.school;
  const Icon = meta.icon;
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-border-subtle bg-white p-3.5 shadow-xs transition-all duration-200 hover:border-surface-forest/25 hover:shadow-bento">
      <div className="flex items-start justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.accentClass}`}
        >
          <Icon className="h-3 w-3" aria-hidden="true" />
          {meta.label}
        </span>
        {item.href && (
          <Link
            href={item.href}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[10px] font-semibold text-surface-forest transition-colors hover:bg-surface-forest/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
          >
            {item.hrefLabel || "Open"}
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        )}
      </div>

      <h4 className="mt-2 break-words text-sm font-bold leading-snug text-text-ink">
        {item.title}
      </h4>
      {item.subtitle && (
        <p className="mt-0.5 break-words text-[11px] text-text-body/70">
          {item.subtitle}
        </p>
      )}
      {item.reason && (
        <p className="mt-1.5 break-words text-xs leading-relaxed text-text-body">
          {item.reason}
        </p>
      )}
      {Array.isArray(item.badges) && item.badges.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {item.badges.slice(0, 5).map((badge, index) => (
            <span
              key={`${item.id}-badge-${index}`}
              className="inline-flex max-w-full break-words rounded-full border border-border-subtle bg-surface-bento/70 px-2 py-0.5 text-[10px] font-medium text-text-body"
            >
              {badge}
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

export function AdminInsightCards({ artifact }: AdminInsightCardsProps) {
  if (!artifact) return null;
  const items = Array.isArray(artifact.items) ? artifact.items : [];
  if (items.length === 0) return null;

  return (
    <div className="mt-3 min-w-0">
      {artifact.intro && (
        <p className="text-xs font-semibold leading-relaxed text-text-ink">
          {artifact.intro}
        </p>
      )}
      <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {items.map((item) => (
          <InsightCard key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}

export default AdminInsightCards;
