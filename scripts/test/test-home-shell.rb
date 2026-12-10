#!/usr/bin/env ruby
# frozen_string_literal: true

# PLT-AC-125, PLT-AC-126. The specimen preview and the hero pool are pure
# functions of the listing. The generator wires them; this file checks
# the functions and the markup they must produce.

require "pathname"

ROOT = Pathname.new(__dir__).join("..", "..").expand_path
require ROOT.join("lib/pandorga/home_shell").to_s

def fail!(message)
  warn "FAIL test-home-shell: #{message}"
  exit 1
end

projects = [
  { "title" => "Short", "tagline" => "One line.", "collection" => "projects", "sort_order" => 1 },
  { "title" => "Longer title", "excerpt" => "A paragraph that is clearly the longest blurb in the set.", "collection" => "projects", "sort_order" => 2 }
]
winner = Pandorga::HomeShell.longest_project(projects)
fail!("longest project ignored the longer blurb") unless winner["title"] == "Longer title"

html = Pandorga::HomeShell.preview_html(winner)
fail!("preview is not a named project link") unless html.include?("home-project-link--preview")
fail!("preview drops the title") unless html.include?("Longer title")
fail!("preview drops the summary") unless html.include?("home-project-summary") && html.include?("clearly the longest blurb")
fail!("preview escapes nothing") if html.include?("<script")
escaped = Pandorga::HomeShell.preview_html({ "title" => "A <b> &", "tagline" => "x" })
fail!("preview does not escape the title") unless escaped.include?("A &lt;b&gt; &amp;")

fail!("empty list still returns a project") unless Pandorga::HomeShell.longest_project([]).nil?
fail!("blank entry still renders a card") unless Pandorga::HomeShell.preview_html({ "title" => "", "tagline" => "" }).empty?

pool = Pandorga::HomeShell.normalize_pool(
  "https://cdn.example.test",
  [{ "src" => "/media/images/hero/a.jpg", "srcset" => "/media/images/hero/a-480.webp 480w", "sizes" => "100vw" }]
)
fail!("pool dropped the entry") unless pool.length == 1
fail!("media src is not absolute") unless pool[0]["src"] == "https://cdn.example.test/media/images/hero/a.jpg"
fail!("srcset candidate is not absolute") unless pool[0]["srcset"].start_with?("https://cdn.example.test/media/images/hero/a-480.webp ")
fail!("sizes dropped") unless pool[0]["sizes"] == "100vw"

plugin = ROOT.join("lib/pandorga/jekyll/plugins/home_shell.rb").read
fail!("generator skips a content API base") unless plugin.include?("content_api_base_url")
fail!("generator does not read local projects") unless plugin.include?('"collections"') && plugin.include?('"projects"')
fail!("specimen tag is not registered") unless plugin.include?("pandorga_specimen_preview")

preload = ROOT.join("_includes/theme/critical-preload.html").read
fail!("known pool is not preloaded") unless preload.include?('link.rel = "preload"') && preload.include?("link.href = chosen.src")
fail!("a static portrait preload is still in the head") if preload.include?('rel="preload" as="image"')
fail!("build still pins the first pool entry") if preload.include?("home_hero_pool | first")
fail!("every pool entry is preloaded") if preload.include?("{%- for _hero in site.data.home_hero_pool -%}\n<link")
fail!("preload is not gated on the pool") unless preload.include?("home_hero_pool")
fail!("inline pool is not read") unless preload.include?("__pandorgaHeroPool")
fail!("preloaded portrait is not the one JS shows") unless preload.include?("__pandorgaHeroPortrait")
choice = Pandorga::HomeShell.choose_portrait(
  [{ "src" => "/a.jpg" }, { "src" => "/b.jpg" }],
  "b.jpg"
)
fail!("pin did not win") unless choice["src"] == "/b.jpg"
fail!("unpinned pool bakes a portrait") unless Pandorga::HomeShell.choose_portrait([{ "src" => "/a.jpg" }, { "src" => "/b.jpg" }], "").nil?
summary = Pandorga::HomeShell.summary_html("One line.\n\nTwo & three.")
fail!("summary did not keep both paragraphs") unless summary == "<p>One line.</p><p>Two &amp; three.</p>"
contacts = Pandorga::HomeShell.hero_contacts_html([{ "name" => "GitHub", "href" => "https://example.test", "icon" => "code" }])
fail!("contact link missing") unless contacts.include?("GitHub") && contacts.include?("ledger-cta-icon")
layout = ROOT.join("_layouts/home.html").read
fail!("hero img does not take the baked src") unless layout.include?("_hero_choice.src")
fail!("hero contacts are not rendered") unless layout.include?("pandorga_hero_contacts")
fail!("portrait JSON is not first when the pool is remote") unless preload.include?("pages/home/portraits.json")
inline = Pandorga::HomeShell.inline_html("Projects & *Experiments*")
fail!("section title dropped the emphasis") unless inline == "Projects &amp; <em>Experiments</em>"
fail!("plain note is not escaped") unless Pandorga::HomeShell.inline_html("A & B") == "A &amp; B"
fail!("blank title still renders") unless Pandorga::HomeShell.inline_html("  ").empty?
fail!("section headers are not read from the content API") unless plugin.include?("pages/headers.json")
fail!("remote headers overwrite a local file") unless plugin.include?("headers_present?")
fail!("home JSON stays at the same priority as the hero") unless preload.include?('priority: priority || "low"')
fail!("a baked portrait still fetches portraits.json ahead of the image") unless preload.include?("__pandorgaHeroPortrait && path === portraitPath")
fail!("a detail document is not requested ahead of the listing") unless preload.include?('start(detailPath, "high")') && preload.include?('"/articles/", "articles"')

band = ROOT.join("_includes/home/band-listing.html").read
fail!("band does not render the project preview") unless band.include?("pandorga_specimen_preview")
fail!("band does not render the named index") unless band.include?("home-project-index")

home_css = ROOT.join("assets/css/ledger/home.css").read
fail!("empty project index has no height") unless home_css.match?(/\.home-project-index:empty \{\s*min-height:/)

puts "PASS test-home-shell"
