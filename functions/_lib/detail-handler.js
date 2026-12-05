/**
 * Pages Function for detail URLs, the sitemap, and the Atom feed.
 * Spec: docs/features/detail-metadata.md (PLT-AC-122).
 */

import {
  buildAtom,
  decideDetail,
  mergeSitemap,
  metaFromEntry,
  missingMeta,
  rewriteDetailHtml
} from "./detail-meta.mjs";
import { siteConfig } from "./site-config.js";

const INDEX_PATH = "/data/writing_index.json";
const INDEX_TTL_MS = 60_000;
const ASSET_HEADER = "x-pandorga-asset";

let memory = { key: "", at: 0, entries: null };

function resolveConfig(requestUrl) {
  const configured = String(siteConfig.origin || "").replace(/\/$/, "");
  return {
    contentBase: String(siteConfig.contentBase || "").replace(/\/$/, ""),
    origin: configured || requestUrl.origin,
    siteName: siteConfig.siteName || "",
    siteSuffix: siteConfig.siteSuffix || "",
    redirects: Array.isArray(siteConfig.redirects) ? siteConfig.redirects : []
  };
}

function assetRequest(context, pathname) {
  const url = new URL(pathname, context.request.url);
  const headers = new Headers(context.request.headers);
  headers.delete("if-none-match");
  headers.delete("if-modified-since");
  headers.set(ASSET_HEADER, "1");
  return new Request(url, { method: "GET", headers });
}

async function fetchAsset(context, pathname) {
  return context.env.ASSETS.fetch(assetRequest(context, pathname));
}

async function loadEntries(context, requestUrl) {
  const config = resolveConfig(requestUrl);
  const indexUrl = config.contentBase
    ? `${config.contentBase}${INDEX_PATH}`
    : new URL(INDEX_PATH, requestUrl).toString();
  const now = Date.now();
  if (memory.key === indexUrl && Array.isArray(memory.entries) && now - memory.at < INDEX_TTL_MS) {
    return memory.entries;
  }

  try {
    let response;
    if (!config.contentBase) {
      response = await fetchAsset(context, INDEX_PATH);
    } else {
      const cache = caches.default;
      const cacheKey = new Request(indexUrl, { method: "GET" });
      response = await cache.match(cacheKey);
      if (!response) {
        response = await fetch(indexUrl, {
          headers: {
            accept: "application/json",
            "user-agent": "Mozilla/5.0 (compatible; pandorga-detail/1.0)"
          }
        });
        if (response.ok) {
          const stored = new Response(response.clone().body, {
            status: response.status,
            headers: { "content-type": "application/json", "cache-control": "public, max-age=60" }
          });
          context.waitUntil(cache.put(cacheKey, stored));
        }
      }
    }
    if (!response || !response.ok) return null;
    const data = await response.json();
    if (!Array.isArray(data)) return null;
    memory = { key: indexUrl, at: now, entries: data };
    return data;
  } catch (_error) {
    return null;
  }
}

function htmlResponse(assetResponse, html, status) {
  const headers = new Headers(assetResponse.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "public, max-age=60");
  if (status === 404) headers.set("x-robots-tag", "noindex");
  return new Response(html, { status, headers });
}

function locationHeader(requestUrl, location) {
  if (/^https?:\/\//i.test(location)) return location;
  return new URL(location, requestUrl.origin).toString();
}

export async function onDetailRequest(context) {
  const requestUrl = new URL(context.request.url);
  const config = resolveConfig(requestUrl);
  const entries = await loadEntries(context, requestUrl);
  const decision = decideDetail(requestUrl.pathname, entries, { redirects: config.redirects });
  if (decision.kind === "ignore") return context.next();
  if (decision.kind === "redirect") {
    return new Response(null, {
      status: decision.status || 301,
      headers: {
        location: locationHeader(requestUrl, decision.location),
        "cache-control": "public, max-age=300"
      }
    });
  }

  const asset = await fetchAsset(context, decision.shell || "/");
  if (!asset.ok) return asset;
  const html = await asset.text();
  if (decision.kind === "unavailable") return htmlResponse(asset, html, 200);
  const meta = decision.kind === "missing" ? missingMeta(config) : metaFromEntry(decision.entry, config);
  const status = decision.kind === "missing" ? 404 : 200;
  return htmlResponse(asset, rewriteDetailHtml(html, meta), status);
}

export async function onSitemapRequest(context) {
  if (context.request.headers.get(ASSET_HEADER) === "1") return context.next();
  const requestUrl = new URL(context.request.url);
  const config = resolveConfig(requestUrl);
  const asset = await fetchAsset(context, "/sitemap.xml");
  const staticXml = asset.ok ? await asset.text() : "";
  const entries = await loadEntries(context, requestUrl);
  if (!entries) {
    if (asset.ok) {
      return new Response(staticXml, {
        status: 200,
        headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=60" }
      });
    }
    return new Response("sitemap unavailable\n", { status: 502 });
  }
  const xml = mergeSitemap(staticXml, config.origin, entries);
  return new Response(xml, {
    status: 200,
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=60" }
  });
}

export async function onFeedRequest(context) {
  if (context.request.headers.get(ASSET_HEADER) === "1") return context.next();
  const requestUrl = new URL(context.request.url);
  const config = resolveConfig(requestUrl);
  const entries = await loadEntries(context, requestUrl);
  if (!entries) {
    const asset = await fetchAsset(context, "/feed.xml");
    if (asset.ok) return asset;
    return new Response("feed unavailable\n", { status: 502 });
  }
  const xml = buildAtom(config.origin, entries, config.siteName);
  return new Response(xml, {
    status: 200,
    headers: { "content-type": "application/atom+xml; charset=utf-8", "cache-control": "public, max-age=60" }
  });
}

export function resetIndexCache() {
  memory = { key: "", at: 0, entries: null };
}
