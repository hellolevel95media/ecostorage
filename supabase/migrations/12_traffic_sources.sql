-- Visit-source tracking foundation (owner request, 2026-11-30).
--
-- 1) bot_visits: server-side log of crawlers and AI agents that identify
--    themselves in the user agent (ChatGPT-User, GPTBot, Googlebot, WhatsApp
--    link previews, ...). Written by src/proxy.ts with the service role, only
--    for requests whose user agent matches a known bot. Stores no IP address
--    and nothing about human visitors.
-- 2) page_views: UTM tags, referrer host, channel and a landing flag for the
--    consent-gated human beacon, so AI-assistant and other referrals can be
--    counted without Google Analytics.
--
-- Additive and nullable. Apply BEFORE deploying the code that writes them: the
-- proxy only warns if bot_visits is missing, but the beacon insert would be
-- rejected for unknown page_views columns, which loses the built-in counter.

create table if not exists public.bot_visits (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  bot_name text not null,        -- canonical name, e.g. 'ChatGPT-User'
  operator text not null,        -- e.g. 'OpenAI'
  kind text not null,            -- ai_user_fetch | ai_search_index | ai_training | search_engine | link_preview
  path text not null,
  country text,                  -- 2-letter code from the platform header; coarse, not personal
  user_agent text                -- as sent (self-declared, can be spoofed), truncated
);

create index if not exists bot_visits_created_at_idx on public.bot_visits (created_at desc);
create index if not exists bot_visits_bot_idx on public.bot_visits (bot_name, created_at desc);

alter table public.bot_visits enable row level security;

-- No insert policy on purpose: the service role (proxy) bypasses RLS, nobody
-- else can write. Admin read only, same as page_views.
create policy "Admin read bot_visits" on public.bot_visits
  for select using (auth.role() = 'authenticated');

revoke all on public.bot_visits from anon;
revoke insert, update, delete on public.bot_visits from authenticated;

alter table public.page_views
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists referrer_host text,
  add column if not exists channel text,     -- ai_assistant | organic_search | organic_social | paid | email | referral | direct
  add column if not exists is_landing boolean not null default false;

create index if not exists page_views_landing_idx on public.page_views (created_at desc) where is_landing;
