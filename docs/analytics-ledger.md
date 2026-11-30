# Analytics ledger

One dated row per website session so trends stay visible. GA4 property 561860842, Search Console
property `sc-domain:ecostorage.sg`. Figures are rolling 28 days ending on the date shown unless
noted. Add a row at the start of each session; never edit older rows.

## GA4 (28d)

| Snapshot date | Users | Sessions | Views | Engagement rate | Avg engagement / session | Events | Key events | Channels (sessions) | Top pages (views) | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-11-13 | 9 | 14 | 19 | 35.7% | 22s | 60 | 0 | Direct 7, Organic Search 3, AI Assistant 3, Organic Social 1 | `/` 8, `/contact` 3, `/resources/hip-timeline-week-by-week` 2, `/corporate` 1, `/resources` 1, `/resources/decluttering-before-a-move` 1 | Baseline. No custom events existed yet. Organic Search has the best engagement (66.7%, 51s). AI Assistant visits last ~2s. |
| 2026-11-16 | 11 | 18 | 38 | 44.4% | 24s | 95 | 0 | Direct 10, Organic Search 4, AI Assistant 3, Organic Social 1 | `/` 12, `/resources` 7, `/contact` 4, `/resources/hip-timeline-week-by-week` 2, `/corporate` 1, `/resources/bed-wardrobe-mattress-during-hip` 1 | Key events 0 because generate_lead, phone_click, whatsapp_click were only starred on 16 Nov (not retroactive). Includes the owner's own 15 Nov test traffic; Internal Traffic filter set to Active 16 Nov, so later rows exclude owner visits. AI Assistant still ~2s per session (7s engagement over 3 sessions). |
| 2026-11-23 | 0 | 1 (17 Nov 2pm, desktop, direct; no DB row, owner says probably a test) | 0 | n/a | n/a | n/a | 3 (desktop contact, mobile units, mobile size_guide) | 1 (23 Nov 1am, mobile, from hip-when-nobody-is-home-all-day, no lead) | Week 17-23 Nov: 19 users, 25 sessions, 41 views, 68% engagement. Google organic 12 sessions (11 on HIP articles), direct 13, no social. Mobile calculator: 1 reached Plan, 1 stayed on Items. Promo article was blank (fixed 23 Nov, see HANDOFF). |
| 2026-11-30 | 44 | 45 | 57 | 64.4% (29/45) | n/a | 188 | 0 | Organic Search 31 (google 30, bing 1), Direct 12, AI Assistant 1 (chatgpt.com), Unassigned 1 | Landing pages by sessions: `/` 8, `/resources/hip-announced-what-happens-next` 8, `/resources/hip-voting-75-percent-how-it-works` 6, `/resources/hip-toilet-water-test-opt-out` 4, `/resources/hip-defects-damaged-belongings` 3 | 7 days 24-30 Nov (30 Nov is a part day), not 28d. Prior 7 days 17-23 Nov: 31 sessions (Organic 18, Direct 13). Google organic engagement 77% (23/30), Direct 33% (4/12). Events: calculator_start 1, promo_applied 1; no generate_lead, whatsapp_click, phone_click or email_click. The 28 and 29 Nov articles had no top landings. |

## Search Console (28d)

| Snapshot date | Clicks | Impressions | Avg position | Indexed pages | Not indexed | Top zero-click query groups | Notes |
|---|---|---|---|---|---|---|---|
| 2026-11-03 | 13 | 1,340 | 24.7 | 28 | 7 | "aircon / air conditioned storage" ~330 impr pos 20-30; "long term storage singapore / budget" ~170 impr pos 30-58 | Baseline. Best page hip-timeline-week-by-week. Indexing requested 2026-11-06 for 6 URLs. |

## Leads (GA4 custom events, available from 2026-11-15 deploy)

| Snapshot date | generate_lead (contact) | generate_lead (calculator) | generate_lead (corporate) | whatsapp_click | phone_click | email_click | calculator_start | promo_applied | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 2026-11-15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | Events shipped this date. First real row next session. |
| 2026-11-16 | 1 (form type not checked) | n/a | n/a | 1 | 1 | 0 (see notes) | 0 | 0 | All counts are the owner's 15 Nov tests, not real leads. email_click fires (seen in Realtime 16 Nov) but standard reports lag 24-48h, so it is not in Events yet; recheck by 18 Nov. calculator_start and promo_applied had no rows. Genuine visitor leads: none yet. |

## How to fill a row

- GA4: Reports > Reports snapshot (users, sessions, views, engagement), Reports > Acquisition >
  Traffic acquisition (channels), Reports > Engagement > Pages and screens (top pages), Reports >
  Engagement > Events (custom event counts). Set the date picker to "Last 28 days".
- Search Console: Performance > Search results (clicks, impressions, position), Indexing > Pages
  (indexed / not indexed counts). Queries: sort by impressions, filter position > 10 for zero-click
  targets.
- When the GA MCP server is connected, Claude can pull the GA4 numbers directly.
