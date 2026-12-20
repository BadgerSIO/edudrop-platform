"use client";

import React from "react";
import {
  ArrowUpRight,
  Droplets,
  GraduationCap,
  MapPin,
  Package,
  School,
  Sparkles,
} from "lucide-react";
import type {
  RecommendationArtifact,
  RecommendationItem,
} from "@/app/types/ai";
import { handleBuildImage } from "@/app/utility/handleBuildImage";
import { formatUsd } from "@/app/utility/orderStage";
import { cn } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";

interface RecommendationCardsProps {
  artifact: RecommendationArtifact;
}

const KINDS: Record<
  RecommendationItem["kind"],
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  school: { label: "Partner school", icon: School },
  product: { label: "Catalog product", icon: Package },
  need: { label: "Campus need", icon: Droplets },
};

const SHORT_HREF_LABELS: Record<RecommendationItem["kind"], string> = {
  school: "View school",
  product: "View product",
  need: "View need",
};

const FALLBACK_IMAGES: Record<RecommendationItem["kind"], string> = {
  school: "/placeholder90.webp",
  product: "/products/edudrop-bottle.webp",
  need: "/products/edudrop-bottle.webp",
};

const PRIORITY_STYLES: Record<
  NonNullable<RecommendationItem["priority"]>,
  string
> = {
  high: "border-red-200 bg-red-50 text-red-700",
  medium: "border-amber-200 bg-amber-50 text-amber-800",
  low: "border-border-subtle bg-surface-bento text-text-body",
};

function RecommendationCard({ item }: { item: RecommendationItem }) {
  const kind = KINDS[item.kind] || KINDS.product;
  const KindIcon = kind.icon;
  const imageSrc = handleBuildImage(item.imageUrl, FALLBACK_IMAGES[item.kind]);
  const progress = item.progress;
  const percent =
    progress && Number.isFinite(progress.percent)
      ? Math.min(100, Math.max(0, progress.percent))
      : 0;

  const subtitleIcon =
    item.kind === "need" ? (
      <MapPin
        className="mt-0.5 h-3 w-3 shrink-0 text-surface-forest"
        aria-hidden="true"
      />
    ) : item.kind === "school" ? (
      <GraduationCap
        className="mt-0.5 h-3 w-3 shrink-0 text-surface-forest"
        aria-hidden="true"
      />
    ) : null;

  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-border-subtle bg-white p-2.5 shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-surface-forest/30 hover:shadow-bento sm:p-3.5">
      <div className="flex items-start gap-2.5 sm:gap-3">
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border-subtle bg-surface-bento/70 sm:h-[68px] sm:w-[68px]">
          <Image
            src={imageSrc}
            alt={item.title}
            fill
            sizes="68px"
            className="object-contain p-1.5"
          />
          <span
            className={cn(
              "absolute left-1 top-1 inline-flex h-4 w-4 items-center justify-center rounded-full shadow-sm sm:h-5 sm:w-5",
              item.kind === "school"
                ? "bg-surface-forest text-brand-lime"
                : item.kind === "need"
                  ? "bg-brand-lime text-surface-forest"
                  : "bg-white text-surface-forest ring-1 ring-border-subtle"
            )}
            aria-hidden="true"
          >
            <KindIcon className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex max-w-full items-center gap-1 whitespace-normal break-words rounded-full border border-surface-forest/15 bg-surface-forest/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase leading-tight tracking-wide text-surface-forest">
              {item.category || kind.label}
            </span>
            {item.kind === "need" && item.priority && (
              <span
                className={cn(
                  "inline-flex max-w-full items-center whitespace-normal break-words rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize leading-tight",
                  PRIORITY_STYLES[item.priority]
                )}
              >
                {item.priority} priority
              </span>
            )}
          </div>

          <h3 className="mt-1.5 hidden break-words text-sm font-bold leading-snug text-text-ink sm:block">
            {item.title}
          </h3>
          <p className="mt-0.5 hidden items-start gap-1 break-words text-[11px] font-medium leading-relaxed text-text-muted sm:flex">
            {subtitleIcon}
            <span className="min-w-0">{item.subtitle}</span>
          </p>
        </div>
      </div>

      {/* Full-width title block on narrow screens keeps text readable at 320px */}
      <div className="mt-2.5 sm:hidden">
        <h3 className="break-words text-sm font-bold leading-snug text-text-ink">
          {item.title}
        </h3>
        <p className="mt-0.5 flex items-start gap-1 break-words text-[11px] font-medium leading-relaxed text-text-muted">
          {subtitleIcon}
          <span className="min-w-0">{item.subtitle}</span>
        </p>
      </div>

      <p className="mt-2.5 break-words text-xs leading-relaxed text-text-body">
        <span className="font-semibold text-text-ink">Why: </span>
        {item.reason}
      </p>

      {progress && (
        <div className="mt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-text-muted">
            <span>
              <span className="font-semibold text-text-ink">
                {progress.fulfilledQuantity}
              </span>{" "}
              of {progress.targetQuantity} funded
            </span>
            <span className="font-semibold text-surface-forest">
              {progress.remainingQuantity} still needed
            </span>
          </div>
          <div
            className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-bento"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={`${item.title} at ${item.subtitle} funding progress`}
          >
            <div
              className="h-full rounded-full bg-surface-forest transition-all duration-500"
              style={{ width: `${Math.max(percent, 3)}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2 border-t border-border-subtle/75 pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 text-[11px] leading-relaxed text-text-muted">
          {item.kind === "need" && item.priceLabel && (
            <div className="break-words">
              <span className="font-semibold text-text-ink">
                {item.priceLabel}
              </span>
              {typeof item.estimatedCost === "number" && (
                <> · {formatUsd(item.estimatedCost)} est. to complete</>
              )}
            </div>
          )}

          {item.kind === "product" && item.priceLabel && (
            <div className="font-semibold text-text-ink">{item.priceLabel}</div>
          )}

          {item.kind === "school" && item.badges && item.badges.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {item.badges.map((badge) => (
                <span
                  key={badge}
                  className="inline-flex items-center rounded-full bg-surface-bento px-2 py-0.5 font-medium text-text-body"
                >
                  {badge}
                </span>
              ))}
            </div>
          )}
        </div>

        <Link
          href={item.href}
          className="inline-flex w-full shrink-0 items-center justify-center gap-1 rounded-full bg-surface-forest px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:ring-offset-1 sm:w-auto sm:px-3"
        >
          <span className="sm:hidden">{SHORT_HREF_LABELS[item.kind]}</span>
          <span className="hidden sm:inline">{item.hrefLabel}</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function RecommendationCards({ artifact }: RecommendationCardsProps) {
  if (
    !artifact ||
    !Array.isArray(artifact.items) ||
    artifact.items.length === 0
  ) {
    return null;
  }

  return (
    <section
      className="mt-2 min-w-0 rounded-2xl border border-border-subtle bg-surface-bento/45 p-2 sm:p-4"
      aria-label="Verified recommendations"
    >
      <div className="flex min-w-0 items-start gap-2">
        <span
          className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-brand-lime/30 text-surface-forest"
          aria-hidden="true"
        >
          <Sparkles className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] text-text-muted">
            Verified from live EduDrop data
          </p>
          {artifact.intro && (
            <p className="mt-0.5 break-words text-xs font-medium leading-relaxed text-text-ink">
              {artifact.intro}
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
        {artifact.items.map((item) => (
          <RecommendationCard key={item.id} item={item} />
        ))}
      </div>
    </section>
  );
}

export default RecommendationCards;
