// Replace one article's thumbnail with a new local file and delete the old upload.
//   node scripts/replace-article-thumbnail.mjs <slug> <file-in-content/articles/images> [--apply]
// Dry run by default. Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY
// (or SUPABASE_SERVICE_ROLE_KEY) in .env.local. Secrets are never printed.

import { readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [slug, file] = process.argv.slice(2);
const apply = process.argv.includes("--apply");
if (!slug || !file) {
  console.error("Usage: node scripts/replace-article-thumbnail.mjs <slug> <image file> [--apply]");
  process.exit(1);
}

const envPath = join(root, ".env.local");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, key, { auth: { persistSession: false } });

const imgPath = join(root, "content", "articles", "images", file);
if (!existsSync(imgPath)) throw new Error(`missing ${imgPath}`);

const { data: article, error } = await supabase.from("articles").select("id, thumbnail_url").eq("slug", slug).single();
if (error || !article) throw new Error(`article ${slug} not found`);
const marker = "/storage/v1/object/public/media/";
const oldPath = article.thumbnail_url?.includes(marker) ? decodeURIComponent(article.thumbnail_url.split(marker)[1]) : null;
console.log(`${slug}: old ${oldPath ?? "(none or external)"} -> new ${file}`);
if (!apply) {
  console.log("DRY RUN (add --apply)");
  process.exit(0);
}

const newPath = `${Date.now()}-${file.replace(/^\d\d-/, "")}`;
const { error: upErr } = await supabase.storage
  .from("media")
  .upload(newPath, readFileSync(imgPath), { contentType: "image/webp", cacheControl: "31536000", upsert: false });
if (upErr) throw new Error(`upload failed: ${upErr.message}`);
const { data: oldAsset } = oldPath
  ? await supabase.from("media_assets").select("alt_text").eq("file_path", oldPath).maybeSingle()
  : { data: null };
const { error: mErr } = await supabase.from("media_assets").insert({
  file_name: file.replace(/^\d\d-/, ""),
  file_path: newPath,
  file_type: "image/webp",
  file_size: statSync(imgPath).size,
  alt_text: oldAsset?.alt_text ?? null,
});
if (mErr) throw new Error(`media_assets insert failed: ${mErr.message}`);
const newUrl = supabase.storage.from("media").getPublicUrl(newPath).data.publicUrl;
const { error: uErr } = await supabase.from("articles").update({ thumbnail_url: newUrl }).eq("id", article.id);
if (uErr) throw new Error(`article update failed: ${uErr.message}`);

if (oldPath) {
  const { error: rmErr } = await supabase.storage.from("media").remove([oldPath]);
  if (rmErr) console.log(`old file not removed: ${rmErr.message}`);
  await supabase.from("media_assets").delete().eq("file_path", oldPath);
}
console.log(`done: ${newUrl}`);
