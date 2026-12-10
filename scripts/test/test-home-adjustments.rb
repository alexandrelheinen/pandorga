#!/usr/bin/env ruby
# frozen_string_literal: true

# PLT-AC-134 … PLT-AC-139. Desktop project thumbnails, the title step,
# Projects band spacing, the per-load portrait draw, and home card actions.

require "json"
require "open3"
require "pathname"
require "yaml"

ROOT = Pathname.new(__dir__).join("..", "..").expand_path

def fail!(message)
  warn "FAIL test-home-adjustments: #{message}"
  exit 1
end

def extract_function(source, name)
  start = source.index("function #{name}")
  return nil unless start

  open = source.index("{", start)
  return nil unless open

  depth = 0
  i = open
  while i < source.length
    char = source[i]
    if char == "{"
      depth += 1
    elsif char == "}"
      depth -= 1
      return source[start..i] if depth.zero?
    end
    i += 1
  end
  nil
end

home_css = ROOT.join("assets/css/ledger/home.css").read
layout = ROOT.join("_layouts/home.html").read
blocks = ROOT.join("_includes/content-runtime/43-blocks.html").read
preload = ROOT.join("_includes/theme/critical-preload.html").read
schema = YAML.safe_load(ROOT.join("lib/pandorga/registry/schema.yml").read)
translations = YAML.safe_load(ROOT.join("_data/translations.yml").read)
spec = ROOT.join("docs/spec.md").read
config = ROOT.join("docs/configuration.md").read

%w[PLT-AC-134 PLT-AC-135 PLT-AC-136 PLT-AC-137 PLT-AC-138 PLT-AC-139].each do |id|
  fail!("spec is missing #{id}") unless spec.include?(id)
end

# PLT-AC-134. Desktop 16:9 cover frame; hidden below 1024px.
unless home_css.match?(/@media \(min-width: 1024px\)[\s\S]*?\.home-project-link > \.ledger-poster \{[^}]*aspect-ratio:\s*16\s*\/\s*9/m)
  fail!("desktop project poster is not 16:9")
end
unless home_css.match?(/\.home-project-link > \.ledger-poster \{[^}]*overflow:\s*hidden/m)
  fail!("desktop project poster does not clip")
end
unless home_css.match?(/\.home-project-link > \.ledger-poster img[\s\S]{0,500}?object-fit:\s*cover/)
  fail!("desktop project image is not object-fit: cover")
end
unless home_css.match?(/@media \(max-width: 1023px\)[\s\S]*?\.home-project-link > \.ledger-poster \{[^}]*display:\s*none/m)
  fail!("project poster stays visible below 1024px")
end
unless home_css.match?(/\.home-project-link:hover > \.ledger-poster img[\s\S]{0,280}?transform:\s*scale\(1\.04\)/)
  fail!("project thumbnail zoom is not scale(1.04)")
end
unless home_css.match?(/\.home-project-link > \.ledger-poster img[\s\S]{0,500}?var\(--motion-duration-slow\)/)
  fail!("project thumbnail zoom does not use --motion-duration-slow")
end
reduced = home_css.scan(/@media \(prefers-reduced-motion:\s*reduce\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/m)
unless reduced.any? { |block| block.include?(".home-project-link > .ledger-poster img") && block.match?(/transition:\s*none/) }
  fail!("reduced motion still animates the project thumbnail")
end

link_fn = extract_function(blocks, "renderHomeProjectLink")
fail!("renderHomeProjectLink is missing") unless link_fn
fail!("project card ignores thumbnail") unless link_fn.include?("thumbnail") && link_fn.include?("renderPosterMedia")
fail!("empty thumbnail still builds a frame") unless link_fn.include?("if (thumb)")

# PLT-AC-135. Grayscale custom properties, defaults, and config.
fail!("idle grayscale default is not 90%") unless home_css.include?("--home-project-thumb-grayscale: 90%")
fail!("hover grayscale default is not 60%") unless home_css.include?("--home-project-thumb-grayscale-hover: 60%")
fail!("hover does not use the hover custom property") unless home_css.include?("grayscale(var(--home-project-thumb-grayscale-hover")
unless layout.include?("--home-project-thumb-grayscale:") && layout.include?("project_thumbnails")
  fail!("home layout does not emit thumbnail grayscale")
end
unless layout.include?("--home-project-thumb-grayscale-hover:")
  fail!("home layout does not emit the hover grayscale")
end
notes = schema.dig("home", "keys", "project_thumbnails", "notes").to_s
fail!("schema does not document project_thumbnails") unless notes.include?("grayscale") && notes.include?("90%")
fail!("configuration reference omits project_thumbnails") unless config.include?("`project_thumbnails`")

# PLT-AC-136. The step is also gated in test-home-hero-scale. Repeat the
# four declarations here so this id has a direct check.
fail!("band title missed the mobile step") unless home_css.include?("font-size: calc(var(--type-section) + 2pt)")
fail!("band title missed the desktop step") unless home_css.include?("font-size: calc(var(--type-section-lg) + 4pt)")
fail!("hero title missed the mobile step") unless home_css.include?("font-size: calc(var(--type-section) + 6pt)")
fail!("hero title missed the desktop step") unless home_css.include?("font-size: calc(var(--type-section-lg) + 8pt)")

# PLT-AC-137. Desktop Projects matches the writing bands.
desk = home_css.split("@media (min-width: 1024px)").last
fail!("could not find the desktop home block") if desk.nil? || desk.length < 100
if desk.match?(/data-home-kind="portfolio"\] \.ledger-section-banner[\s\S]{0,250}?margin-bottom:\s*0/)
  fail!("desktop portfolio banner still clears its margin")
end
if desk.match?(/data-home-kind="portfolio"\] \{[^}]*padding-block:\s*var\(--space-2xl\)/)
  fail!("desktop portfolio band still uses space-2xl")
end
if desk.match?(/data-home-kind="portfolio"\] \.home-section-note \{[^}]*max-width:\s*100%/)
  fail!("desktop portfolio note is still full width")
end
unless home_css.match?(/\.home-band\[data-home-kind="portfolio"\] \.ledger-section-banner[\s\S]{0,200}?padding-top:\s*var\(--space-lg\)/)
  fail!("portfolio banner lost the space-lg pad")
end
unless home_css.match?(/\.home-band \.home-section-note \{[^}]*max-width:\s*var\(--reading-measure, 45rem\)/m)
  fail!("home note lost the reading measure")
end

# PLT-AC-138. The head draws one pool entry and preloads that file.
fail!("head still pins the first pool entry") if preload.include?("home_hero_pool | first")
fail!("head still emits a static image preload") if preload.include?('rel="preload" as="image"')
fail!("head does not draw from the inline pool") unless preload.include?("choosePortrait(window.__pandorgaHeroPool")
unless preload.include?('link.rel = "preload"') && preload.include?('link.as = "image"') && preload.include?("link.href = chosen.src")
  fail!("chosen portrait is not preloaded")
end
fail!("preload drops srcset") unless preload.include?('setAttribute("imagesrcset"')
fail!("preload drops sizes") unless preload.include?('setAttribute("imagesizes"')
fail!("script does not store the chosen portrait") unless preload.include?("window.__pandorgaHeroPortrait = chosen")

require ROOT.join("lib/pandorga/home_shell").to_s
pool = [{ "src" => "/a.jpg" }, { "src" => "/b.jpg" }]
fail!("unpinned pool bakes a portrait") unless Pandorga::HomeShell.choose_portrait(pool, "").nil?
pinned = Pandorga::HomeShell.choose_portrait(pool, "b.jpg")
fail!("pin did not win") unless pinned && pinned["src"] == "/b.jpg"
fail!("a missed pin still bakes the first file") unless Pandorga::HomeShell.choose_portrait(pool, "missing").nil?

choose_fn = extract_function(preload, "choosePortrait")
fail!("choosePortrait is missing") unless choose_fn
node_choose = <<~JS
const choose = new Function(#{JSON.generate(choose_fn + "\nreturn choosePortrait;")} )();
const two = [{src:'/a.jpg'},{src:'/b.jpg'}];
Math.random = () => 0.5;
if (choose(two, '').src !== '/b.jpg') { console.error('roll 0.5'); process.exit(1); }
Math.random = () => 0;
if (choose(two, '').src !== '/a.jpg') { console.error('roll 0'); process.exit(1); }
if (choose(two, 'b.jpg').src !== '/b.jpg') { console.error('pin'); process.exit(1); }
Math.random = () => 0.5;
if (choose(two, 'missing').src !== '/b.jpg') { console.error('missed pin should roll'); process.exit(1); }
console.log('choosePortrait ok');
JS
stdout, stderr, status = Open3.capture3("node", "-e", node_choose)
fail!(stderr.strip.empty? ? stdout : stderr) unless status.success?

# PLT-AC-139. Band locale selects the read label.
read = translations["read"]
fail!("translations.read is missing") unless read.is_a?(Hash)
fail!("English read label") unless read["enus"] == "Read"
fail!("Portuguese read label") unless read["ptbr"] == "Ler"
fail!("French read label") unless read["frfr"] == "Lire"
fail!("Spanish read label") unless read["eses"] == "Leer"

label_fn = extract_function(layout, "homeReadLabel")
draft = extract_function(layout, "renderDraftCard")
featured = extract_function(layout, "renderFeatured")
fail!("homeReadLabel is missing") unless label_fn
fail!("draft card missing") unless draft
fail!("featured card missing") unless featured
fail!("draft CTA is not homeReadLabel") unless draft.include?("homeReadLabel(locale)")
fail!("draft CTA still says Read") if draft.include?("'Read'") || draft.include?('"Read"')
fail!("featured CTA is not homeReadLabel") unless featured.include?("homeReadLabel(locale)")
fail!("featured CTA still says Read") if featured.include?("'Read'") || featured.include?('"Read"')
fail!("article CTA still says Read") if layout.match?(/ctaLabel:\s*'Read'/)
fail!("homeReadLabel does not use translations.read") unless label_fn.include?("translate('read'") || label_fn.include?('translate("read"')

node_label = <<~JS
const table = #{JSON.generate(translations)};
const runtime = { translate(key, code) { const row = table[key] || {}; return row[code] || row.enus || ''; } };
const fn = new Function('runtime', #{JSON.generate(label_fn + "\nreturn homeReadLabel;")} )(runtime);
const cases = [
  ['pt', 'Ler'], ['pt-BR', 'Ler'], ['pt_BR', 'Ler'], ['PT', 'Ler'],
  ['fr', 'Lire'], ['fr-FR', 'Lire'],
  ['es', 'Leer'], ['es-ES', 'Leer'],
  ['en', 'Read'], ['en-US', 'Read'], ['', 'Read'], [null, 'Read'], ['de', 'Read']
];
for (const [locale, want] of cases) {
  const got = fn(locale);
  if (got !== want) {
    console.error(JSON.stringify(locale) + ' -> ' + got + ' expected ' + want);
    process.exit(1);
  }
}
console.log('homeReadLabel ok');
JS
stdout, stderr, status = Open3.capture3("node", "-e", node_label)
fail!(stderr.strip.empty? ? stdout : stderr) unless status.success?

puts "PASS test-home-adjustments (PLT-AC-134…139)"
