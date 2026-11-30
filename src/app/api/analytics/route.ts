import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site";
import { classifyChannel, cleanTag, referrerHostOf } from "@/lib/traffic-source";

const MAX_BODY_BYTES = 20_000;

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request too large" }, { status: 413 });
  }

  const body = await request.json().catch(() => null);
  const path = body && typeof body.path === "string" ? body.path.slice(0, 500) : null;

  if (!path) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const referrer = typeof body.referrer === "string" ? body.referrer.slice(0, 500) : null;
  const userAgent = request.headers.get("user-agent")?.slice(0, 500) ?? null;

  // Source details come only with the first beacon of a page load (see
  // AnalyticsBeacon). Later in-site navigations keep the plain path/referrer row.
  const isLanding = body.landing === true;
  const utmSource = isLanding ? cleanTag(body.utm_source) : null;
  const utmMedium = isLanding ? cleanTag(body.utm_medium) : null;
  const utmCampaign = isLanding ? cleanTag(body.utm_campaign) : null;
  const referrerHost = isLanding
    ? referrerHostOf(referrer, [new URL(SITE_URL).hostname, request.headers.get("host") ?? ""])
    : null;
  const channel = isLanding ? classifyChannel({ utmSource, utmMedium, referrerHost }) : null;

  try {
    const supabase = await createServerSupabaseClient();
    await supabase.from("page_views").insert({
      path,
      referrer,
      user_agent: userAgent,
      is_landing: isLanding,
      utm_source: utmSource,
      utm_medium: utmMedium,
      utm_campaign: utmCampaign,
      referrer_host: referrerHost,
      channel,
    });
  } catch {
    // Analytics is best-effort — a DB hiccup shouldn't surface as a broken
    // page for the visitor whose pageview triggered this beacon.
  }

  return NextResponse.json({ ok: true });
}
