/**
 * Detail-URL lookup, head rewrite, sitemap merge, and Atom feed.
 * Spec: docs/features/detail-metadata.md (PLT-AC-122).
 * No network and no Cloudflare bindings. The Pages handler imports this.
 */

const ROUTES = [
  ["/articles/", "articles", "/pages/articles/"],
  ["/posts/", "posts", "/pages/blog/"],
  ["/blog/", "posts", "/pages/blog/"],
  ["/projects/", "projects", "/pages/projects/"],
  ["/products/", "products", "/pages/cv/"]
];

const FEED_COLLECTIONS = new Set(["articles", "posts", "projects"]);
const EPOCH = "1970-01-01T00:00:00Z";

export function normalizePath(path) {
  let value = String(path || "").split("?")[0].split("#")[0];
  if (!value.startsWith("/")) value = `/${value}`;
  if (!value.endsWith("/")) value = `${value}/`;
  return value;
}

export function matchDetailPath(pathname) {
  const normalized = normalizePath(pathname);
  for (const [prefix, collection, shell] of ROUTES) {
    if (!normalized.startsWith(prefix)) continue;
    const rest = normalized.slice(prefix.length).replace(/\/$/, "");
    if (!rest || rest.includes("/")) return null;
    let slug = rest;
    try {
      slug = decodeURIComponent(rest);
    } catch (_error) {
      return null;
    }
    if (!slug || slug.includes("/") || slug.includes("\\") || slug.startsWith(".")) return null;
    return { collection, slug, shell, prefix };
  }
  return null;
}

export function collectionOf(entry) {
  if (!entry || typeof entry !== "object") return "";
  return String(entry.collection || entry.type || "");
}

export function resolveEntry(entries, slug, collection) {
  const items = (Array.isArray(entries) ? entries : []).filter((entry) => collectionOf(entry) === collection);
  const exact = items.find((entry) => entry.slug === slug);
  if (exact) return exact;
  const aliased = items.find((entry) => Array.isArray(entry.aliases) && entry.aliases.includes(slug));
  if (aliased) return aliased;
  const stripped = String(slug || "").replace(/^(?:\d{4}-\d{2}-\d{2}-|\d{8}-)/, "");
  if (!stripped || stripped === slug) return null;
  return items.find((entry) => entry.key === stripped) || null;
}

export function decideDetail(pathname, entries, options = {}) {
  const match = matchDetailPath(pathname);
  if (!match) return { kind: "ignore" };

  const requested = normalizePath(pathname);
  for (const rule of options.redirects || []) {
    if (!rule || !rule.from || !rule.to) continue;
    if (normalizePath(rule.from) !== requested) continue;
    const status = Number(rule.status) || 301;
    return { kind: "redirect", status, location: String(rule.to), shell: match.shell };
  }

  if (!Array.isArray(entries)) return { kind: "unavailable", shell: match.shell };

  const entry = resolveEntry(entries, match.slug, match.collection);
  if (!entry) return { kind: "missing", shell: match.shell };

  const canonical = normalizePath(entry.url || "");
  if (canonical && canonical !== "/" && requested !== canonical) {
    return { kind: "redirect", status: 301, location: entry.url, entry, shell: match.shell };
  }
  return { kind: "hit", entry, shell: match.shell };
}

export function htmlLang(language) {
  const compact = String(language || "").trim().toLowerCase().replace(/[_-]/g, "");
  if (!compact) return "";
  const primary = compact.slice(0, 2);
  if (primary === "en") return "en";
  if (primary === "pt") return "pt-BR";
  if (primary === "fr") return "fr";
  if (primary === "es") return "es";
  return "";
}

export function isoDate(value) {
  const text = String(value || "").trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

export function rfc3339(value) {
  const day = isoDate(value);
  return day ? `${day}T00:00:00Z` : "";
}

export function absoluteUrl(origin, path) {
  const value = String(path || "");
  if (/^https?:\/\//i.test(value)) return value;
  const base = String(origin || "").replace(/\/$/, "");
  const withSlash = value.startsWith("/") ? value : `/${value}`;
  return `${base}${withSlash}`;
}

export function entryDescription(entry) {
  const editorial = String((entry && entry.description) || "").trim();
  if (editorial) return editorial;
  return String((entry && entry.excerpt) || "").trim();
}

export function absoluteImage(image, origin, contentBase) {
  const value = String(image || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  const base = String(contentBase || "").replace(/\/$/, "");
  if (base && value.includes("media/")) {
    return value.startsWith("/") ? `${base}${value}` : `${base}/${value}`;
  }
  return absoluteUrl(origin, value.startsWith("/") ? value : `/${value}`);
}

export function imageMime(url) {
  const ext = String(url || "").split("?")[0].split(".").pop().toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return "image/png";
}

export function metaFromEntry(entry, config = {}) {
  const suffix = config.siteSuffix || "";
  const title = String(entry.title || entry.slug || "Untitled").trim() || "Untitled";
  const description = entryDescription(entry);
  const path = normalizePath(entry.url || "/");
  const canonical = absoluteUrl(config.origin || "", path);
  const collection = collectionOf(entry);
  const ogType = collection === "articles" || collection === "posts" ? "article" : "website";
  const image = absoluteImage(entry.thumbnail, config.origin || "", config.contentBase || "");
  const lang = htmlLang(entry.language);
  const schemaType = collection === "posts" ? "BlogPosting" : collection === "articles" ? "Article" : "CreativeWork";
  return {
    found: true,
    title: `${title}${suffix}`,
    description,
    canonical,
    ogType,
    image,
    lang,
    published: isoDate(entry.date),
    modified: isoDate(entry.last_updated) || isoDate(entry.date),
    schemaType,
    headline: title,
    summaryTitle: title,
    summaryLead: description
  };
}

export function missingMeta(config = {}) {
  const suffix = config.siteSuffix || "";
  return {
    found: false,
    title: `Page not found${suffix}`,
    description: "No page is published at this address.",
    robots: "noindex",
    summaryTitle: "Page not found",
    summaryLead: "No page is published at this address."
  };
}

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function unescapeXml(value) {
  return String(value)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&amp;/g, "&");
}

function replaceTitle(html, title) {
  if (!/<title\b/i.test(html)) return html;
  const tag = `<title>${escapeHtml(title)}</title>`;
  return html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, () => tag);
}

function setMeta(html, attr, key, content) {
  const pattern = new RegExp(
    `<meta\\b[^>]*\\b${attr}\\s*=\\s*["']${escapeRegExp(key)}["'][^>]*>`,
    "i"
  );
  const tag = `<meta ${attr}="${escapeAttr(key)}" content="${escapeAttr(content)}" />`;
  if (pattern.test(html)) return html.replace(pattern, () => tag);
  return html.replace(/<\/head>/i, () => `${tag}\n</head>`);
}

function setCanonical(html, href) {
  const pattern = /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i;
  const tag = `<link rel="canonical" href="${escapeAttr(href)}" />`;
  if (pattern.test(html)) return html.replace(pattern, () => tag);
  return html.replace(/<\/head>/i, () => `${tag}\n</head>`);
}

function setLang(html, lang) {
  if (!lang) return html;
  return html.replace(/<html\b([^>]*)>/i, (_full, attrs) => {
    if (/\blang\s*=/.test(attrs)) {
      const replaced = attrs.replace(/\blang\s*=\s*["'][^"']*["']/, `lang="${escapeAttr(lang)}"`);
      return `<html${replaced}>`;
    }
    return `<html lang="${escapeAttr(lang)}"${attrs}>`;
  });
}

function insertSummary(html, title, lead) {
  if (!title || html.includes("pandorga-static-summary")) return html;
  const text = lead ? `<strong>${escapeHtml(title)}</strong> ${escapeHtml(lead)}` : `<strong>${escapeHtml(title)}</strong>`;
  const block = `<noscript><p class="pandorga-static-summary">${text}</p></noscript>`;
  if (/<body\b[^>]*>/i.test(html)) {
    return html.replace(/<body\b[^>]*>/i, (open) => `${open}\n${block}`);
  }
  return html;
}

function jsonLdScript(meta) {
  const data = {
    "@context": "https://schema.org",
    "@type": meta.schemaType || "CreativeWork",
    headline: meta.headline || meta.title,
    url: meta.canonical
  };
  if (meta.description) data.description = meta.description;
  if (meta.published) data.datePublished = meta.published;
  if (meta.modified) data.dateModified = meta.modified;
  if (meta.image) data.image = meta.image;
  if (meta.lang) data.inLanguage = meta.lang;
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">${json}</script>`;
}

export function rewriteDetailHtml(html, meta) {
  let next = String(html || "");
  if (!meta) return next;
  if (meta.title) {
    next = replaceTitle(next, meta.title);
    next = setMeta(next, "property", "og:title", meta.title);
    next = setMeta(next, "name", "twitter:title", meta.title);
  }
  if (meta.description) {
    next = setMeta(next, "name", "description", meta.description);
    next = setMeta(next, "property", "og:description", meta.description);
    next = setMeta(next, "name", "twitter:description", meta.description);
  }
  if (meta.ogType) next = setMeta(next, "property", "og:type", meta.ogType);
  if (meta.canonical) {
    next = setCanonical(next, meta.canonical);
    next = setMeta(next, "property", "og:url", meta.canonical);
  }
  if (meta.image) {
    next = setMeta(next, "property", "og:image", meta.image);
    next = setMeta(next, "name", "image", meta.image);
    next = setMeta(next, "name", "twitter:image", meta.image);
    next = setMeta(next, "property", "og:image:type", imageMime(meta.image));
  }
  if (meta.lang) next = setLang(next, meta.lang);
  if (meta.robots) next = setMeta(next, "name", "robots", meta.robots);
  if (meta.found !== false && meta.ogType === "article") {
    if (meta.published) next = setMeta(next, "property", "article:published_time", meta.published);
    if (meta.modified) next = setMeta(next, "property", "article:modified_time", meta.modified);
  }
  if (meta.found !== false && meta.canonical) {
    const script = jsonLdScript(meta);
    next = next.replace(/<\/head>/i, () => `${script}\n</head>`);
  }
  if (meta.summaryTitle) next = insertSummary(next, meta.summaryTitle, meta.summaryLead || "");
  return next;
}

export function mergeSitemap(staticXml, origin, entries) {
  const locs = new Map();
  const text = String(staticXml || "");
  const pattern = /<loc>([^<]+)<\/loc>/g;
  let match = pattern.exec(text);
  while (match) {
    const loc = unescapeXml(match[1].trim());
    if (loc && !locs.has(loc)) locs.set(loc, "");
    match = pattern.exec(text);
  }
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || !entry.url) continue;
    const loc = absoluteUrl(origin, normalizePath(entry.url));
    const lastmod = isoDate(entry.last_updated) || isoDate(entry.date) || "";
    const previous = locs.get(loc);
    if (previous == null || (lastmod && !previous)) locs.set(loc, lastmod);
  }
  const body = [...locs.entries()].map(([loc, lastmod]) => {
    const locXml = `<loc>${escapeXml(loc)}</loc>`;
    const mod = lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : "";
    return `  <url>${locXml}${mod}</url>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function feedEntries(entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && entry.url && FEED_COLLECTIONS.has(collectionOf(entry)))
    .slice()
    .sort((a, b) => {
      const left = isoDate(a.last_updated) || isoDate(a.date) || "";
      const right = isoDate(b.last_updated) || isoDate(b.date) || "";
      if (left !== right) return right < left ? -1 : 1;
      return String(a.url).localeCompare(String(b.url));
    });
}

export function buildAtom(origin, entries, siteName) {
  const base = String(origin || "").replace(/\/$/, "");
  const feedUrl = absoluteUrl(base, "/feed.xml");
  const home = absoluteUrl(base, "/");
  const title = String(siteName || "").trim() || "Site";
  const items = feedEntries(entries);
  const stamps = items.map((entry) => rfc3339(entry.last_updated) || rfc3339(entry.date)).filter(Boolean);
  const updated = stamps.sort().reverse()[0] || EPOCH;
  const entriesXml = items.map((entry) => {
    const link = absoluteUrl(base, normalizePath(entry.url));
    const entryTitle = String(entry.title || entry.slug || "Untitled").trim() || "Untitled";
    const summary = entryDescription(entry);
    const when = rfc3339(entry.last_updated) || rfc3339(entry.date) || EPOCH;
    const summaryXml = summary ? `\n    <summary>${escapeXml(summary)}</summary>` : "";
    return [
      "  <entry>",
      `    <title>${escapeXml(entryTitle)}</title>`,
      `    <id>${escapeXml(link)}</id>`,
      `    <updated>${when}</updated>`,
      `    <link rel="alternate" href="${escapeXml(link)}"/>${summaryXml}`,
      "  </entry>"
    ].join("\n");
  }).join("\n");
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<feed xmlns="http://www.w3.org/2005/Atom">`,
    `  <title>${escapeXml(title)}</title>`,
    `  <id>${escapeXml(feedUrl)}</id>`,
    `  <updated>${updated}</updated>`,
    `  <link rel="self" href="${escapeXml(feedUrl)}"/>`,
    `  <link rel="alternate" href="${escapeXml(home)}"/>`,
    `  <author><name>${escapeXml(title)}</name></author>`,
    entriesXml,
    `</feed>`,
    ""
  ].filter((line) => line !== "").join("\n");
}
