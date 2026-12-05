# frozen_string_literal: true

require "jekyll"
require_relative "../../home_shell"

module Jekyll
  # Fills the home specimen slot and the hero pool before the browser
  # paints. A content-agnostic shell has no project files, so the content
  # API is the other source. A failed fetch leaves the slots empty.
  class HomeShell < Generator
    safe true
    priority :low

    def generate(site)
      base = site.config["content_api_base_url"].to_s.strip
      projects = local_projects(site)
      if projects.empty? && !base.empty?
        listing = Pandorga::HomeShell.fetch_json("#{base}/data/listing_index.json")
        projects = Array(listing).select { |entry| entry.is_a?(Hash) && entry["collection"].to_s == "projects" }
      end
      preview = Pandorga::HomeShell.preview_html(Pandorga::HomeShell.longest_project(projects))
      site.data["home_specimen_preview"] = preview unless preview.empty?

      pool = local_portraits(site)
      if pool.empty? && !base.empty?
        remote = Pandorga::HomeShell.fetch_json("#{base}/pages/home/portraits.json")
        pool = remote if remote.is_a?(Array)
      end
      normalized = Pandorga::HomeShell.normalize_pool(base, pool)
      site.data["home_hero_pool"] = normalized unless normalized.empty?
      choice = Pandorga::HomeShell.choose_portrait(normalized, hero_prefer(site))
      site.data["home_hero_choice"] = choice if choice

      return if base.empty?

      # A shell with no local headers.yml still paints the band title and
      # note. Filling them after load is what drops the projects bench.
      unless headers_present?(site)
        remote_headers = Pandorga::HomeShell.fetch_json("#{base}/pages/headers.json")
        if remote_headers.is_a?(Hash) && !remote_headers.empty?
          site.data["page_headers"] = remote_headers
        end
      end

      summary = Pandorga::HomeShell.fetch_json("#{base}/pages/home/summary.json")
      if summary.is_a?(Hash)
        html = Pandorga::HomeShell.summary_html(summary["body_markdown"])
        site.data["home_hero_summary_html"] = html unless html.empty?
      end
      contacts = Pandorga::HomeShell.fetch_json("#{base}/data/contacts.json")
      buttons = Pandorga::HomeShell.hero_contacts_html(contacts)
      site.data["home_hero_contacts_html"] = buttons unless buttons.empty?
    end

    def hero_prefer(site)
      pandorga = site.config["pandorga"]
      return "" unless pandorga.is_a?(Hash)

      home = pandorga["home"]
      return "" unless home.is_a?(Hash)

      home["hero_portrait"].to_s
    end

    private

    def headers_present?(site)
      headers = site.data["page_headers"]
      headers.is_a?(Hash) && !headers.empty?
    end

    def content_root(site)
      File.join(site.source, site.config["content_root"] || "content")
    end

    def local_projects(site)
      directory = File.join(content_root(site), "collections", "projects")
      return [] unless File.directory?(directory)

      Dir.glob(File.join(directory, "*.{md,markdown}")).sort.filter_map do |path|
        read_project(path)
      end
    end

    def read_project(path)
      raw = File.read(path)
      title = ""
      body = raw
      if raw.start_with?("---")
        _open, front, rest = raw.split(/^---\s*$/, 3)
        # Dates in the front matter are not needed here, and safe_load
        # rejects them unless Date is permitted.
        matched = front.to_s.match(/^title:\s*["']?(.*?)["']?\s*$/)
        title = matched[1].to_s if matched
        body = rest.to_s
      end
      { "title" => title, "body" => body.strip }
    rescue StandardError
      nil
    end

    def local_portraits(site)
      path = File.join(content_root(site), "pages", "home", "portraits.json")
      return [] unless File.file?(path)

      parsed = JSON.parse(File.read(path))
      parsed.is_a?(Array) ? parsed : []
    rescue StandardError
      []
    end
  end
end

module Pandorga
  class SpecimenPreviewTag < Liquid::Tag
    def render(context)
      site = context.registers[:site]
      site.data["home_specimen_preview"].to_s
    end
  end

  class HeroContactsTag < Liquid::Tag
    def render(context)
      site = context.registers[:site]
      site.data["home_hero_contacts_html"].to_s
    end
  end

  # Emits the section title with emphasis already parsed, so the runtime
  # does not rewrite the heading after first paint.
  class InlineTag < Liquid::Tag
    def initialize(tag_name, markup, tokens)
      super
      @name = markup.to_s.strip
    end

    def render(context)
      Pandorga::HomeShell.inline_html(lookup(context, @name))
    end

    def lookup(context, name)
      value = context[name]
      return value unless value.nil?

      head, tail = name.split(".", 2)
      return nil if tail.nil? || tail.empty?

      parent = context[head]
      parent.respond_to?(:[]) ? parent[tail] : nil
    end
  end
end

Liquid::Template.register_tag("pandorga_specimen_preview", Pandorga::SpecimenPreviewTag)
Liquid::Template.register_tag("pandorga_hero_contacts", Pandorga::HeroContactsTag)
Liquid::Template.register_tag("pandorga_inline", Pandorga::InlineTag)
