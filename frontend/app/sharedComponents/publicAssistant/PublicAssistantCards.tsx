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
import Image from "next/image";
import Link from "next/link";
import type {
  PublicAssistantCard,
  PublicAssistantCardKind,
} from "@/app/types/publicAssistant";
import { handleBuildImage } from "@/app/utility/handleBuildImage";
import { formatUsd } from "@/app/utility/orderStage";
import { cn } from "@/lib/utils";

const KIND_META: Record<
  PublicAssistantCardKind,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  school: { label: "Partner school", icon: School },
  product: { label: "Catalog product", icon: Package },
  need: { label: "Campus need", icon: Droplets },
};

const FALLBACK_IMAGES: Record<PublicAssistantCardKind, string> = {
  school: "/placeholder90.webp",
  product: "/products/edudrop-bottle.webp",
  need: "/products/edudrop-bottle.webp",
};

const SHORT_HREF_LABELS: Record<PublicAssistantCardKind, string> = {
  school: "View school",
  product: "View product",
  need: "View need",
};

const PRIORITY_STYLES: Record<
  NonNullable<PublicAssistantCard["priority"]>,
  string
> = {
  high: "border-red-200 bg-red-50 text-red-700",
  medium: "border-amber-200 bg-amber-50 text-amber-800",
  low: "border-border-subtle bg-surface-bento text-text-body",
};

function PublicAssistantCardItem({ card }: { card: PublicAssistantCard }) {
  const kind = KIND_META[card.kind] || KIND_META.product;
  const KindIcon = kind.icon;
  const imageSrc = handleBuildImage(card.imageUrl, FALLBACK_IMAGES[card.kind]);
  const progress = card.progress;
  const percent =
    progress && Number.isFinite(progress.percent)
      ? Math.min(100, Math.max(0, progress.percent))
      : 0;
  const safeHref =
    card.href.startsWith("/") && !card.href.startsWith("//")
      ? card.href
      : "/products";

  const subtitleIcon =
    card.kind === "need" ? (
      <MapPin
        className="mt-0.5 h-3 w-3 shrink-0 text-surface-forest"
        aria-hidden="true"
      />
    ) : card.kind === "school" ? (
      <GraduationCap
        className="mt-0.5 h-3 w-3 shrink-0 text-surface-forest"
        aria-hidden="true"
      />
    ) : null;

  return (
    <article className="min-w-0 rounded-xl border border-border-subtle bg-white p-2.5 shadow-xs sm:p-3">
      <div className="flex items-start gap-2.5">
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border-subtle bg-surface-bento/70 sm:h-14 sm:w-14">
          <Image
            src={imageSrc}
            alt={card.title}
            fill
            sizes="56px"
            className="object-contain p-1.5"
          />
          <span
            className={cn(
              "absolute left-0.5 top-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full shadow-sm",
              card.kind === "school"
                ? "bg-surface-forest text-brand-lime"
                : card.kind === "need"
                  ? "bg-brand-lime text-surface-forest"
                  : "bg-white text-surface-forest ring-1 ring-border-subtle"
            )}
            aria-hidden="true"
          >
            <KindIcon className="h-2.5 w-2.5" />
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1">
            <span className="inline-flex max-w-full items-center whitespace-normal break-words rounded-full border border-surface-forest/15 bg-surface-forest/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase leading-tight tracking-wide text-surface-forest">
              {card.category || kind.label}
            </span>
            {card.kind === "need" && card.priority && (
              <span
                className={cn(
                  "inline-flex max-w-full items-center whitespace-normal break-words rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize leading-tight",
                  PRIORITY_STYLES[card.priority]
                )}
              >
                {card.priority} priority
              </span>
            )}
          </div>

          <h3 className="mt-1 break-words text-[13px] font-bold leading-snug text-text-ink">
            {card.title}
          </h3>
          <p className="mt-0.5 flex items-start gap-1 break-words text-[11px] font-medium leading-snug text-text-muted">
            {subtitleIcon}
            <span className="min-w-0">{card.subtitle}</span>
          </p>
        </div>
      </div>

      <p className="mt-2 break-words text-[11px] leading-relaxed text-text-body">
        <span className="font-semibold text-text-ink">Why: </span>
        {card.reason}
      </p>

      {progress && (
        <div className="mt-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] text-text-muted">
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
            aria-label={`${card.title} funding progress`}
          >
            <div
              className="h-full rounded-full bg-surface-forest transition-all duration-500"
              style={{ width: `${Math.max(percent, 3)}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle/75 pt-2.5">
        <div className="min-w-0 flex-1 text-[10px] leading-relaxed text-text-muted">
          {card.kind === "need" && card.priceLabel && (
            <div className="break-words">
              <span className="font-semibold text-text-ink">
                {card.priceLabel}
              </span>
              {typeof card.price === "number" && (
                <> · {formatUsd(card.price)} est. to complete</>
              )}
            </div>
          )}
          {card.kind === "product" && card.priceLabel && (
            <div className="font-semibold text-text-ink">{card.priceLabel}</div>
          )}
          {card.kind === "school" &&
            card.badges &&
            card.badges.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {card.badges.slice(0, 3).map((badge) => (
                  <span
                    key={badge}
                    className="inline-flex items-center rounded-full bg-surface-bento px-1.5 py-0.5 font-medium text-text-body"
                  >
                    {badge}
                  </span>
                ))}
              </div>
            )}
        </div>

        <Link
          href={safeHref}
          className="inline-flex shrink-0 items-center justify-center gap-1 rounded-full bg-surface-forest px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-surface-forest-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:ring-offset-1"
        >
          <span className="sm:hidden">{SHORT_HREF_LABELS[card.kind]}</span>
          <span className="hidden sm:inline">
            {card.hrefLabel || SHORT_HREF_LABELS[card.kind]}
          </span>
          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function PublicAssistantCards({
  cards,
}: {
  cards: PublicAssistantCard[];
}) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  const visible = cards.slice(0, 4);

  return (
    <section
      className="mt-2 min-w-0 rounded-2xl border border-border-subtle bg-surface-bento/45 p-2 sm:p-2.5"
      aria-label="Verified EduDrop recommendations"
    >
      <div className="flex items-start gap-2 px-0.5">
        <span
          className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand-lime/30 text-surface-forest"
          aria-hidden="true"
        >
          <Sparkles className="h-3 w-3" />
        </span>
        <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.1em] text-text-muted">
          Verified from live EduDrop data
        </p>
      </div>

      <div className="mt-2 grid grid-cols-1 gap-2">
        {visible.map((card) => (
          <PublicAssistantCardItem key={card.id} card={card} />
        ))}
      </div>
    </section>
  );
}

export default PublicAssistantCards;
