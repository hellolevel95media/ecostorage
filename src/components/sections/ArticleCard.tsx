import Image from "next/image";
import Link from "next/link";
import { MediaPlaceholder } from "@/components/ui/MediaPlaceholder";
import { formatDate } from "@/lib/format";
import type { ArticleCardData } from "@/types/database";

// Card widths: 78% of the screen in the phone carousel, 46% on tablets, then a
// grid whose cards never get wider than about 360px.
const CARD_IMAGE_SIZES = "(max-width: 639px) 78vw, (max-width: 1023px) 46vw, 360px";

export function ArticleCard({
  article,
  headingLevel: Heading = "h3",
  eager = false,
}: {
  article: ArticleCardData;
  headingLevel?: "h2" | "h3";
  /** Load the thumbnail immediately. Use for the first few cards on a page; the rest load as they scroll near. */
  eager?: boolean;
}) {
  return (
    <Link
      href={`/resources/${article.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-brand/40 hover:shadow-card-hover"
    >
      {article.thumbnail_url ? (
        <Image
          src={article.thumbnail_url}
          alt={article.title}
          width={640}
          height={360}
          sizes={CARD_IMAGE_SIZES}
          loading={eager ? "eager" : "lazy"}
          className="aspect-video w-full object-cover"
        />
      ) : (
        <MediaPlaceholder ratio="video" label={article.title} />
      )}
      <div className="flex flex-1 flex-col p-5">
        {article.category && (
          <span className="text-xs font-semibold tracking-wide text-brand-ink uppercase">
            {article.category}
          </span>
        )}
        <Heading className="mt-2 font-semibold group-hover:text-brand-ink">{article.title}</Heading>
        {article.excerpt && (
          <p className="mt-2 flex-1 text-sm text-foreground/70">{article.excerpt}</p>
        )}
        {article.published_at && (
          <p className="mt-4 text-xs text-foreground/60">
            {formatDate(article.published_at, article.locale)}
          </p>
        )}
      </div>
    </Link>
  );
}
