// Checks for src/lib/traffic-source.ts and the matcher in src/proxy.ts.
// Run: node scripts/test-traffic-source.mjs   (Node 22.18+ strips the TypeScript types itself)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BOT_RULES, classifyBot, classifyChannel, cleanTag, referrerHostOf } from "../src/lib/traffic-source.ts";

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    console.error(`FAIL  ${name}\n      ${error.message}`);
    process.exitCode = 1;
  }
}

// ---- crawlers: real user-agent strings as the vendors document them --------
const BOT_UAS = {
  "ChatGPT-User": ["ai_user_fetch", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot"],
  "OAI-SearchBot": ["ai_search_index", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot"],
  GPTBot: ["ai_training", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot"],
  ClaudeBot: ["ai_training", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)"],
  "Claude-User": ["ai_user_fetch", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)"],
  "Claude-SearchBot": ["ai_search_index", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +Claude-SearchBot@anthropic.com)"],
  PerplexityBot: ["ai_search_index", "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)"],
  "Perplexity-User": ["ai_user_fetch", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)"],
  Googlebot: ["search_engine", "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
  bingbot: ["search_engine", "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)"],
  Applebot: ["search_engine", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)"],
  WhatsApp: ["link_preview", "WhatsApp/2.23.20.0 A"],
  facebookexternalhit: ["link_preview", "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"],
  "meta-externalagent": ["ai_training", "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)"],
  Bytespider: ["ai_training", "Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)"],
};

const HUMAN_UAS = [
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
  "",
];

for (const [name, [kind, ua]] of Object.entries(BOT_UAS)) {
  check(`classifyBot ${name}`, () => {
    const match = classifyBot(ua);
    assert.ok(match, "not recognised");
    assert.equal(match.name, name);
    assert.equal(match.kind, kind);
  });
}
HUMAN_UAS.forEach((ua, i) => check(`classifyBot ignores human browser #${i + 1}`, () => assert.equal(classifyBot(ua), null)));
check("classifyBot handles null and undefined", () => {
  assert.equal(classifyBot(null), null);
  assert.equal(classifyBot(undefined), null);
});
check("BOT_RULES tokens are unique", () => {
  const tokens = BOT_RULES.map((r) => r.token.toLowerCase());
  assert.equal(new Set(tokens).size, tokens.length);
});

// ---- channels --------------------------------------------------------------
const CHANNEL_CASES = [
  ["ChatGPT link with utm tag", { utmSource: "chatgpt.com" }, "ai_assistant"],
  ["utm_source written as a plain name", { utmSource: "ChatGPT" }, "ai_assistant"],
  ["Perplexity referrer", { referrerHost: "perplexity.ai" }, "ai_assistant"],
  ["Gemini is AI, not Google search", { referrerHost: "gemini.google.com" }, "ai_assistant"],
  ["Google referrer", { referrerHost: "google.com" }, "organic_search"],
  ["Google Singapore referrer", { referrerHost: "google.com.sg" }, "organic_search"],
  ["Bing referrer", { referrerHost: "bing.com" }, "organic_search"],
  ["Instagram link wrapper", { referrerHost: "l.instagram.com" }, "organic_social"],
  ["Facebook mobile", { referrerHost: "m.facebook.com" }, "organic_social"],
  ["utm social post", { utmSource: "instagram", utmMedium: "social" }, "organic_social"],
  ["RedNote by name", { utmSource: "rednote" }, "organic_social"],
  ["newsletter", { utmSource: "newsletter", utmMedium: "email" }, "email"],
  ["paid search beats everything", { utmSource: "google", utmMedium: "cpc", referrerHost: "google.com" }, "paid"],
  ["paid ChatGPT is still paid", { utmSource: "chatgpt.com", utmMedium: "cpc" }, "paid"],
  ["unknown tagged source", { utmSource: "flyer-qr" }, "referral"],
  ["unknown website", { referrerHost: "example.com" }, "referral"],
  ["nothing at all", {}, "direct"],
  ["empty strings", { utmSource: "", utmMedium: "", referrerHost: "" }, "direct"],
];
for (const [name, input, expected] of CHANNEL_CASES) {
  check(`classifyChannel ${name}`, () => assert.equal(classifyChannel(input), expected));
}

check("referrerHostOf strips www and lowercases", () => {
  assert.equal(referrerHostOf("https://WWW.Google.com/search?q=x", ["ecostorage.sg"]), "google.com");
});
check("referrerHostOf drops our own site (with and without www)", () => {
  assert.equal(referrerHostOf("https://ecostorage.sg/?utm_source=chatgpt.com", ["ecostorage.sg"]), null);
  assert.equal(referrerHostOf("https://www.ecostorage.sg/", ["ecostorage.sg"]), null);
});
check("referrerHostOf handles junk", () => {
  assert.equal(referrerHostOf("not a url", ["ecostorage.sg"]), null);
  assert.equal(referrerHostOf(null, ["ecostorage.sg"]), null);
  assert.equal(referrerHostOf("", ["ecostorage.sg"]), null);
});
check("cleanTag rejects control characters and caps length", () => {
  assert.equal(cleanTag("a\u0000b"), null);
  assert.equal(cleanTag("  "), null);
  assert.equal(cleanTag(42), null);
  assert.equal(cleanTag("x".repeat(500))?.length, 120);
  assert.equal(cleanTag(" chatgpt.com "), "chatgpt.com");
});

// ---- proxy matcher must stay in step with BOT_RULES ------------------------
const proxySource = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
const patterns = [...proxySource.matchAll(/value:\s*"(\.\*\([^"]+\)\.\*)"/g)].map((m) => m[1]);
check("proxy.ts has both crawler user-agent matchers", () => assert.equal(patterns.length, 2));

const ruleTokens = BOT_RULES.map((r) => r.token).sort();
patterns.forEach((pattern, i) => {
  check(`matcher #${i + 1} lists exactly the BOT_RULES tokens`, () => {
    const tokens = pattern.slice(3, -3).split("|").sort(); // strip ".*(" and ").*"
    assert.deepEqual(tokens, ruleTokens);
  });
  check(`matcher #${i + 1} matches every bot and no browser (as Next anchors it)`, () => {
    const re = new RegExp(`^${pattern}$`);
    for (const [name, [, ua]] of Object.entries(BOT_UAS)) assert.ok(re.test(ua), `should match ${name}`);
    for (const rule of BOT_RULES) assert.ok(re.test(`Mozilla/5.0 (compatible; ${rule.token}/1.0)`), `should match ${rule.token}`);
    for (const ua of HUMAN_UAS) assert.ok(!re.test(ua), `should not match human UA: ${ua.slice(0, 40)}`);
  });
});

console.log(`${passed} checks passed${process.exitCode ? ", some FAILED" : ""}`);
