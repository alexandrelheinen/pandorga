# frozen_string_literal: true

# PLT-AC-122. Ruby lookup, install-time config, and feed parity with the function.

require "json"
require "open3"
require "pathname"
require "tmpdir"

require "pandorga"
require "pandorga/detail_meta"
require "pandorga/discovery"

ROOT = Pathname.new(__dir__).join("..", "..").expand_path

def fail!(message)
  warn "FAIL test-detail-meta: #{message}"
  exit 1
end

entries = [
  {
    "slug" => "2026-04-02-ai-agents",
    "key" => "ai-agents",
    "title" => "Spec & \"quotes\"",
    "url" => "/articles/2026-04-02-ai-agents/",
    "collection" => "articles",
    "language" => "enus",
    "description" => "A precise spec.",
    "date" => "2026-04-02",
    "last_updated" => "2026-10-30",
    "aliases" => ["ai-agents"]
  },
  {
    "slug" => "2026-01-02-note",
    "key" => "note",
    "title" => "A short draft note",
    "url" => "/posts/2026-01-02-note/",
    "collection" => "posts",
    "excerpt" => "The lead is the excerpt.",
    "date" => "2026-01-02"
  },
  {
    "slug" => "demo-kit",
    "key" => "demo-kit",
    "title" => "Demo Kit",
    "url" => "/projects/demo-kit/",
    "collection" => "projects",
    "excerpt" => "A portfolio project.",
    "date" => "2025-01-01"
  },
  {
    "slug" => "ledger-tool",
    "key" => "ledger-tool",
    "title" => "Ledger Tool",
    "url" => "/products/ledger-tool/",
    "collection" => "products",
    "date" => "2024-05-01"
  }
]

hit = Pandorga::DetailMeta.decide("/articles/2026-04-02-ai-agents/", entries)
fail!("canonical article was #{hit["kind"]}") unless hit["kind"] == "hit"

alias_hit = Pandorga::DetailMeta.decide("/articles/ai-agents", entries)
fail!("alias #{alias_hit.inspect}") unless alias_hit["kind"] == "redirect" && alias_hit["location"] == "/articles/2026-04-02-ai-agents/"

blog = Pandorga::DetailMeta.decide("/blog/2026-01-02-note/", entries)
fail!("blog prefix #{blog.inspect}") unless blog["kind"] == "redirect" && blog["location"] == "/posts/2026-01-02-note/"

missing = Pandorga::DetailMeta.decide("/articles/not-a-page/", entries)
fail!("unknown slug was #{missing["kind"]}") unless missing["kind"] == "missing"

down = Pandorga::DetailMeta.decide("/projects/demo-kit/", nil)
fail!("failed index was #{down["kind"]}") unless down["kind"] == "unavailable"

other = Pandorga::DetailMeta.decide("/projects/ai-agents/", entries)
fail!("article key opened a project") unless other["kind"] == "missing"

ignore = Pandorga::DetailMeta.decide("/pages/articles/", entries)
fail!("listing path was #{ignore["kind"]}") unless ignore["kind"] == "ignore"

Dir.mktmpdir("detail-meta") do |dir|
  redirects = File.join(dir, "_redirects")
  File.write(redirects, <<~TXT)
    # comment
    /articles/old-name /articles/new-name/ 301
    /articles/:slug /pages/articles/ 200
    /notes/foo /articles/new-name/ 301
    /articles/old-name/ /articles/new-name/ 302
  TXT
  rules = Pandorga::DetailMeta.redirects_from_file(redirects)
  fail!("redirect rules #{rules.inspect}") unless rules == [
    { "from" => "/articles/old-name", "to" => "/articles/new-name/", "status" => 301 },
    { "from" => "/articles/old-name/", "to" => "/articles/new-name/", "status" => 302 }
  ]

  explicit = Pandorga::DetailMeta.decide("/articles/old-name/", [], redirects: rules)
  fail!("explicit redirect #{explicit.inspect}") unless explicit["kind"] == "redirect" && explicit["status"] == 301
end

feed = Pandorga::Discovery.atom_feed("https://example.org", entries, site_name: "Ada Example")
fail!("feed namespace") unless feed.include?('xmlns="http://www.w3.org/2005/Atom"')
fail!("feed lists a product") if feed.include?("/products/")
links = feed.scan(%r{<link rel="alternate" href="([^"]+)"/>}).flatten
entry_links = links.grep(%r{/articles/|/posts/|/projects/})
fail!("ruby feed order #{entry_links.inspect}") unless entry_links == [
  "https://example.org/articles/2026-04-02-ai-agents/",
  "https://example.org/posts/2026-01-02-note/",
  "https://example.org/projects/demo-kit/"
]
fail!("ruby feed summary") unless feed.include?("<summary>A precise spec.</summary>")
fail!("ruby feed title escape") unless feed.include?("Spec &amp; \"quotes\"") || feed.include?("Spec &amp; &quot;quotes&quot;")

module_path = ROOT.join("functions/_lib/detail-meta.mjs")
file_url = "file://#{module_path}"
node_script = <<~JS
  import { buildAtom } from #{JSON.generate(file_url)};
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  process.stdout.write(buildAtom(body.origin, body.entries, body.siteName));
JS
stdout, status = Open3.capture2("node", "--input-type=module", "-e", node_script, stdin_data: JSON.generate(
  "origin" => "https://example.org",
  "entries" => entries,
  "siteName" => "Ada Example"
))
fail!("node feed failed #{status.exitstatus}") unless status.success?

js_links = stdout.scan(%r{<link rel="alternate" href="([^"]+)"/>}).flatten.grep(%r{/articles/|/posts/|/projects/})
fail!("ruby and function feeds diverged\nruby=#{entry_links}\njs=#{js_links}") unless js_links == entry_links

shell = <<~HTML
  <!DOCTYPE html>
  <html lang="en"><head><title>Articles | A. Example</title>
  <link rel="canonical" href="https://example.org/pages/articles/" />
  <script>window.ContentRuntimeConfig = { contentBase: '', siteSuffix: " | A. Example" };</script>
  </head><body><h1>Articles</h1></body></html>
HTML
rewritten = Pandorga::DetailMeta.rewrite_html(
  shell,
  kind: "hit",
  entry: entries.first,
  config: { "origin" => "https://example.org", "siteSuffix" => " | A. Example", "contentBase" => "" }
)
fail!("local rewrite did not run") if rewritten.nil? || rewritten.empty?
fail!("local rewrite missed the title") unless rewritten.include?("Spec &amp; \"quotes\" | A. Example") || rewritten.include?("Spec &amp; &quot;quotes&quot; | A. Example")
fail!("local rewrite missed the canonical") unless rewritten.include?("https://example.org/articles/2026-04-02-ai-agents/")

paths = Pandorga::Discovery.detail_paths(entries)
fail!("detail paths #{paths.inspect}") unless paths.include?("/products/ledger-tool/")
mods = Pandorga::Discovery.detail_lastmods("https://example.org", entries)
fail!("lastmod") unless mods["https://example.org/articles/2026-04-02-ai-agents/"] == "2026-10-30"

xml = Pandorga::Discovery.sitemap_xml(
  "https://example.org",
  ["/", "/articles/2026-04-02-ai-agents/"],
  lastmods: mods
)
fail!("sitemap loc") unless xml.include?("<loc>https://example.org/</loc>")
fail!("sitemap detail lastmod") unless xml.include?("<loc>https://example.org/articles/2026-04-02-ai-agents/</loc><lastmod>2026-10-30</lastmod>")

Dir.mktmpdir("install-functions") do |dir|
  dest = Pathname.new(dir)
  File.write(dest.join("_config.yml"), <<~YAML)
    author: Fallback
    url: https://fallback.example
    pandorga:
      identity:
        name: Ada Example
        short_name: A. Example
        url: https://example.org/
      content:
        backend: r2
        base_url: https://cdn.example.com/
  YAML
  File.write(dest.join("_redirects"), "/articles/old-name /articles/new-name/ 301\n/articles/:slug /pages/articles/ 200\n")
  env = { "RUBYOPT" => "-I#{ROOT.join("lib")}" }
  _stdout, stderr, status = Open3.capture3(env, "ruby", ROOT.join("exe/pandorga").to_s, "install-functions", dest.to_s)
  fail!("install-functions #{stderr}") unless status.success?

  config_path = dest.join("functions/_lib/site-config.js")
  fail!("site config was not written") unless config_path.file?
  body = config_path.read
  payload = JSON.parse(body.sub(/\Aexport const siteConfig = /, "").sub(/;\s*\z/, ""))
  fail!("content base #{payload.inspect}") unless payload["contentBase"] == "https://cdn.example.com"
  fail!("origin #{payload["origin"]}") unless payload["origin"] == "https://example.org"
  fail!("suffix #{payload["siteSuffix"]}") unless payload["siteSuffix"] == " | A. Example"
  fail!("name #{payload["siteName"]}") unless payload["siteName"] == "Ada Example"
  fail!("redirects #{payload["redirects"].inspect}") unless payload["redirects"] == [
    { "from" => "/articles/old-name", "to" => "/articles/new-name/", "status" => 301 }
  ]
  fail!("splat was copied") if body.include?(":slug")
end

puts "PASS test-detail-meta"
