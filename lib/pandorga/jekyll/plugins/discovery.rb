# frozen_string_literal: true

require "jekyll"
require_relative "../../discovery"

module Pandorga
  module Jekyll
    # Writes /sitemap.xml and /robots.txt from the pages already generated.
    class DiscoveryGenerator < ::Jekyll::Generator
      safe true
      priority :lowest

      def generate(site)
        origin = Pandorga::Discovery.origin(site.config)
        entries = site.data["writing_index"]
        paths = Pandorga::Discovery.public_paths(site.pages) + Pandorga::Discovery.detail_paths(entries)
        lastmods = Pandorga::Discovery.detail_lastmods(origin, entries)
        sitemap = Pandorga::Discovery.absolute(origin, "/sitemap.xml")
        emit(site, "sitemap.xml", Pandorga::Discovery.sitemap_xml(origin, paths.uniq, lastmods: lastmods))
        emit(site, "robots.txt", Pandorga::Discovery.robots_txt(sitemap))
        feed = Pandorga::Discovery.atom_feed(origin, entries, site_name: Pandorga::Discovery.site_name(site.config))
        emit(site, "feed.xml", feed)
      end

      private

      def emit(site, name, content)
        page = ::Jekyll::PageWithoutAFile.new(site, site.source, "", name)
        page.data["layout"] = nil
        page.data["sitemap"] = false
        page.content = content
        site.pages << page
      end
    end
  end
end
