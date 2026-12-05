# Detail metadata for crawlers

## Intent

Link-preview clients and readers without JavaScript receive the listing
shell for every article, post, project, and product URL. The shell's
title, description, canonical link, and social tags name the collection
("Articles"), the sitemap lists only the shell pages, an unknown slug
returns 200, and the site publishes no feed.

The shell stays one document per collection. The entry body stays in the
content JSON and is still drawn by the runtime. What changes is the
response a client gets for a detail URL: the head describes that entry,
an unknown slug is a real 404, and the sitemap and feed list the entries
the content index already publishes.

## Why this shape

1.7.2 wrote one HTML file per entry and dropped the splat rewrites. A
text published only to the content store then 404ed, because Pages does
not rebuild when content changes. 1.7.3 put the shell back.

A build-time page would go stale the same way. The content index
(`data/writing_index.json`) is already published with the title,
description, excerpt, canonical path, aliases, dates, language, and
thumbnail. A Pages Function reads that index when the request arrives,
so a content publish updates previews, the sitemap, and the feed without
a shell rebuild.

The function fetches the listing shell with the assets binding and
rewrites the head. It does not write a second HTML document into the
build, and it does not render the Markdown body. A short noscript
summary (the title and the lead) is inserted for clients that do not run
the runtime. The lead is the editorial description, or the excerpt when
the description is empty. Both fields are already on the index record.

`listing_index.json` is the wrong file for this lookup. It omits
aliases, and detail routes already resolve old slugs from
`writing_index.json`.

On Cloudflare, a Function handles the request before `_redirects`, and
Pages does not apply `_redirects` to a path a Function serves. The splat
200 lines stay in the published `_redirects` for a host that does not
run the function. The function itself returns the shell, the 301, or
the 404.

The Jekyll build also writes detail URLs into `sitemap.xml` and writes
`feed.xml` when the writing index is in the build. That covers a static
host and the moment a shell is built. On Pages the function replaces
both URLs with the live index, so an entry published after the build is
still listed.

## Scope

In:

- Detail paths `/articles/:slug`, `/posts/:slug`, `/blog/:slug`,
  `/projects/:slug`, and `/products/:slug`, with or without a trailing
  slash.
- Head tags on a hit: `title`, meta description, canonical, `og:type`,
  `og:url`, `og:title`, `og:description`, `og:image` (when the entry has
  a thumbnail), Twitter title, description, and image, `html` `lang`
  when the entry language maps to a BCP-47 tag, `article:published_time`
  and `article:modified_time` for articles and posts, and an Article,
  BlogPosting, or CreativeWork JSON-LD block.
- A noscript summary with the title and the lead.
- 301 from an alias, from a dated-slug prefix that matches `key`, and
  from `/blog/:slug` to the canonical `/posts/:slug/` path.
- 301 for an explicit 3xx rule in `_redirects` whose source is one of
  those detail paths. `pandorga install-functions` copies those rules
  into the function config. Splat 200 lines are not copied.
- 404 when the index loads and the slug is not in that collection.
- The listing shell with status 200 when the index cannot be loaded.
- `/sitemap.xml` merges the built sitemap with every detail URL in the
  index.
- `/feed.xml` is an Atom feed of articles, posts, and projects.
- The same lookup during `jekyll serve` when
  `data/writing_index.json` is in the site output. The head rewrite
  uses the same module as the function and needs Node on `PATH`. Status
  codes do not.

Out:

- A static HTML page per entry. The build writes none.
- Rendering the Markdown body at the edge.
- Security response headers. The function copies the listing shell
  asset's headers (except `content-length`, `content-encoding`, and
  `etag`) onto the rewritten response. Pages does not apply `_headers`
  to a response a Function returns. A `_headers` rule that matches only
  the detail path does not travel with the shell asset.
- Replacing the client runtime. After load, the runtime still sets the
  title, canonical link, and `og:url` from the entry.

## Acceptance criteria

- `PLT-AC-122` Detail responses describe the entry, unknown slugs are
  404, and the sitemap and feed list the index.
  1. **Hit.** When the slug is the canonical record in that collection,
     the response status is 200 and the HTML title is the entry title
     plus the site suffix. The canonical link and `og:url` are the
     absolute canonical path. `og:title`, `og:description`,
     `twitter:title`, and `twitter:description` carry the same title and
     the lead. `og:type` is `article` for an article or a post and
     `website` for a project or a product. A thumbnail becomes
     `og:image` and `twitter:image`. The noscript summary contains the
     title and the lead. The shell document is still the listing shell:
     the build has no `index.html` at the detail path.
  2. **Alias.** When the slug is an alias, or the path is `/blog/:slug`
     for a post whose canonical path is `/posts/:slug/`, the response
     status is 301 and `Location` is the canonical path.
  3. **Miss.** When the index is an array and the slug is absent from
     that collection, the response status is 404, the title is
     "Page not found" plus the site suffix, and the robots tag is
     `noindex`.
  4. **Index down.** When the index request fails or the body is not an
     array, a detail URL is the listing shell with status 200.
  5. **Sitemap.** `/sitemap.xml` contains every `loc` from the built
     sitemap and a `loc` for every index record that has a `url`.
     A date on the record is a `lastmod` of `YYYY-MM-DD`.
  6. **Feed.** `/feed.xml` is an Atom feed. It lists articles, posts,
     and projects, newest first, and omits products. Each entry has a
     title, an `id`, an `updated` timestamp, an alternate link, and a
     summary when the record has a lead. The shell links
     `rel="alternate"` to `/feed.xml`.
  7. **Build.** `jekyll build` still writes no detail HTML page. When
     the writing index is present it adds those URLs to `sitemap.xml`
     and writes `feed.xml`. The published `_redirects` still contains
     the splat 200 lines. The source `_redirects` is not edited.
  8. **Language.** `en` and `enus` set `lang="en"`. `pt`, `ptbr`, and
     `pt-BR` set `lang="pt-BR"`. `fr` and `es` set `fr` and `es`. An
     empty language leaves `lang` as the shell wrote it.

## Constraints

- No Node build step for the shell. The function is plain JavaScript
  copied by `pandorga install-functions`.
- The function must not embed a bucket host, an owner name, or a site
  URL. `install-functions` writes `functions/_lib/site-config.js` from
  the site `_config.yml` at build time.
- Title suffix matches the shell: ` | ` plus `identity.short_name`,
  then `identity.name`, then `author`.
- Image URLs follow the shell. An absolute thumbnail is used as given.
  A thumbnail that contains `media/` is prefixed with the content base
  when that base is set. Anything else is prefixed with the site origin.
- The index is cached for 60 seconds. A failed fetch is not cached, so
  the next request tries again.
- The shell asset is fetched without the client's `If-None-Match` and
  `If-Modified-Since` headers, and the response drops the shell `etag`,
  so one entry cannot be revalidated as another.

## Verification

- `scripts/test/test-detail-meta.mjs` checks the lookup, the rewrite,
  the sitemap merge, and the feed.
- `scripts/test/test-detail-meta.rb` checks the Ruby lookup, the built
  feed and sitemap helpers, the install-time config, and that the Ruby
  feed lists the same links as the function.
- `scripts/test/test-examples-build.rb` checks that the example build
  lists detail URLs, writes a feed, links the feed, and still writes no
  detail HTML page.
- `scripts/test/test-discovery.rb` checks that the splat rewrites and
  the shell/content split remain.
