import "server-only";
import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import type { BotMatch } from "@/lib/traffic-source";

/**
 * Records one crawler / AI-agent request in public.bot_visits.
 *
 * Best-effort by design: it runs in the background after the response has been
 * sent (proxy `waitUntil`), never throws, and only warns on failure, so a
 * database problem can never slow down or break a page. Stores the bot's
 * self-declared name, the path and a coarse country: no IP address.
 */
export async function logBotVisit(request: NextRequest, bot: BotMatch): Promise<void> {
  // A faked "GPTBot" user agent must not be able to flood the table: cap each
  // client address (in memory, per instance, so approximate by design).
  if (!checkRateLimit(`bot-visit:${clientIp(request)}`, 120, 60_000).allowed) return;

  try {
    const { error } = await createAdminClient()
      .from("bot_visits")
      .insert({
        bot_name: bot.name,
        operator: bot.operator,
        kind: bot.kind,
        path: request.nextUrl.pathname.slice(0, 500),
        country: request.headers.get("x-vercel-ip-country")?.slice(0, 2) ?? null,
        user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
      });
    if (error) console.warn("[bot-visits] not recorded:", error.message);
  } catch (error) {
    console.warn("[bot-visits] not recorded:", error instanceof Error ? error.message : error);
  }
}
