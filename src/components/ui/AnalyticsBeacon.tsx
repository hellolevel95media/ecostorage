"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { hasAnalyticsConsent } from "@/components/ui/CookieConsent";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;

// True once the first beacon of this full page load has gone out. Only that
// beacon carries the landing details (UTM tags): document.referrer and the
// query string describe how the visitor arrived, not later in-site navigation.
let landingSent = false;

function sendBeacon(path: string) {
  if (path.startsWith("/admin") || !hasAnalyticsConsent()) return;
  const body: Record<string, unknown> = { path, referrer: document.referrer || null };
  if (!landingSent) {
    landingSent = true;
    body.landing = true;
    const params = new URLSearchParams(window.location.search);
    for (const key of UTM_KEYS) {
      const value = params.get(key);
      if (value) body[key] = value;
    }
  }
  fetch("/api/analytics", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

export function AnalyticsBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    sendBeacon(pathname);

    function onConsentChange() {
      sendBeacon(pathname);
    }
    window.addEventListener("cookie-consent-change", onConsentChange);
    return () => window.removeEventListener("cookie-consent-change", onConsentChange);
  }, [pathname]);

  return null;
}
