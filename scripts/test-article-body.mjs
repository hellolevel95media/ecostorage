// Checks for src/lib/article-body.ts (the article text parser).
// Run: node scripts/test-article-body.mjs   (Node 22.18+ strips the TypeScript types itself)
import assert from "node:assert/strict";
import { extractFaq, parseArticleBody, parseInline, stripInline } from "../src/lib/article-body.ts";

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
const types = (blocks) => blocks.map((b) => b.type);

// ---- headings glued to the next line (how the FAQ drafts are written) ------
const GLUED_FAQ = [
  "Intro paragraph.",
  "",
  "## Frequently asked questions",
  "",
  "### Can I work from home during HIP?",
  "It is possible, but vibration made it uncomfortable.",
  "",
  "### How long does drilling last?",
  "About ten working days.",
  "",
  "## Summary",
  "",
  "- One.",
  "- Two.",
].join("\n");

check("glued FAQ headings become subheading + paragraph blocks", () => {
  assert.deepEqual(types(parseArticleBody(GLUED_FAQ)), [
    "paragraph", "heading", "subheading", "paragraph", "subheading", "paragraph", "heading", "list",
  ]);
});
check("glued FAQ headings show no # characters in any block", () => {
  for (const b of parseArticleBody(GLUED_FAQ)) {
    const text = b.type === "list" ? b.items.join(" ") : b.text;
    assert.ok(!text.includes("#"), `leaked # in: ${text}`);
  }
});
check("glued FAQ is picked up for FAQ markup", () => {
  assert.deepEqual(extractFaq(parseArticleBody(GLUED_FAQ)), [
    { question: "Can I work from home during HIP?", answer: "It is possible, but vibration made it uncomfortable." },
    { question: "How long does drilling last?", answer: "About ten working days." },
  ]);
});
check("blank-line FAQ format still parses the same as before", () => {
  const spaced = GLUED_FAQ.replace(/\?\n(?=[A-Z])/g, "?\n\n");
  assert.deepEqual(parseArticleBody(spaced), parseArticleBody(GLUED_FAQ));
});
check("a heading in the middle of a chunk splits it into three blocks", () => {
  const blocks = parseArticleBody("Before the heading.\n## Middle\nAfter the heading.");
  assert.deepEqual(blocks, [
    { type: "paragraph", text: "Before the heading." },
    { type: "heading", text: "Middle" },
    { type: "paragraph", text: "After the heading." },
  ]);
});
check("heading glued to a bullet list keeps the list", () => {
  const blocks = parseArticleBody("## Summary\n- One.\n- Two.");
  assert.deepEqual(blocks, [
    { type: "heading", text: "Summary" },
    { type: "list", items: ["One.", "Two."] },
  ]);
});
check("Windows line endings parse the same", () => {
  assert.deepEqual(parseArticleBody(GLUED_FAQ.replace(/\n/g, "\r\n")), parseArticleBody(GLUED_FAQ));
});
check("a # that is not a heading is left alone", () => {
  const blocks = parseArticleBody("Unit #10-211 is on level 10.\nThe next line.\n\n#hashtag only");
  assert.deepEqual(types(blocks), ["paragraph", "paragraph"]);
});
check("media marker and plain paragraphs are unchanged", () => {
  assert.deepEqual(parseArticleBody("[[media:https://x.test/a.webp]]\n\nHello."), [
    { type: "media", url: "https://x.test/a.webp" },
    { type: "paragraph", text: "Hello." },
  ]);
});

// ---- inline: links and **bold** ---------------------------------------------
check("bold becomes a bold node", () => {
  assert.deepEqual(parseInline("**Writing on paper becomes difficult,** because the surface shakes."), [
    { type: "bold", text: "Writing on paper becomes difficult," },
    { type: "text", text: " because the surface shakes." },
  ]);
});
check("bold, link and text mix in order", () => {
  assert.deepEqual(parseInline("See **this** and [the guide](/resources/x) now"), [
    { type: "text", text: "See " },
    { type: "bold", text: "this" },
    { type: "text", text: " and " },
    { type: "link", text: "the guide", href: "/resources/x" },
    { type: "text", text: " now" },
  ]);
});
check("a link inside bold stays available as bold text for the renderer", () => {
  assert.deepEqual(parseInline("**[the guide](/resources/x)**"), [{ type: "bold", text: "[the guide](/resources/x)" }]);
});
check("unsafe link is left as plain text, as before", () => {
  assert.deepEqual(parseInline("[x](javascript:alert(1))"), [{ type: "text", text: "[x](javascript:alert(1))" }]);
});
check("a ** with no partner is left as text", () => {
  assert.deepEqual(parseInline("Costs 5 ** 3 only"), [{ type: "text", text: "Costs 5 ** 3 only" }]);
  assert.deepEqual(parseInline("**unclosed bold"), [{ type: "text", text: "**unclosed bold" }]);
});
check("stripInline removes bold and link markup", () => {
  assert.equal(stripInline("**Bold start.** Then [a link](/x) and **[linked bold](/y)**."), "Bold start. Then a link and linked bold.");
});
check("FAQ answers have no bold markers", () => {
  const faq = extractFaq(parseArticleBody("## Frequently asked questions\n\n### Q?\n**Yes.** Because [reasons](/r)."));
  assert.deepEqual(faq, [{ question: "Q?", answer: "Yes. Because reasons." }]);
});

console.log(`${passed} checks passed${process.exitCode ? ", some FAILED" : ""}`);
