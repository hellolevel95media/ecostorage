import Link from "next/link";
import type { ReactNode } from "react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isoDaysAgo } from "@/lib/date-range";
import { ga4Configured, runReport, type Ga4Report } from "@/lib/ga4";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { BOT_KIND_LABELS, CHANNEL_LABELS, type BotKind, type Channel } from "@/lib/traffic-source";

export const dynamic = "force-dynamic";

const RANGES = [7, 28, 90] as const;
type Range = (typeof RANGES)[number];

const SEARCH_ENGINE_NAMES: Record<string, string> = {
  google: "Google",
  bing: "Bing",
  yahoo: "Yahoo",
  duckduckgo: "DuckDuckGo",
  baidu: "Baidu",
  yandex: "Yandex",
  ecosia: "Ecosia",
  naver: "Naver",
  brave: "Brave Search",
  "search.brave.com": "Brave Search",
};

function fmtDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0s";
  const s = Math.round(seconds);
  const m = Math.floor(s / 60);
  return m ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

function fmtInt(n: number) {
  return Math.round(n).toLocaleString("en-SG");
}

function pct(part: number, whole: number) {
  return whole ? `${Math.round((part / whole) * 100)}%` : "0%";
}

function perVisit(total: number, count: number) {
  return fmtDuration(count ? total / count : 0);
}

/** Last n calendar days in Singapore time (GA4 reports in the property's time zone, set to Singapore). */
function sgDayKeys(n: number) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" });
  return Array.from({ length: n }, (_, i) => fmt.format(new Date(Date.now() - (n - 1 - i) * 86_400_000)));
}

const mediumFilter = (value: string) => ({ filter: { fieldName: "sessionMedium", stringFilter: { value } } });

async function loadGa4(days: Range) {
  const startDate = `${days - 1}daysAgo`;
  const [summary, daily, engines, channels, referrers, pages, devices, countries] = await Promise.all([
    runReport({
      startDate,
      metrics: ["activeUsers", "newUsers", "sessions", "screenPageViews", "userEngagementDuration", "engagementRate"],
      limit: 1,
    }),
    runReport({ startDate, dimensions: ["date"], metrics: ["activeUsers", "sessions"], orderByDimension: "date", limit: 100 }),
    runReport({
      startDate,
      dimensions: ["sessionSource"],
      metrics: ["sessions", "userEngagementDuration"],
      dimensionFilter: mediumFilter("organic"),
      orderByMetric: "sessions",
      limit: 10,
    }),
    runReport({
      startDate,
      dimensions: ["sessionDefaultChannelGroup"],
      metrics: ["sessions", "userEngagementDuration"],
      orderByMetric: "sessions",
      limit: 12,
    }),
    runReport({
      startDate,
      dimensions: ["sessionSource"],
      metrics: ["sessions"],
      dimensionFilter: mediumFilter("referral"),
      orderByMetric: "sessions",
      limit: 10,
    }),
    runReport({
      startDate,
      dimensions: ["pagePath"],
      metrics: ["screenPageViews", "userEngagementDuration", "activeUsers"],
      orderByMetric: "screenPageViews",
      limit: 15,
    }),
    runReport({ startDate, dimensions: ["deviceCategory"], metrics: ["activeUsers"], orderByMetric: "activeUsers", limit: 5 }),
    runReport({ startDate, dimensions: ["country"], metrics: ["activeUsers"], orderByMetric: "activeUsers", limit: 8 }),
  ]);
  return { summary, daily, engines, channels, referrers, pages, devices, countries };
}

export default async function AdminAnalyticsPage(props: PageProps<"/admin/analytics">) {
  const query = await props.searchParams;
  const requested = Number(Array.isArray(query.days) ? query.days[0] : query.days);
  const days: Range = (RANGES as readonly number[]).includes(requested) ? (requested as Range) : 28;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Website traffic</h2>
          <p className="mt-1 text-sm text-foreground/60">
            From Google Analytics. Visitors who switch analytics off in cookie settings are not counted.
          </p>
        </div>
        <nav className="flex gap-1 rounded-lg border border-border bg-card p-1 text-sm" aria-label="Date range">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={`/admin/analytics?days=${r}`}
              aria-current={r === days ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 font-medium ${
                r === days ? "bg-brand text-brand-foreground" : "text-foreground/60 hover:text-brand-ink"
              }`}
            >
              {r} days
            </Link>
          ))}
        </nav>
      </div>

      {ga4Configured() ? (
        <>
          <AutoRefresh seconds={60} />
          <LiveNow />
          <LeadsPanel days={days} />
          <Ga4Dashboard days={days} />
        </>
      ) : (
        <SetupNotice />
      )}

      <CrawlerVisits days={days} />
      <BuiltInCounter />
    </div>
  );
}

async function Ga4Dashboard({ days }: { days: Range }) {
  let data: Awaited<ReturnType<typeof loadGa4>>;
  try {
    data = await loadGa4(days);
  } catch (error) {
    return (
      <div className="mt-6 rounded-xl border border-red-300 bg-red-50 p-5 text-sm text-red-900">
        <p className="font-semibold">Couldn&apos;t load Google Analytics.</p>
        <p className="mt-1">{error instanceof Error ? error.message : "Unknown error."}</p>
      </div>
    );
  }

  const t = data.summary.totals.length ? data.summary.totals : (data.summary.rows[0]?.mets ?? []);
  const [users = 0, newUsers = 0, sessions = 0, views = 0, engagement = 0, engagementRate = 0] = t;

  const dailyMap = new Map(data.daily.rows.map((r) => [r.dims[0], r.mets]));
  const dailyRows = sgDayKeys(days).map((iso) => {
    const m = dailyMap.get(iso.replaceAll("-", "")) ?? [0, 0];
    return { iso, users: m[0], sessions: m[1] };
  });
  const maxDaily = Math.max(1, ...dailyRows.map((d) => d.users));
  const labelEvery = Math.ceil(days / 7);
  const organic = data.engines.totals[0] ?? data.engines.rows.reduce((sum, r) => sum + r.mets[0], 0);

  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Visitors" value={fmtInt(users)} note={`${fmtInt(newUsers)} first-time`} />
        <Stat label="Visits" value={fmtInt(sessions)} note={`${fmtInt(views)} pages viewed`} />
        <Stat label="Avg time per visit" value={perVisit(engagement, sessions)} note="Time actively on the site" />
        <Stat label="Engaged visits" value={pct(engagementRate, 1)} note="Stayed 10s+ or saw 2+ pages" />
      </div>

      <div className="mt-6 rounded-xl border border-border bg-card p-5">
        <p className="text-sm font-semibold">Visitors per day</p>
        <div className="mt-4 flex items-end gap-px sm:gap-1" style={{ height: 140 }}>
          {dailyRows.map((d, i) => (
            <div
              key={d.iso}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
              title={`${d.iso.slice(8)}/${d.iso.slice(5, 7)}: ${d.users} visitors, ${d.sessions} visits`}
            >
              <div
                className="w-full rounded-t bg-brand/70"
                style={{ height: `${d.users ? Math.max(3, (d.users / maxDaily) * 112) : 1}px` }}
              />
              <span className="h-3 text-[10px] leading-3 whitespace-nowrap text-foreground/40">
                {i % labelEvery === 0 ? `${d.iso.slice(8)}/${d.iso.slice(5, 7)}` : ""}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Table
          title="Search engines"
          subtitle={`${fmtInt(organic)} visits from unpaid search results (${pct(organic, sessions)} of all visits)`}
          head={["Search engine", "Visits", "Share", "Avg time"]}
          rows={data.engines.rows.map((r) => [
            SEARCH_ENGINE_NAMES[r.dims[0].toLowerCase()] ?? r.dims[0],
            fmtInt(r.mets[0]),
            pct(r.mets[0], organic),
            perVisit(r.mets[1], r.mets[0]),
          ])}
          empty="No search engine visits yet."
        />
        <Table
          title="How visitors found the site"
          subtitle="Every visit, grouped by where it came from"
          head={["Source", "Visits", "Share", "Avg time"]}
          rows={data.channels.rows.map((r) => [
            r.dims[0] === "Unassigned" ? "Unknown" : r.dims[0],
            fmtInt(r.mets[0]),
            pct(r.mets[0], sessions),
            perVisit(r.mets[1], r.mets[0]),
          ])}
          empty="No visits yet."
        />
      </div>

      <div className="mt-6">
        <Table
          title="Most viewed pages"
          head={["Page", "Views", "Visitors", "Avg time on page"]}
          rows={data.pages.rows.map((r) => [
            <span key="p" className="font-mono text-xs break-all">
              {r.dims[0]}
            </span>,
            fmtInt(r.mets[0]),
            fmtInt(r.mets[2]),
            perVisit(r.mets[1], r.mets[0]),
          ])}
          empty="No page views yet."
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Table
          title="Other websites linking here"
          head={["Website", "Visits"]}
          rows={data.referrers.rows.map((r) => [r.dims[0], fmtInt(r.mets[0])])}
          empty="None yet."
        />
        <Table
          title="Devices"
          head={["Device", "Share"]}
          rows={data.devices.rows.map((r) => [r.dims[0].replace(/^./, (c) => c.toUpperCase()), pct(r.mets[0], users)])}
          empty="None yet."
        />
        <Table
          title="Countries"
          head={["Country", "Visitors"]}
          rows={data.countries.rows.map((r) => [r.dims[0], fmtInt(r.mets[0])])}
          empty="None yet."
        />
      </div>
    </>
  );
}

/** Actions visitors took, from the site's own GA4 events (src/lib/analytics.ts). */
const ACTION_LABELS: [event: string, label: string, note: string][] = [
  ["generate_lead", "Enquiries sent", "Contact, quote calculator, corporate and partner forms"],
  ["whatsapp_click", "WhatsApp taps", "Green chat button"],
  ["phone_click", "Phone taps", "Number on the contact page"],
  ["email_click", "Email taps", "Address on the contact page"],
  ["calculator_start", "Started the quote calculator", "Picked a size or touched the form"],
  ["promo_applied", "Promo codes applied", "Valid codes only"],
  ["affiliate_apply", "Affiliate applications", "Partner page form"],
  ["form_error", "Form errors", "Sends that failed; worth a look if this climbs"],
];

const eventFilter = (names: string[]) => ({ filter: { fieldName: "eventName", inListFilter: { values: names } } });

async function LeadsPanel({ days }: { days: Range }) {
  const startDate = `${days - 1}daysAgo`;
  const contactEvents = ["generate_lead", "whatsapp_click", "phone_click", "email_click"];
  let counts: Ga4Report, byPage: Ga4Report, byChannel: Ga4Report, visits: Ga4Report;
  try {
    [counts, byPage, byChannel, visits] = await Promise.all([
      runReport({ startDate, dimensions: ["eventName"], metrics: ["eventCount"], dimensionFilter: eventFilter(ACTION_LABELS.map((a) => a[0])), limit: 20 }),
      runReport({ startDate, dimensions: ["pagePath"], metrics: ["eventCount"], dimensionFilter: eventFilter(contactEvents), orderByMetric: "eventCount", limit: 8 }),
      runReport({ startDate, dimensions: ["sessionDefaultChannelGroup"], metrics: ["eventCount"], dimensionFilter: eventFilter(contactEvents), orderByMetric: "eventCount", limit: 8 }),
      runReport({ startDate, metrics: ["sessions"], limit: 1 }),
    ]);
  } catch (error) {
    return (
      <p className="mt-6 rounded-xl border border-border bg-card p-4 text-sm text-foreground/60">
        Leads unavailable: {error instanceof Error ? error.message : "unknown error"}
      </p>
    );
  }

  const count = new Map(counts.rows.map((r) => [r.dims[0], r.mets[0]]));
  const contacts = contactEvents.reduce((sum, e) => sum + (count.get(e) ?? 0), 0);
  const sessions = visits.totals[0] ?? visits.rows[0]?.mets[0] ?? 0;

  return (
    <section className="mt-6 rounded-xl border border-brand/30 bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">Leads and actions</p>
        <p className="text-xs text-foreground/50">
          {fmtInt(contacts)} ways people reached out, about {fmtInt(sessions ? (contacts / sessions) * 100 : 0)} per 100 visits
        </p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ACTION_LABELS.map(([event, label, note]) => (
          <div key={event} className="rounded-lg border border-border p-3">
            <p className="text-xs font-semibold text-foreground/50">{label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{fmtInt(count.get(event) ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-4 text-foreground/50">{note}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Table
          title="Pages where people reached out"
          subtitle="Enquiries plus WhatsApp, phone and email taps"
          head={["Page", "Actions"]}
          rows={byPage.rows.map((r) => [
            <span key="p" className="font-mono text-xs break-all">{r.dims[0]}</span>,
            fmtInt(r.mets[0]),
          ])}
          empty="Nothing yet. Counts start from 15 Nov 2026."
        />
        <Table
          title="Where those visitors came from"
          head={["Source", "Actions"]}
          rows={byChannel.rows.map((r) => [r.dims[0] === "Unassigned" ? "Unknown" : r.dims[0], fmtInt(r.mets[0])])}
          empty="Nothing yet."
        />
      </div>
    </section>
  );
}

/** Live visitors from Google's Realtime API (last 30 minutes). Shows activity
 *  straight away, while the standard reports above can lag by a day. */
async function LiveNow() {
  let live: { total: number; pages: [string, number][]; countries: [string, number][] };
  try {
    const [pages, countries] = await Promise.all([
      runReport({ realtime: true, startDate: "", dimensions: ["unifiedScreenName"], metrics: ["activeUsers"], orderByMetric: "activeUsers", limit: 5 }),
      runReport({ realtime: true, startDate: "", dimensions: ["country"], metrics: ["activeUsers"], orderByMetric: "activeUsers", limit: 3 }),
    ]);
    live = {
      total: pages.totals[0] ?? pages.rows.reduce((sum, r) => sum + r.mets[0], 0),
      pages: pages.rows.map((r) => [r.dims[0], r.mets[0]]),
      countries: countries.rows.map((r) => [r.dims[0], r.mets[0]]),
    };
  } catch (error) {
    return (
      <p className="mt-6 rounded-xl border border-border bg-card p-4 text-sm text-foreground/60">
        Live visitors unavailable: {error instanceof Error ? error.message : "unknown error"}
      </p>
    );
  }

  return (
    <div className="mt-6 flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-start">
      <div className="sm:w-48 sm:shrink-0">
        <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-foreground/50 uppercase">
          <span className={`inline-block h-2 w-2 rounded-full ${live.total ? "animate-pulse bg-brand" : "bg-foreground/25"}`} />
          Visitors right now
        </p>
        <p className="mt-1 text-3xl font-bold tabular-nums">{fmtInt(live.total)}</p>
        <p className="mt-1 text-xs text-foreground/50">Last 30 minutes. Updates every minute.</p>
      </div>
      {live.total > 0 && (
        <div className="grid min-w-0 flex-1 gap-4 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground/50">Looking at</p>
            <ul className="mt-1 space-y-1">
              {live.pages.map(([name, n]) => (
                <li key={name} className="flex justify-between gap-3">
                  <span className="truncate">{name || "(untitled page)"}</span>
                  <span className="tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground/50">From</p>
            <ul className="mt-1 space-y-1">
              {live.countries.map(([name, n]) => (
                <li key={name} className="flex justify-between gap-3">
                  <span className="truncate">{name}</span>
                  <span className="tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <p className="text-xs font-semibold tracking-wide text-foreground/50 uppercase">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs text-foreground/50">{note}</p>
    </div>
  );
}

function Table({
  title,
  subtitle,
  head,
  rows,
  empty,
}: {
  title: string;
  subtitle?: string;
  head: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="px-4 pt-4 pb-2">
        <p className="text-sm font-semibold">{title}</p>
        {subtitle && <p className="mt-0.5 text-xs text-foreground/50">{subtitle}</p>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-foreground/50 uppercase">
            <tr>
              {head.map((h, i) => (
                <th key={h} className={`px-4 py-2 font-medium ${i ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((cells, ri) => (
              <tr key={ri}>
                {cells.map((c, ci) => (
                  <td key={ci} className={`px-4 py-2.5 ${ci ? "text-right tabular-nums" : ""}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={head.length} className="px-4 py-6 text-center text-foreground/50">
                  {empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SetupNotice() {
  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5 text-sm">
      <p className="font-semibold">Google Analytics isn&apos;t connected yet</p>
      <p className="mt-1 text-foreground/70">
        Once the Google Analytics settings are added in Vercel (steps in{" "}
        <code>docs/google-analytics-setup.md</code>), this page shows visitors, time on site, search engines
        and top pages.
      </p>
    </div>
  );
}

const SG_DATE_TIME = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * Crawlers and AI agents the server saw (bot_visits table, written by the
 * proxy). Google Analytics cannot show these because bots do not run scripts.
 * Names are self-declared in the user agent, so a few could be impersonators.
 */
async function CrawlerVisits({ days }: { days: Range }) {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("bot_visits")
    .select("bot_name, operator, kind, path, created_at")
    .gte("created_at", isoDaysAgo(days))
    .order("created_at", { ascending: false })
    .limit(5000);

  if (error) {
    return (
      <p className="mt-6 rounded-xl border border-border bg-card p-4 text-sm text-foreground/60">
        AI assistant and crawler visits are not available yet: {error.message}
      </p>
    );
  }

  const rows = data ?? [];
  const perKind = new Map<string, number>();
  const perBot = new Map<string, { operator: string; kind: string; count: number; last: string }>();
  const aiPages = new Map<string, number>();
  for (const r of rows) {
    perKind.set(r.kind, (perKind.get(r.kind) ?? 0) + 1);
    const bot = perBot.get(r.bot_name);
    // Rows arrive newest first, so the first row seen for a bot is its latest visit.
    if (bot) bot.count += 1;
    else perBot.set(r.bot_name, { operator: r.operator, kind: r.kind, count: 1, last: r.created_at });
    if (r.kind === "ai_user_fetch" || r.kind === "ai_search_index") aiPages.set(r.path, (aiPages.get(r.path) ?? 0) + 1);
  }
  const bots = [...perBot.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 12);
  const pages = [...aiPages.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const kindLabel = (kind: string) => BOT_KIND_LABELS[kind as BotKind]?.label ?? kind;

  return (
    <section className="mt-6 rounded-xl border border-brand/30 bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">AI assistants and crawlers</p>
        <p className="text-xs text-foreground/50">
          Last {days} days, {fmtInt(rows.length)} visits{rows.length >= 5000 ? " (latest 5,000 shown)" : ""}
        </p>
      </div>
      <p className="mt-1 text-xs text-foreground/50">
        Automated visitors that identify themselves, seen by the server. Google Analytics cannot see these. A name can be
        faked, so treat single visits with care.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(Object.keys(BOT_KIND_LABELS) as BotKind[]).map((kind) => (
          <div key={kind} className="rounded-lg border border-border p-3">
            <p className="text-xs font-semibold text-foreground/50">{BOT_KIND_LABELS[kind].label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{fmtInt(perKind.get(kind) ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-4 text-foreground/50">{BOT_KIND_LABELS[kind].note}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Table
          title="Who visited"
          head={["Visitor", "Type", "Visits", "Last seen"]}
          rows={bots.map(([name, b]) => [
            <span key="n" className="font-medium">
              {name}
              <span className="block text-xs font-normal text-foreground/50">{b.operator}</span>
            </span>,
            kindLabel(b.kind),
            fmtInt(b.count),
            SG_DATE_TIME.format(new Date(b.last)),
          ])}
          empty="No crawler visits recorded yet."
        />
        <Table
          title="Pages AI assistants read"
          subtitle="AI assistants and AI search indexes only"
          head={["Page", "Visits"]}
          rows={pages.map(([path, count]) => [
            <span key="p" className="font-mono text-xs break-all">{path}</span>,
            fmtInt(count),
          ])}
          empty="None yet."
        />
      </div>
    </section>
  );
}

/** The site's own anonymous page counter (page_views table), kept as a cross-check. */
async function BuiltInCounter() {
  const supabase = await createServerSupabaseClient();
  const { data: views } = await supabase
    .from("page_views")
    .select("path, created_at")
    .gte("created_at", isoDaysAgo(30))
    .limit(5000);
  const rows = views ?? [];
  const byPath = new Map<string, number>();
  for (const row of rows) byPath.set(row.path, (byPath.get(row.path) ?? 0) + 1);
  const top = [...byPath.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  // First page of each visit, grouped by source. Separate query so the counter
  // above still works if migration 12 (channel columns) has not been applied.
  const { data: landings, error: landingsError } = await supabase
    .from("page_views")
    .select("channel")
    .eq("is_landing", true)
    .gte("created_at", isoDaysAgo(30))
    .limit(5000);
  const byChannel = new Map<string, number>();
  for (const l of landings ?? []) byChannel.set(l.channel ?? "direct", (byChannel.get(l.channel ?? "direct") ?? 0) + 1);
  const channels = [...byChannel.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <details className="mt-8 rounded-xl border border-border bg-card p-5 text-sm">
      <summary className="cursor-pointer font-semibold">
        Built-in page counter: {rows.length.toLocaleString("en-SG")} views in the last 30 days
      </summary>
      <p className="mt-2 text-foreground/60">The site&apos;s own simple counter, separate from Google. Useful as a cross-check.</p>
      <ul className="mt-3 space-y-1">
        {top.map(([path, count]) => (
          <li key={path} className="flex justify-between gap-4">
            <span className="font-mono text-xs break-all">{path}</span>
            <span className="tabular-nums">{count}</span>
          </li>
        ))}
        {top.length === 0 && <li className="text-foreground/50">No views recorded yet.</li>}
      </ul>
      {!landingsError && (
        <>
          <p className="mt-4 font-semibold">Where visits came from (last 30 days)</p>
          <p className="mt-1 text-foreground/60">
            Counted from the first page of each visit. A link tagged utm_source=chatgpt.com shows as AI assistant even
            though ChatGPT sends no referrer.
          </p>
          <ul className="mt-2 space-y-1">
            {channels.map(([channel, count]) => (
              <li key={channel} className="flex justify-between gap-4">
                <span>{CHANNEL_LABELS[channel as Channel] ?? channel}</span>
                <span className="tabular-nums">{count}</span>
              </li>
            ))}
            {channels.length === 0 && <li className="text-foreground/50">No tracked visits yet.</li>}
          </ul>
        </>
      )}
    </details>
  );
}
