"use client";

import React from "react";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

const INLINE_PATTERN_SOURCE =
  "\\[([^\\]]+)\\]\\(([^)]+)\\)|\\*\\*([^*]+)\\*\\*|`([^`]+)`|(https?:\\/\\/[^\\s<>()]+)|(\\/(?:products|schools|contact)(?:\\/[A-Za-z0-9._~-]+)*)";

function linkClassName(): string {
  return "inline-flex items-baseline gap-0.5 break-words font-semibold text-surface-forest underline decoration-surface-forest/30 underline-offset-2 transition-colors hover:decoration-surface-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime rounded-sm";
}

function safeInternalHref(raw: string): string | null {
  const href = raw.trim();
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  if (href.includes("\\") || /\s/.test(href)) return null;
  return href;
}

function splitTrailingPunctuation(value: string): [string, string] {
  const match = /[.,;:!?]+$/.exec(value);
  if (!match || match.index === undefined) return [value, ""];
  return [value.slice(0, match.index), match[0]];
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const regex = new RegExp(INLINE_PATTERN_SOURCE, "g");
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let nodeIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-text-${nodeIndex++}`}>
          {text.slice(lastIndex, match.index)}
        </React.Fragment>
      );
    }

    const [
      full,
      linkLabel,
      linkHref,
      boldText,
      codeText,
      rawUrl,
      barePath,
    ] = match;

    if (linkLabel !== undefined && linkHref !== undefined) {
      const href = safeInternalHref(linkHref);
      if (href) {
        nodes.push(
          <Link
            key={`${keyPrefix}-link-${nodeIndex++}`}
            href={href}
            className={linkClassName()}
          >
            <span>{linkLabel}</span>
            <ArrowUpRight
              className="inline h-3 w-3 shrink-0 align-baseline"
              aria-hidden="true"
            />
          </Link>
        );
      } else {
        // External and non-internal links are rendered as plain text only.
        nodes.push(
          <React.Fragment key={`${keyPrefix}-extlabel-${nodeIndex++}`}>
            {linkLabel}
          </React.Fragment>
        );
      }
    } else if (boldText !== undefined) {
      nodes.push(
        <strong
          key={`${keyPrefix}-bold-${nodeIndex++}`}
          className="font-semibold text-text-ink"
        >
          {boldText}
        </strong>
      );
    } else if (codeText !== undefined) {
      nodes.push(
        <code
          key={`${keyPrefix}-code-${nodeIndex++}`}
          className="break-words rounded bg-surface-bento px-1 py-0.5 font-mono text-[11px] text-text-ink"
        >
          {codeText}
        </code>
      );
    } else if (rawUrl !== undefined) {
      const [clean, trailing] = splitTrailingPunctuation(rawUrl);
      nodes.push(
        <React.Fragment key={`${keyPrefix}-url-${nodeIndex++}`}>
          <span className="break-all">{clean}</span>
          {trailing}
        </React.Fragment>
      );
    } else if (barePath !== undefined) {
      const [cleanPath, trailing] = splitTrailingPunctuation(barePath);
      const href = safeInternalHref(cleanPath);
      if (href) {
        nodes.push(
          <Link
            key={`${keyPrefix}-path-${nodeIndex++}`}
            href={href}
            className={linkClassName()}
          >
            {cleanPath}
          </Link>
        );
      } else {
        nodes.push(
          <React.Fragment key={`${keyPrefix}-path-text-${nodeIndex++}`}>
            {cleanPath}
          </React.Fragment>
        );
      }
      if (trailing) {
        nodes.push(
          <React.Fragment key={`${keyPrefix}-path-trail-${nodeIndex++}`}>
            {trailing}
          </React.Fragment>
        );
      }
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-text-end-${nodeIndex++}`}>
        {text.slice(lastIndex)}
      </React.Fragment>
    );
  }

  return nodes;
}

export function PublicAssistantMessageBody({
  content,
}: {
  content: string;
}) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  const bulletBuffer: string[] = [];

  const flushBullets = (key: string) => {
    if (bulletBuffer.length === 0) return;
    blocks.push(
      <ul key={key} className="my-1.5 space-y-1 pl-0.5">
        {bulletBuffer.map((item, index) => (
          <li key={index} className="flex gap-2">
            <span
              className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-surface-forest"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              {renderInline(item, `${key}-${index}`)}
            </span>
          </li>
        ))}
      </ul>
    );
    bulletBuffer.length = 0;
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    const bulletMatch = /^[-*•]\s+(.*)$/.exec(line);
    if (bulletMatch) {
      bulletBuffer.push(bulletMatch[1]);
      return;
    }

    flushBullets(`public-chat-bullets-${index}`);
    if (!line) return;

    const headingMatch = /^#{1,4}\s+(.*)$/.exec(line);
    if (headingMatch) {
      blocks.push(
        <p
          key={`line-${index}`}
          className={blocks.length > 0 ? "mt-2 font-semibold text-text-ink" : "font-semibold text-text-ink"}
        >
          {renderInline(headingMatch[1], `heading-${index}`)}
        </p>
      );
      return;
    }

    const numberedMatch = /^(\d+)[.)]\s+(.*)$/.exec(line);
    if (numberedMatch) {
      blocks.push(
        <p
          key={`line-${index}`}
          className={blocks.length > 0 ? "mt-1.5 flex gap-2" : "flex gap-2"}
        >
          <span className="shrink-0 font-semibold text-surface-forest">
            {numberedMatch[1]}.
          </span>
          <span className="min-w-0 flex-1">
            {renderInline(numberedMatch[2], `numbered-${index}`)}
          </span>
        </p>
      );
      return;
    }

    blocks.push(
      <p key={`line-${index}`} className={blocks.length > 0 ? "mt-2" : ""}>
        {renderInline(line, `line-${index}`)}
      </p>
    );
  });

  flushBullets("public-chat-bullets-end");

  return <>{blocks}</>;
}

export default PublicAssistantMessageBody;
