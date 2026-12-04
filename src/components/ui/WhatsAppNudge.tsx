"use client";

import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/analytics";
import { COOKIE_CONSENT_KEY } from "@/components/ui/CookieConsent";
import { WHATSAPP_NUMBER } from "@/components/ui/WhatsAppWidget";

/** Share of the article body read (by scroll) before the bubble appears. */
const READ_SHARE = 0.55;
/** Or this long on the page with the tab visible, whichever comes first. */
const READ_MS = 45_000;
/** The bubble tucks itself away again after this long if ignored. */
const AUTO_HIDE_MS = 20_000;
/** Once per browser session, shown or dismissed. */
const SESSION_KEY = "ecostorage-wa-nudge";

interface WhatsAppNudgeProps {
  slug: string;
  title: string;
  category: string | null;
  tags: string[] | null;
  /** id of the element wrapping the article body, used for read depth. */
  bodyId: string;
}

/** "your HIP", "your renovation" etc., from the article's category and tags. */
export function nudgeTopic(slug: string, category: string | null, tags: string[] | null): string {
  const words = [slug, ...(tags ?? [])].join(" ").toLowerCase();
  if (/\bhip\b|(^|-)hip(-|$)/.test(words)) return "your HIP";
  if (/\bbto\b|(^|-)bto(-|$)/.test(words)) return "your BTO move";
  switch (category) {
    case "HIP & Renovation":
      return "your renovation";
    case "Moving Tips":
      return "your move";
    case "Corporate Storage":
      return "storage for your business";
    default:
      return "storing your things";
  }
}

/**
 * Small speech bubble beside the floating WhatsApp button on article pages.
 * Appears once per session after the reader is about halfway through (or 45s
 * in), never while the cookie notice is up, and goes away when dismissed.
 */
export function WhatsAppNudge({ slug, title, category, tags, bodyId }: WhatsAppNudgeProps) {
  const [open, setOpen] = useState(false);
  const topic = nudgeTopic(slug, category, tags);

  useEffect(() => {
    if (sessionStorage.getItem(SESSION_KEY)) return;
    let done = false;
    let visibleMs = 0;
    let last = Date.now();

    const show = () => {
      if (done) return;
      // Don't stack on top of the cookie notice; try again on the next tick.
      if (!localStorage.getItem(COOKIE_CONSENT_KEY)) return;
      done = true;
      sessionStorage.setItem(SESSION_KEY, "shown");
      setOpen(true);
      trackEvent("whatsapp_nudge_shown", { article: slug, topic });
      cleanup();
    };

    const onScroll = () => {
      const el = document.getElementById(bodyId);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const read = (window.innerHeight - r.top) / Math.max(r.height, 1);
      if (read >= READ_SHARE) show();
    };

    const timer = window.setInterval(() => {
      const now = Date.now();
      if (document.visibilityState === "visible") visibleMs += now - last;
      last = now;
      if (visibleMs >= READ_MS) show();
    }, 1000);

    window.addEventListener("scroll", onScroll, { passive: true });
    function cleanup() {
      window.clearInterval(timer);
      window.removeEventListener("scroll", onScroll);
    }
    return cleanup;
  }, [bodyId, slug, topic]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setOpen(false), AUTO_HIDE_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open) return null;

  const message = `Hello EcoStorage, I was reading "${title}" and wanted to ask...`;
  const href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

  return (
    <div
      role="status"
      className="toast-pop fixed z-40 flex max-w-[15rem] items-start gap-2 rounded-2xl rounded-br-sm border border-border bg-card py-2.5 pr-2 pl-3.5 text-sm text-foreground shadow-card sm:max-w-[17rem]"
      style={{
        right: "calc(1.25rem + var(--safe-r))",
        bottom: "calc(4.75rem + var(--safe-b))",
      }}
    >
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="leading-snug hover:underline"
        onClick={() => {
          trackEvent("whatsapp_nudge_click", { article: slug, topic });
          trackEvent("whatsapp_click", { location: "article_nudge" });
          setOpen(false);
        }}
      >
        Questions about {topic}? Ask us on WhatsApp. We&apos;re happy to help, no obligation.
      </a>
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="Dismiss"
        className="-mt-0.5 shrink-0 rounded-full px-1.5 text-base leading-none text-foreground/50 hover:text-foreground"
      >
        ×
      </button>
    </div>
  );
}
