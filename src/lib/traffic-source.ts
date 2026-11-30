/**
 * Visit-source classification, shared by the proxy (crawler log), the
 * analytics beacon route (channel of a human visit) and the admin dashboard.
 *
 * Pure functions with no imports, so scripts/test-traffic-source.mjs can run
 * them with plain node. Keep it that way.
 *
 * Two separate questions are answered here:
 *   1. Is this request a crawler or AI agent (by its self-declared user agent)?
 *   2. Which channel brought a human visitor (UTM tags first, then referrer)?
 */

// ---------------------------------------------------------------------------
// 1. Crawlers and AI agents
// ---------------------------------------------------------------------------

export type BotKind =
  | "ai_user_fetch" // an AI assistant opened the page because a person asked it to
  | "ai_search_index" // an AI search engine building its index
  | "ai_training" // a crawler collecting data to train AI models
  | "search_engine" // a classic search engine
  | "link_preview"; // a chat/social app fetching a preview of a shared link

export type BotMatch = { name: string; operator: string; kind: BotKind };

type BotRule = BotMatch & { token: string };

/**
 * `token` is the substring each vendor documents in its user agent. src/proxy.ts
 * repeats these tokens in its matcher (Next needs a literal there), and
 * scripts/test-traffic-source.mjs fails if the two lists drift apart.
 */
export const BOT_RULES: readonly BotRule[] = [
  // OpenAI
  { token: "ChatGPT-User", name: "ChatGPT-User", operator: "OpenAI", kind: "ai_user_fetch" },
  { token: "OAI-SearchBot", name: "OAI-SearchBot", operator: "OpenAI", kind: "ai_search_index" },
  { token: "GPTBot", name: "GPTBot", operator: "OpenAI", kind: "ai_training" },
  // Anthropic
  { token: "Claude-User", name: "Claude-User", operator: "Anthropic", kind: "ai_user_fetch" },
  { token: "Claude-SearchBot", name: "Claude-SearchBot", operator: "Anthropic", kind: "ai_search_index" },
  { token: "ClaudeBot", name: "ClaudeBot", operator: "Anthropic", kind: "ai_training" },
  { token: "anthropic-ai", name: "anthropic-ai", operator: "Anthropic", kind: "ai_training" },
  // Perplexity
  { token: "Perplexity-User", name: "Perplexity-User", operator: "Perplexity", kind: "ai_user_fetch" },
  { token: "PerplexityBot", name: "PerplexityBot", operator: "Perplexity", kind: "ai_search_index" },
  // Others that fetch on a person's behalf or index for AI search
  { token: "MistralAI-User", name: "MistralAI-User", operator: "Mistral", kind: "ai_user_fetch" },
  { token: "DuckAssistBot", name: "DuckAssistBot", operator: "DuckDuckGo", kind: "ai_user_fetch" },
  { token: "meta-externalfetcher", name: "meta-externalfetcher", operator: "Meta", kind: "ai_user_fetch" },
  { token: "YouBot", name: "YouBot", operator: "You.com", kind: "ai_search_index" },
  // AI training crawlers
  { token: "meta-externalagent", name: "meta-externalagent", operator: "Meta", kind: "ai_training" },
  { token: "Bytespider", name: "Bytespider", operator: "ByteDance", kind: "ai_training" },
  { token: "Amazonbot", name: "Amazonbot", operator: "Amazon", kind: "ai_training" },
  { token: "CCBot", name: "CCBot", operator: "Common Crawl", kind: "ai_training" },
  { token: "cohere-ai", name: "cohere-ai", operator: "Cohere", kind: "ai_training" },
  { token: "Diffbot", name: "Diffbot", operator: "Diffbot", kind: "ai_training" },
  // Search engines (Bing's index also feeds several AI assistants)
  { token: "Googlebot", name: "Googlebot", operator: "Google", kind: "search_engine" },
  { token: "Google-InspectionTool", name: "Google-InspectionTool", operator: "Google", kind: "search_engine" },
  { token: "GoogleOther", name: "GoogleOther", operator: "Google", kind: "search_engine" },
  { token: "bingbot", name: "bingbot", operator: "Microsoft", kind: "search_engine" },
  { token: "Applebot", name: "Applebot", operator: "Apple", kind: "search_engine" },
  { token: "DuckDuckBot", name: "DuckDuckBot", operator: "DuckDuckGo", kind: "search_engine" },
  // Link previews: a fetch here means someone shared or pasted a link in that app
  { token: "WhatsApp", name: "WhatsApp", operator: "Meta", kind: "link_preview" },
  { token: "facebookexternalhit", name: "facebookexternalhit", operator: "Meta", kind: "link_preview" },
  { token: "BingPreview", name: "BingPreview", operator: "Microsoft", kind: "link_preview" },
  { token: "Twitterbot", name: "Twitterbot", operator: "X", kind: "link_preview" },
  { token: "LinkedInBot", name: "LinkedInBot", operator: "LinkedIn", kind: "link_preview" },
  { token: "Slackbot", name: "Slackbot", operator: "Slack", kind: "link_preview" },
  { token: "TelegramBot", name: "TelegramBot", operator: "Telegram", kind: "link_preview" },
  { token: "Discordbot", name: "Discordbot", operator: "Discord", kind: "link_preview" },
];

const BOT_RULES_LOWER = BOT_RULES.map((rule) => ({ rule, needle: rule.token.toLowerCase() }));

/** Names the crawler behind a user agent, or null for anything else (including every normal browser). */
export function classifyBot(userAgent: string | null | undefined): BotMatch | null {
  if (!userAgent) return null;
  const ua = userAgent.toLowerCase();
  for (const { rule, needle } of BOT_RULES_LOWER) {
    if (ua.includes(needle)) return { name: rule.name, operator: rule.operator, kind: rule.kind };
  }
  return null;
}

export const BOT_KIND_LABELS: Record<BotKind, { label: string; note: string }> = {
  ai_user_fetch: { label: "AI assistant opened a page", note: "A person asked an AI assistant and it read our page" },
  ai_search_index: { label: "AI search index", note: "An AI search engine reading the site to answer future questions" },
  ai_training: { label: "AI training crawler", note: "Collecting pages to train AI models" },
  search_engine: { label: "Search engine", note: "Google, Bing and similar keeping their index up to date" },
  link_preview: { label: "Link preview", note: "Someone shared or pasted our link in a chat or social app" },
};

// ---------------------------------------------------------------------------
// 2. Channel of a human visit
// ---------------------------------------------------------------------------

export type Channel = "ai_assistant" | "organic_search" | "organic_social" | "paid" | "email" | "referral" | "direct";

export const CHANNEL_LABELS: Record<Channel, string> = {
  ai_assistant: "AI assistant",
  organic_search: "Search engine",
  organic_social: "Social",
  paid: "Paid",
  email: "Email",
  referral: "Other website",
  direct: "Direct",
};

const AI_HOSTS = [
  "chatgpt.com",
  "chat.openai.com",
  "openai.com",
  "perplexity.ai",
  "claude.ai",
  "gemini.google.com",
  "copilot.microsoft.com",
  "copilot.com",
  "you.com",
  "poe.com",
  "deepseek.com",
  "grok.com",
  "meta.ai",
  "kimi.com",
  "duck.ai",
];

const SEARCH_HOSTS = [
  /^google\.[a-z.]+$/,
  /^bing\.com$/,
  /^duckduckgo\.com$/,
  /(^|\.)yahoo\.[a-z.]+$/,
  /^baidu\.com$/,
  /^yandex\.[a-z.]+$/,
  /^ecosia\.org$/,
  /^search\.brave\.com$/,
  /^naver\.com$/,
  /^startpage\.com$/,
  /^sogou\.com$/,
];

const SOCIAL_HOSTS = [
  "facebook.com",
  "fb.com",
  "instagram.com",
  "threads.net",
  "t.co",
  "twitter.com",
  "x.com",
  "tiktok.com",
  "linkedin.com",
  "lnkd.in",
  "youtube.com",
  "youtu.be",
  "reddit.com",
  "pinterest.com",
  "xiaohongshu.com",
  "xhslink.com",
  "whatsapp.com",
  "wa.me",
  "telegram.org",
  "t.me",
];

const SOCIAL_NAMES = new Set([
  "facebook", "fb", "instagram", "ig", "tiktok", "linkedin", "youtube", "whatsapp",
  "telegram", "rednote", "xiaohongshu", "twitter", "x", "threads", "reddit", "pinterest",
]);

// utm_source values written as a plain name rather than a hostname.
const AI_NAMES = new Set(["chatgpt", "openai", "perplexity", "claude", "gemini", "copilot", "deepseek", "grok"]);
const SEARCH_NAMES = new Set(["google", "bing", "duckduckgo", "yahoo", "baidu", "yandex", "ecosia", "brave", "naver"]);

const PAID_MEDIUMS = new Set(["cpc", "ppc", "paid", "paidsearch", "paid-search", "paidsocial", "paid-social", "display", "cpm"]);
const SOCIAL_MEDIUMS = new Set(["social", "social-media", "social_media", "organic_social", "organic-social", "sm"]);

function hostMatches(host: string, domains: string[]): boolean {
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Trims and length-caps a tag from a URL or request body; null if empty or it holds control characters. */
export function cleanTag(value: unknown, max = 120): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().slice(0, max);
  return v && !/[\u0000-\u001f]/.test(v) ? v : null;
}

/**
 * Hostname of an external referrer (lowercase, no leading "www."), or null if
 * there is none, it is not a valid URL, or it points back at this site.
 */
export function referrerHostOf(referrer: string | null | undefined, ownHosts: string[]): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host) return null;
    const own = ownHosts.map((h) => h.toLowerCase().replace(/^www\./, ""));
    return own.includes(host) ? null : host;
  } catch {
    return null;
  }
}

/**
 * Channel of a human visit. UTM tags win over the referrer because a tagged
 * link is the sender's own statement of where it came from, and some sources
 * (ChatGPT, many in-app browsers) send no referrer at all.
 */
export function classifyChannel(input: {
  utmSource?: string | null;
  utmMedium?: string | null;
  referrerHost?: string | null;
}): Channel {
  const source = input.utmSource?.trim().toLowerCase() ?? "";
  const medium = input.utmMedium?.trim().toLowerCase() ?? "";
  const host = input.referrerHost?.trim().toLowerCase() ?? "";

  if (PAID_MEDIUMS.has(medium)) return "paid";
  if (AI_NAMES.has(source) || (source && hostMatches(source, AI_HOSTS))) return "ai_assistant";
  if (medium === "email" || source === "email" || source === "newsletter") return "email";
  if (SOCIAL_MEDIUMS.has(medium) || SOCIAL_NAMES.has(source) || (source && hostMatches(source, SOCIAL_HOSTS))) {
    return "organic_social";
  }
  if (medium === "organic" || SEARCH_NAMES.has(source) || (source && SEARCH_HOSTS.some((re) => re.test(source)))) {
    return "organic_search";
  }
  if (source || medium) return "referral"; // tagged with something we do not recognise

  if (!host) return "direct";
  if (hostMatches(host, AI_HOSTS)) return "ai_assistant";
  if (SEARCH_HOSTS.some((re) => re.test(host))) return "organic_search";
  if (hostMatches(host, SOCIAL_HOSTS)) return "organic_social";
  return "referral";
}
