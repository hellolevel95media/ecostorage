import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { getPublishedArticles } from "@/lib/content";

const STATIC_ROUTES = [
  "",
  "/personal",
  "/corporate",
  "/services",
  "/mission",
  "/partner",
  "/contact",
  "/resources",
  "/resources/zh",
  "/privacy",
  "/cookies",
];

// Rendered on every request. The ISR cache (revalidate = 3600 plus
// revalidatePath from the publish cron) stopped refreshing this route in
// production: the live sitemap stayed frozen at the 28 Nov 2026 deploy while
// llms.txt, with identical config, kept refreshing. The query is one small
// read and crawlers fetch the sitemap rarely, so always-fresh is cheaper than
// a stale sitemap that hides new articles.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // "all" — the sitemap should list every published page regardless of
  // language, unlike page-level article queries which default to "en" only.
  const articles = await getPublishedArticles(undefined, "all");

  // No lastModified here deliberately — this route is forced dynamic (the
  // Supabase call below reads cookies()), so new Date() would mean every
  // static page reports "modified right now" on every single sitemap
  // request, an inaccurate freshness signal search engines weight real
  // trust on. Omit it rather than lie; article entries below have a real
  // updated_at to report instead.
  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: path === "" ? "daily" : "weekly",
    priority: path === "" ? 1 : 0.7,
  }));

  const articleEntries: MetadataRoute.Sitemap = articles.map((article) => ({
    url: `${SITE_URL}/resources/${article.slug}`,
    lastModified: article.updated_at ? new Date(article.updated_at) : new Date(),
    changeFrequency: "monthly",
    priority: 0.5,
  }));

  return [...staticEntries, ...articleEntries];
}
