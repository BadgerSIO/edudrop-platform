import { SiteContent } from "../cms/cms.model";

export interface PublicChatKnowledgeEntry {
  title: string;
  text: string;
  source: string;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "how",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "can",
  "does",
  "did",
  "are",
  "is",
  "was",
  "were",
  "you",
  "your",
  "i",
  "my",
  "me",
  "we",
  "our",
  "to",
  "of",
  "in",
  "on",
  "at",
  "it",
  "this",
  "that",
  "a",
  "an",
  "do",
  "about",
  "from",
  "be",
  "should",
  "could",
  "would",
]);

/**
 * Curated public FAQ + policy knowledge. Mirrors the storefront's visible FAQ
 * and shipping/sponsorship copy. Keep this in sync with ContactFAQ.tsx and the
 * public CMS pages when those change.
 */
export const CURATED_PUBLIC_FAQ: PublicChatKnowledgeEntry[] = [
  {
    title: "How do I message a specific school bursar?",
    text: "Open a partner school page under Schools and submit the form at the bottom of that page. Messages go directly to that school's bursar dashboard inbox. For general questions, use the form on the Contact page (/contact).",
    source: "faq",
  },
  {
    title: "How do I track a supply delivery?",
    text: "Sign in to your Donor Dashboard and open My Orders. Each order lists its current delivery status and updates as the sponsorship moves through the fulfillment stages.",
    source: "faq",
  },
  {
    title: "How can a school join EduDrop?",
    text: "Use the Contact page (/contact) and select School & Bursar Onboarding. Include the school name, city, and principal or bursar contact details so the team can review the school.",
    source: "faq",
  },
  {
    title: "How do bulk or corporate matching orders work?",
    text: "Use the Contact page (/contact) and select Bulk & Corporate Giving. Share your target campus and intended supply volume, and the EduDrop operations team will coordinate delivery details with you.",
    source: "faq",
  },
  {
    title: "How are sponsored funds allocated?",
    text: "100% of sponsored item totals convert into physical supplies delivered directly to the selected partner school's bursar. There is no cash payout to the school.",
    source: "faq",
  },
  {
    title: "How does sponsorship work?",
    text: "Choose a verified partner school, review its active classroom needs, pick the exact items and quantities to sponsor, and complete a one-time or monthly sponsorship. EduDrop consolidates community sponsorships and delivers supplies directly to the school bursar with confirmation.",
    source: "policy",
  },
  {
    title: "What payment and checkout options are available?",
    text: "Sponsorship checkout supports one-time and monthly giving. This EduDrop showcase uses a self-contained sandbox checkout with no external payment gateway, and sponsors can download formatted PDF invoices from their transaction records.",
    source: "policy",
  },
  {
    title: "Can the assistant place, change, or cancel a sponsorship?",
    text: "No. The EduDrop Assistant is read-only. It can explain verified schools, catalog products, campus needs, and public policies, but it cannot donate, place or edit orders, cancel sponsorships, or change account details. Use the product or school pages to sponsor and your role dashboard to manage orders.",
    source: "policy",
  },
  {
    title: "What data can the assistant access?",
    text: "Only public EduDrop information: active catalog products, verified partner schools, published campus needs, CMS site content, and this FAQ. It does not access donor accounts, orders, payment details, bursar inboxes, or any private user data.",
    source: "policy",
  },
  {
    title: "Where can I get help I cannot find here?",
    text: "Use the Contact page (/contact) to reach the EduDrop team. For school-specific questions, open the school page under Schools and use the bursar contact form there.",
    source: "faq",
  },
];

function normalizeText(value: unknown, maxChars = 900): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

function tokenize(query: string): string[] {
  return Array.from(
    new Set(
      query
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .map((word) => word.trim())
        .filter((word) => word.length >= 2 && !STOP_WORDS.has(word))
    )
  );
}

export function scoreKnowledgeEntries(
  entries: PublicChatKnowledgeEntry[],
  query: string
): PublicChatKnowledgeEntry[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return entries;

  const scored = entries.map((entry, index) => {
    const title = entry.title.toLowerCase();
    const text = `${entry.text} ${entry.title}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (title.includes(token)) score += 3;
      else if (text.includes(token)) score += 1;
    }
    return { entry, score, index };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.entry);
}

export async function loadPublicChatKnowledge(): Promise<
  PublicChatKnowledgeEntry[]
> {
  const entries: PublicChatKnowledgeEntry[] = [...CURATED_PUBLIC_FAQ];

  try {
    const cms = await SiteContent.findOne({ slug: "global" }).lean();
    if (cms) {
      const howItWorks = Array.isArray(cms.howItWorks) ? cms.howItWorks : [];
      if (howItWorks.length > 0) {
        const steps = howItWorks
          .slice(0, 6)
          .map((step: any) => {
            const title = normalizeText(step?.title, 100);
            const description = normalizeText(step?.description, 320);
            if (!title && !description) return "";
            return `${title || "Step"}${description ? `: ${description}` : ""}`;
          })
          .filter(Boolean);
        if (steps.length > 0) {
          entries.push({
            title: "How EduDrop works, step by step",
            text: steps.join(" "),
            source: "cms.howItWorks",
          });
        }
      }

      const why = cms.whyEduDrop;
      if (why) {
        const heading = normalizeText(why.heading, 140);
        const lead = normalizeText(why.leadStatement, 400);
        const body = normalizeText(why.body, 600);
        const text = [lead, body].filter(Boolean).join(" ");
        if (text) {
          entries.push({
            title: heading || "Why EduDrop / transparency",
            text,
            source: "cms.whyEduDrop",
          });
        }
      }

      const contact = cms.contactInfo;
      if (contact) {
        const parts = [
          contact.phone ? `Phone: ${normalizeText(contact.phone, 60)}` : "",
          contact.email ? `Email: ${normalizeText(contact.email, 120)}` : "",
          contact.location
            ? `Location: ${normalizeText(contact.location, 180)}`
            : "",
        ].filter(Boolean);
        if (parts.length > 0) {
          entries.push({
            title: "Contact EduDrop",
            text: `${parts.join(". ")}. You can also use the Contact page (/contact).`,
            source: "cms.contactInfo",
          });
        }
      }
    }
  } catch (error) {
    console.error("[PublicChat] Failed to load CMS knowledge:", error);
  }

  return entries;
}

export async function searchPublicChatKnowledge(
  query: string,
  limit = 4
): Promise<PublicChatKnowledgeEntry[]> {
  const entries = await loadPublicChatKnowledge();
  const scored = scoreKnowledgeEntries(entries, query);
  if (scored.length > 0) return scored.slice(0, limit);

  // No keyword overlap: fall back to general policy/FAQ entries so the model can
  // still ground an answer or point to the Contact page.
  return entries
    .filter((entry) => entry.source === "faq" || entry.source === "policy")
    .slice(0, Math.min(limit, 5));
}
