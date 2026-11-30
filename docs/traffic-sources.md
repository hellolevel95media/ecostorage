# Traffic sources: what each layer sees

Built 30 Nov 2026 (owner request: a foundation for tracking every kind of visit as traffic grows).
Migration `supabase/migrations/12_traffic_sources.sql`. Code: `src/lib/traffic-source.ts` (classifiers),
`src/proxy.ts` + `src/lib/bot-visits.ts` (crawler log), `src/components/ui/AnalyticsBeacon.tsx` +
`src/app/api/analytics/route.ts` (human visits), admin page `/admin/analytics`.

## Layers

| Layer | Sees | Misses | Look here |
|---|---|---|---|
| Google Analytics 4 | People, with channel (incl. "AI Assistant"), pages, lead events | Crawlers and AI agents; visitors who switch analytics off or block scripts | `/admin/analytics`, GA MCP (property 561860842) |
| `page_views` beacon | People, same consent rule as GA. Landing rows carry utm tags, referrer host and channel | Same as GA, but works without Google | `/admin/analytics` > Built-in page counter |
| `bot_visits` (server) | Crawlers and AI agents that name themselves in the user agent, including `ChatGPT-User` | Anything that disguises itself as a browser | `/admin/analytics` > AI assistants and crawlers |
| `inquiries.utm_*` | First-touch UTM tags on an enquiry | Enquiries with no UTM tag (Google organic, direct) get no source saved. See "Not built yet" | Supabase, `social.inquiries_attribution` |
| Search Console | Impressions, clicks, queries, indexing | Not connected to Claude yet; manual export | search.google.com/search-console |

## Crawler kinds (`bot_visits.kind`)

- `ai_user_fetch`: a person asked an AI assistant and it opened our page (ChatGPT-User, Claude-User, Perplexity-User,
  meta-externalfetcher, MistralAI-User, DuckAssistBot). The strongest AI signal: the question was about us.
- `ai_search_index`: an AI search engine reading the site for later answers (OAI-SearchBot, Claude-SearchBot, PerplexityBot, YouBot).
- `ai_training`: collecting pages to train models (GPTBot, ClaudeBot, CCBot, Bytespider, meta-externalagent, Amazonbot ...).
  No visibility benefit; useful only to know who is reading.
- `search_engine`: Googlebot, bingbot, Applebot, DuckDuckBot. Crawl dates show whether new articles are being picked up.
- `link_preview`: WhatsApp, facebookexternalhit, Twitterbot, LinkedInBot, Slackbot, TelegramBot, Discordbot. A hit means
  someone shared or pasted our link in that app (a "dark social" signal).

## Channels for human visits (`page_views.channel`)

Order of rules in `classifyChannel`: paid medium, AI source, email, social, search, any other tag (referral), then the
referrer host (AI, search, social, other site), else direct. UTM tags win over the referrer because ChatGPT and many
in-app browsers send no referrer. ChatGPT appends `utm_source=chatgpt.com` to its links itself.

## UTM convention for marketing and social posts

Lowercase, short, no spaces. `utm_source` = platform (instagram, facebook, tiktok, rednote, whatsapp, newsletter),
`utm_medium` = social | email | cpc | qr | referral, `utm_campaign` = slug (hip-notice-nov), `utm_content` = post id.
Never tag links between our own pages.

## Privacy and limits

- No IP address is stored anywhere in this system. `bot_visits` holds bot name, path, a 2-letter country and the user
  agent; it never records a human visit (a normal browser never matches the crawler patterns).
- A user agent is self-declared. Treat single visits with care; patterns across days are the signal.
- The proxy matcher is case-sensitive and uses each vendor's documented casing (`GPTBot`, not `gptbot`).
- The per-address cap on bot logging is in memory per server instance, so it limits floods but is not exact.
- Vercel keeps runtime logs for one hour on this plan, so `bot_visits` is the only history of crawler visits.
- `page_views` accepts anonymous inserts by design (it is a counter, not a source of truth).
- No pruning yet. Expect a few hundred rows a day at most. To trim:
  `delete from public.bot_visits where created_at < now() - interval '180 days';`

## Adding or changing a bot

Add a rule to `BOT_RULES` in `src/lib/traffic-source.ts` AND add its token to both user-agent patterns in `config.matcher`
in `src/proxy.ts` (Next needs a literal there). Then run `node scripts/test-traffic-source.mjs`: it fails if the lists
drift apart or a browser user agent would match.

## Useful queries

```sql
-- Who visited in the last 7 days
select bot_name, kind, count(*) as visits, max(created_at) as last_seen
from public.bot_visits where created_at > now() - interval '7 days' group by 1, 2 order by visits desc;

-- Pages AI assistants opened on a person's behalf
select path, count(*) from public.bot_visits where kind = 'ai_user_fetch' group by 1 order by 2 desc;

-- Human landings by channel
select channel, count(*) from public.page_views where is_landing and created_at > now() - interval '30 days' group by 1 order by 2 desc;
```

## Not built yet (ranked)

1. Enquiry channel: save `channel` and `referrer_host` on every enquiry even without a UTM tag, so leads can be tied to
   Google, AI, direct. Touches the lead path (`/api/inquiries`, forms), so it needs its own approval and test.
2. Vercel Web Analytics (a dashboard toggle plus one component): cookieless count that includes visitors who decline analytics.
3. Bing Webmaster Tools: Bing's index feeds several AI assistants; verify the site and submit the sitemap.
4. Search Console API into the database (needs the service-account setup from 20 Nov).
