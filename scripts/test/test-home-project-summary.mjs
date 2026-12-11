// PLT-AC-140. Home project cards show the editorial summary.
//
// listingPreview prefers description, then tagline, then the exported
// excerpt, then a body extract. The home card writes that string into
// .home-project-summary. The projects index still prints tagline first.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRuntime, toHtml } from "./render-parity/load-runtime.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function fail(message) {
  console.error(`FAIL test-home-project-summary: ${message}`);
  process.exit(1);
}

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const spec = read("docs/spec.md");
const feature = read("docs/features/home-project-summary.md");
if (!spec.includes("PLT-AC-140") || !feature.includes("PLT-AC-140")) {
  fail("spec is missing PLT-AC-140");
}

const homeCss = read("assets/css/ledger/home.css");
const summaryRule = homeCss.match(/\.home-project-summary \{[^}]*\}/);
if (!summaryRule) fail("missing .home-project-summary rule");
if (!summaryRule[0].includes("-webkit-line-clamp: 2") || !summaryRule[0].includes("line-clamp: 2")) {
  fail("project summary is no longer clamped to two lines");
}

const exporter = read("scripts/content/export-content-json.rb");
if (!exporter.includes('"tagline" => front_matter["tagline"].to_s')) {
  fail("writing index drops tagline");
}
if (!/LISTING_INDEX_FIELDS = %w\[[\s\S]*?\btagline\b/.test(exporter)) {
  fail("listing index drops tagline");
}

const fragments = read("_includes/content-runtime/60-fragments.html");
if (!fragments.includes("tagline: entry.tagline")) {
  fail("writingIndexAsListingItem drops tagline");
}

const home = read("_layouts/home.html");
if (!/function asItem\(entry\) \{[\s\S]*?front_matter: entry/.test(home)) {
  fail("asItem does not forward the listing row as front matter");
}
if (!home.includes("preview: runtime.listingPreview(item)")) {
  fail("home portfolio does not pass listingPreview to the project card");
}

const projects = read("_layouts/projects.html");
if (!projects.includes("fm.tagline") || !projects.includes("projects-lead-copy") || !projects.includes("projects-hero-standfirst")) {
  fail("projects index no longer prints tagline");
}

const blocks = read("_includes/content-runtime/43-blocks.html");
if (!blocks.includes("fm.tagline || f.preview")) {
  fail("system card no longer prefers tagline");
}

function asItem(entry) {
  return {
    slug: entry.slug,
    key: entry.key,
    url: entry.url,
    collection: entry.collection,
    date: entry.date,
    last_updated: entry.last_updated,
    front_matter: entry
  };
}

const { runtime } = loadRuntime();

const article = asItem({
  slug: "welcome",
  collection: "articles",
  title: "Welcome",
  description: "A short claim under the title.",
  tagline: "This tagline must not win.",
  excerpt: "Body excerpt must not win.",
  body_markdown: "Body markdown must not win."
});
if (runtime.listingPreview(article) !== "A short claim under the title.") {
  fail(`article description lost: ${JSON.stringify(runtime.listingPreview(article))}`);
}

const project = asItem({
  slug: "signal-garden",
  collection: "projects",
  title: "Signal Garden",
  project: "Signal Garden",
  description: "",
  tagline: "Sensors in a fictional garden.",
  excerpt: "A fictional sensor garden for the full example.",
  body_markdown: "A fictional sensor garden for the full example."
});
if (runtime.listingPreview(project) !== "Sensors in a fictional garden.") {
  fail(`project tagline lost to the body excerpt: ${JSON.stringify(runtime.listingPreview(project))}`);
}

const blankEditorial = asItem({
  slug: "blank",
  collection: "projects",
  description: "   ",
  tagline: "\n",
  excerpt: "The body excerpt."
});
if (runtime.listingPreview(blankEditorial) !== "The body excerpt.") {
  fail(`blank editorial fields did not fall through: ${JSON.stringify(runtime.listingPreview(blankEditorial))}`);
}

const bodyOnly = {
  slug: "body-only",
  collection: "projects",
  front_matter: { description: "", tagline: "", excerpt: "" },
  body_markdown: "Opening paragraph of the project."
};
if (runtime.listingPreview(bodyOnly) !== "Opening paragraph of the project.") {
  fail(`body extract lost: ${JSON.stringify(runtime.listingPreview(bodyOnly))}`);
}

const draft = asItem({
  slug: "note",
  collection: "posts",
  title: "A short draft note",
  description: "",
  excerpt: "Fictional draft for the full example blog template."
});
if (runtime.listingPreview(draft) !== "Fictional draft for the full example blog template.") {
  fail(`draft excerpt lost: ${JSON.stringify(runtime.listingPreview(draft))}`);
}

function summaryText(html) {
  const match = html.match(/<p class="home-project-summary">([\s\S]*?)<\/p>/);
  return match ? match[1] : "";
}

const explicitHtml = toHtml(runtime.renderHomeProjectLink(project, {
  href: "/projects/signal-garden/",
  preview: runtime.listingPreview(project)
}));
if (!explicitHtml.includes('class="home-project-link"')) fail("home card is not a project link");
if (summaryText(explicitHtml) !== "Sensors in a fictional garden.") {
  fail(`home card summary is ${JSON.stringify(summaryText(explicitHtml))}`);
}
if (explicitHtml.includes("A fictional sensor garden for the full example.")) {
  fail("home card still shows the body excerpt");
}

const implicitHtml = toHtml(runtime.renderHomeProjectLink(project, {
  href: "/projects/signal-garden/"
}));
if (summaryText(implicitHtml) !== "Sensors in a fictional garden.") {
  fail(`card without an explicit preview shows ${JSON.stringify(summaryText(implicitHtml))}`);
}

const unsafe = asItem({
  slug: "unsafe",
  collection: "projects",
  project: "Unsafe",
  tagline: "A <b> & tagline"
});
const unsafeHtml = toHtml(runtime.renderHomeProjectLink(unsafe, { href: "/projects/unsafe/" }));
if (!unsafeHtml.includes("A &lt;b&gt; &amp; tagline")) fail("tagline is not escaped");
if (unsafeHtml.includes("<b>")) fail("tagline injected markup");

const both = {
  slug: "both",
  front_matter: {
    project: "Both",
    description: "Editorial description.",
    tagline: "Editorial tagline.",
    excerpt: "Body excerpt."
  }
};
const bothHtml = toHtml(runtime.renderSystemCard(both, { href: "/projects/both/" }));
if (!bothHtml.includes("Editorial tagline.")) fail("projects card dropped the tagline");
if (bothHtml.includes("Editorial description.") || bothHtml.includes("Body excerpt.")) {
  fail("projects card no longer prefers tagline");
}

const describedOnly = {
  slug: "described",
  front_matter: {
    project: "Described",
    description: "Editorial description.",
    excerpt: "Body excerpt."
  }
};
const describedHtml = toHtml(runtime.renderSystemCard(describedOnly, { href: "/projects/described/" }));
if (!describedHtml.includes("Editorial description.")) fail("projects card dropped a description fallback");
if (describedHtml.includes("Body excerpt.")) fail("projects card showed the body over description");

console.log("PASS test-home-project-summary");
