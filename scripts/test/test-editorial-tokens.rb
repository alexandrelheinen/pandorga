#!/usr/bin/env ruby
# frozen_string_literal: true

# PLT-AC-141, PLT-AC-142, PLT-AC-143.
# Semantic type roles and layout tokens. Existing --type-* and --gutter
# names stay so earlier gates keep their selectors.

require "pathname"
require "yaml"

ROOT = Pathname.new(__dir__).join("../..").expand_path

def fail!(message)
  warn "FAIL test-editorial-tokens: #{message}"
  exit 1
end

shared = YAML.safe_load(ROOT.join("_data/themes/shared.yml").read)
fail!("shared.yml has no type map") unless shared["type"].is_a?(Hash)
fail!("shared.yml has no layout map") unless shared["layout"].is_a?(Hash)

ROLE_ALIASES = {
  "identity" => "page",
  "page_title" => "page",
  "featured" => "card_lg",
  "headline" => "card",
  "section" => "section",
  "intro" => "dek",
  "body" => "body",
  "meta" => "meta",
  "caption" => "dek",
  "label" => "label"
}.freeze

ROLE_ALIASES.each do |role, step|
  value = shared["type"][role]
  fail!("shared.yml type.#{role} is #{value.inspect}, expected #{step}") unless value == step
end

LAYOUT = {
  "gutter" => "2rem",
  "gutter_phone" => "1rem",
  "measure" => "45rem",
  "shell" => "80rem",
  "section_y" => "3rem",
  "section_y_wide" => "4.5rem",
  "gap" => "1rem",
  "gap_wide" => "1.5rem",
  "bp_sm" => "640px",
  "bp_md" => "768px",
  "bp_lg" => "1024px",
  "bp_xl" => "1280px"
}.freeze

LAYOUT.each do |key, value|
  got = shared["layout"][key]
  fail!("shared.yml layout.#{key} is #{got.inspect}, expected #{value}") unless got.to_s == value
end

vars = ROOT.join("_includes/theme/theme-vars-block.liquid").read
%w[
  --type-role-identity
  --type-role-page-title
  --type-role-featured
  --type-role-headline
  --type-role-section
  --type-role-intro
  --type-role-body
  --type-role-meta
  --type-role-caption
  --type-role-label
  --layout-gutter
  --layout-gutter-phone
  --layout-measure
  --layout-shell
  --layout-section-y
  --layout-section-y-wide
  --layout-gap
  --layout-gap-wide
  --bp-sm
  --bp-md
  --bp-lg
  --bp-xl
].each do |token|
  fail!("theme-vars-block.liquid does not emit #{token}") unless vars.include?(token)
end

base = ROOT.join("assets/css/base.css").read
fail!("base.css dropped --type-section") unless base.include?("--type-section:")
fail!("base.css dropped --gutter") unless base.include?("--gutter:")
fail!("html does not set --reading-measure from --layout-measure") unless base.match?(
  /--reading-measure:\s*var\(--layout-measure/
)

home = ROOT.join("assets/css/ledger/home.css").read
fail!("featured title does not consume --type-role-featured") unless home.include?(
  "font-size: var(--type-role-featured)"
) || home.include?("--home-featured-title-size: var(--type-role-featured)")
fail!("listed home card titles do not consume --type-role-headline") unless home.include?(
  "font-size: var(--type-role-headline)"
)

# Ladder sizes stay on the existing rem steps (PLT-AC-65 / PLT-AC-136 / PLT-AC-55).
fail!("--type-card left 1.4015rem") unless base.include?("--type-card: 1.4015rem")
fail!("--type-card-lg left 1.5515rem") unless base.include?("--type-card-lg: 1.5515rem")
fail!("--type-section left 1.9015rem") unless base.include?("--type-section: 1.9015rem")
fail!("home band title step left PLT-AC-136") unless home.include?(
  "font-size: calc(var(--type-section) + 2pt)"
)

spec = ROOT.join("docs/spec.md").read
%w[PLT-AC-141 PLT-AC-142 PLT-AC-143 PLT-AC-144 PLT-AC-149].each do |id|
  fail!("spec is missing #{id}") unless spec.include?(id)
end

theming = ROOT.join("docs/theming.md").read
fail!("theming.md does not name Brazilian Ledger") unless theming.include?("Brazilian Ledger")
fail!("theming.md does not keep the ADR-001 Architectural Ledger name") unless theming.include?("Architectural Ledger")
fail!("theming.md still lists Cinzel Decorative as the gem default") if theming.include?("Cinzel Decorative")
fail!("theming.md still lists Newsreader as the gem default") if theming.include?("Newsreader")
fail!("theming.md does not mention the shared type map") unless theming.include?("type")
fail!("theming.md does not mention the shared layout map") unless theming.include?("layout")
%w[Ancizar\ Serif Ancizar\ Sans Marcellus\ SC Courier\ Prime].each do |face|
  fail!("theming.md omitted default face #{face}") unless theming.include?(face)
end

design = ROOT.join("DESIGN.md").read
fail!("DESIGN.md title is not Brazilian Ledger") unless design.include?('name: "Brazilian Ledger"')
fail!("DESIGN.md does not keep the Architectural Ledger CSS-header name") unless design.include?("Architectural Ledger")
fail!("DESIGN.md does not record the semantic type roles") unless design.include?("--type-role-featured")
fail!("DESIGN.md does not record --layout-measure") unless design.include?("--layout-measure")

feature = ROOT.join("docs/features/editorial-maturity.md").read
fail!("editorial maturity note does not record the settled featured field") unless feature.include?("optional `featured` field")
fail!("editorial maturity note does not record Brazilian Ledger") unless feature.include?("Brazilian Ledger")
fail!("editorial maturity note does not record the 44 px target") unless feature.include?("44 px")
fail!("editorial maturity note does not record the 320 px overflow permission") unless feature.include?("320 px")

decisions = ROOT.join("docs/decisions.md").read
fail!("decisions.md is missing ADR-007") unless decisions.include?("ADR-007")

puts "PASS test-editorial-tokens"
