// PLT-AC-122. Detail lookup, head rewrite, sitemap merge, and Atom feed.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildAtom,
  decideDetail,
  mergeSitemap,
  metaFromEntry,
  missingMeta,
  rewriteDetailHtml
} from "../../functions/_lib/detail-meta.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function fail(message) {
  console.error(`FAIL test-detail-meta: ${message}`);
  process.exit(1);
}

const shell = `<!DOCTYPE html>
<html lang="en">
<head>
  <title>Articles | A. Example</title>
  <meta name="description" content="Listing description" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://example.org/pages/articles/" />
  <meta property="og:title" content="Articles | A. Example" />
  <meta property="og:description" content="Listing description" />
  <meta property="og:image" content="https://example.org/assets/images/og-default-dark.png" />
  <meta name="image" content="https://example.org/assets/images/og-default-dark.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:type" content="image/png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="Articles | A. Example" />
  <meta name="twitter:description" content="Listing description" />
  <meta name="twitter:image" content="https://example.org/assets/images/og-default-dark.png" />
  <link rel="canonical" href="https://example.org/pages/articles/" />
</head>
<body class="bg-background">
  <h1>Articles</h1>
</body>
</html>
`;

const config = {
  origin: "https://example.org",
  siteSuffix: " | A. Example",
  contentBase: "https://cdn.example.com",
  siteName: "Ada Example"
};

const article = {
  slug: "2026-04-02-ai-agents",
  key: "ai-agents",
  title: "Spec & \"quotes\"",
  url: "/articles/2026-04-02-ai-agents/",
  collection: "articles",
  type: "articles",
  language: "enus",
  description: "A precise spec.",
  excerpt: "Lead that should not win.",
  date: "2026-04-02",
  last_updated: "2026-10-30",
  thumbnail: "/media/images/covers/spec.png",
  aliases: ["ai-agents", "20260402-ai-agents"]
};

const post = {
  slug: "2026-01-02-note",
  key: "note",
  title: "A short draft note",
  url: "/posts/2026-01-02-note/",
  collection: "posts",
  language: "ptbr",
  excerpt: "The lead is the excerpt.",
  date: "2026-01-02",
  thumbnail: "https://images.example/cover.jpg"
};

const project = {
  slug: "demo-kit",
  key: "demo-kit",
  title: "Demo Kit",
  url: "/projects/demo-kit/",
  collection: "projects",
  description: "",
  excerpt: "A portfolio project.",
  date: "2025-01-01"
};

const product = {
  slug: "ledger-tool",
  key: "ledger-tool",
  title: "Ledger Tool",
  url: "/products/ledger-tool/",
  collection: "products",
  date: "2024-05-01"
};

const entries = [article, post, project, product];

const hit = decideDetail("/articles/2026-04-02-ai-agents/", entries);
if (hit.kind !== "hit" || hit.entry.slug !== article.slug) fail(`canonical article was ${hit.kind}`);

const alias = decideDetail("/articles/ai-agents", entries);
if (alias.kind !== "redirect" || alias.status !== 301 || alias.location !== article.url) {
  fail(`alias decision ${JSON.stringify(alias)}`);
}

const blog = decideDetail("/blog/2026-01-02-note/", entries);
if (blog.kind !== "redirect" || blog.location !== post.url) fail(`blog prefix ${JSON.stringify(blog)}`);

const missing = decideDetail("/articles/not-a-page/", entries);
if (missing.kind !== "missing") fail(`unknown slug was ${missing.kind}`);

const down = decideDetail("/projects/demo-kit/", null);
if (down.kind !== "unavailable") fail(`failed index was ${down.kind}`);

const other = decideDetail("/projects/ai-agents/", entries);
if (other.kind !== "missing") fail("an article key must not open a project");

const ignore = decideDetail("/pages/articles/", entries);
if (ignore.kind !== "ignore") fail(`listing path was ${ignore.kind}`);

const explicit = decideDetail("/articles/old-name/", [], {
  redirects: [{ from: "/articles/old-name", to: "/articles/new-name/", status: 301 }]
});
if (explicit.kind !== "redirect" || explicit.location !== "/articles/new-name/") {
  fail(`explicit redirect ${JSON.stringify(explicit)}`);
}

const dollar = rewriteDetailHtml(shell, metaFromEntry({ ...article, title: "Cost $100" }, config));
if (!dollar.includes("<title>Cost $100 | A. Example</title>")) fail(`dollar title was rewritten wrong:\n${dollar.match(/<title>[\s\S]*?<\/title>/)}`);

const meta = metaFromEntry(article, config);
const html = rewriteDetailHtml(shell, meta);
if (!html.includes("<title>Spec &amp; &quot;quotes&quot; | A. Example</title>") &&
    !html.includes("<title>Spec &amp; \"quotes\" | A. Example</title>")) {
  fail(`title was not rewritten:\n${html.match(/<title>[\s\S]*?<\/title>/)}`);
}
if (!html.includes('property="og:title" content="Spec &amp; &quot;quotes&quot; | A. Example"')) {
  fail("og:title was not the entry title");
}
if (!html.includes('name="description" content="A precise spec."')) fail("description was not the editorial lead");
if (html.includes("Lead that should not win.")) fail("excerpt replaced a present description");
if (!html.includes('rel="canonical" href="https://example.org/articles/2026-04-02-ai-agents/"')) {
  fail("canonical was not the entry URL");
}
if (!html.includes('property="og:url" content="https://example.org/articles/2026-04-02-ai-agents/"')) {
  fail("og:url was not the entry URL");
}
if (!html.includes('property="og:type" content="article"')) fail("article og:type");
if (!html.includes('property="og:image" content="https://cdn.example.com/media/images/covers/spec.png"')) {
  fail("thumbnail was not prefixed with the content base");
}
if (!html.includes('property="og:image:width" content="1200"')) fail("og:image:width was rewritten");
if (!html.includes('property="og:image:type" content="image/png"')) fail("image type");
if (!html.includes('name="twitter:title" content="Spec &amp; &quot;quotes&quot; | A. Example"')) fail("twitter:title");
if (!html.includes('lang="en"')) fail("enus did not map to en");
if (!html.includes('property="article:published_time" content="2026-04-02"')) fail("published time");
if (!html.includes('property="article:modified_time" content="2026-10-30"')) fail("modified time");
if (!html.includes('"@type":"Article"')) fail("Article JSON-LD");
if (!html.includes('class="pandorga-static-summary"') || !html.includes("A precise spec.")) {
  fail("noscript summary missing");
}
if ((html.match(/<h1>/g) || []).length !== 1) fail("the rewrite added an h1");

const postHtml = rewriteDetailHtml(shell, metaFromEntry(post, config));
if (!postHtml.includes('lang="pt-BR"')) fail(`post lang:\n${postHtml.slice(0, 80)}`);
if (!postHtml.includes('"@type":"BlogPosting"')) fail("BlogPosting JSON-LD");
if (!postHtml.includes("The lead is the excerpt.")) fail("empty description did not fall back to the excerpt");
if (!postHtml.includes('property="og:image" content="https://images.example/cover.jpg"')) fail("absolute thumbnail");
if (!postHtml.includes('property="og:image:type" content="image/jpeg"')) fail("jpeg type");

const projectHtml = rewriteDetailHtml(shell, metaFromEntry(project, config));
if (!projectHtml.includes('property="og:type" content="website"')) fail("project og:type");
if (projectHtml.includes("article:published_time")) fail("project wrote article times");
if (!projectHtml.includes('"@type":"CreativeWork"')) fail("project JSON-LD");

const missingHtml = rewriteDetailHtml(shell, missingMeta(config));
if (!missingHtml.includes("<title>Page not found | A. Example</title>")) fail("404 title");
if (!missingHtml.includes('name="robots" content="noindex"')) fail("404 robots");
if (!missingHtml.includes('rel="canonical" href="https://example.org/pages/articles/"')) {
  fail("404 changed the listing canonical");
}
if (missingHtml.includes('"@type":"Article"')) fail("404 wrote detail JSON-LD");

const sitemap = mergeSitemap(
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.org/</loc></url>
  <url><loc>https://example.org/pages/articles/</loc></url>
</urlset>
`,
  "https://example.org",
  entries
);
for (const path of [article.url, post.url, project.url, product.url, "/", "/pages/articles/"]) {
  const loc = path.startsWith("http") ? path : `https://example.org${path}`;
  if (!sitemap.includes(`<loc>${loc}</loc>`)) fail(`sitemap missing ${loc}`);
}
if (!sitemap.includes("<lastmod>2026-10-30</lastmod>")) fail("sitemap lastmod");

const feed = buildAtom("https://example.org", entries, "Ada Example");
if (!feed.includes('xmlns="http://www.w3.org/2005/Atom"')) fail("feed namespace");
if (!feed.includes("<title>Ada Example</title>")) fail("feed title");
if (!feed.includes("<id>https://example.org/feed.xml</id>")) fail("feed id");
const entryIds = [...feed.matchAll(/<entry>[\s\S]*?<id>([^<]+)<\/id>/g)].map((match) => match[1]);
if (entryIds.join(",") !== [
  "https://example.org/articles/2026-04-02-ai-agents/",
  "https://example.org/posts/2026-01-02-note/",
  "https://example.org/projects/demo-kit/"
].join(",")) {
  fail(`feed order ${entryIds.join(",")}`);
}
if (feed.includes("/products/")) fail("feed listed a product");
if (!feed.includes("<summary>A precise spec.</summary>")) fail("feed summary");
if (!feed.includes("Spec &amp; \"quotes\"") && !feed.includes("Spec &amp; &quot;quotes&quot;")) {
  fail("feed did not escape the title");
}

const handler = readFileSync(join(root, "functions/_lib/detail-handler.js"), "utf8");
for (const token of ["writing_index.json", "if-none-match", "if-modified-since", "status === 404", "ASSETS.fetch", "x-pandorga-asset"]) {
  if (!handler.includes(token)) fail(`handler missing ${token}`);
}
for (const file of [
  "functions/articles/[slug].js",
  "functions/posts/[slug].js",
  "functions/blog/[slug].js",
  "functions/projects/[slug].js",
  "functions/products/[slug].js",
  "functions/sitemap.xml.js",
  "functions/feed.xml.js"
]) {
  const source = readFileSync(join(root, file), "utf8");
  if (!source.includes("export function onRequest")) fail(`${file} does not export onRequest`);
}

console.log("PASS test-detail-meta");
