# frozen_string_literal: true

require "jekyll"
require_relative "../../hero_summary"

module Pandorga
  # Emits the hero summary element. Content-coupled builds bake HTML when
  # the markdown file exists (PLT-AC-23). Content-agnostic shells emit a
  # quiet fragment hydrated from R2 (PLT-AC-54). A blank hero file
  # renders nothing.
  class HeroSummaryTag < Liquid::Tag
    def render(context)
      site = context.registers[:site]
      return "" if HeroSummary.hidden?(site.source)

      baked = site.data["home_hero_summary_html"].to_s.strip
      return HeroSummary.element(baked) unless baked.empty?

      if site.config["shell_content_agnostic"]
        HeroSummary.agnostic_element(site.source)
      else
        HeroSummary.element(HeroSummary.html_for(site))
      end
    end
  end
end

Liquid::Template.register_tag("pandorga_hero_summary", Pandorga::HeroSummaryTag)
