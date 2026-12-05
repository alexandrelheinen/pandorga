# frozen_string_literal: true

module Pandorga
  # Sitemap and robots text. No Jekyll dependency, so the gate can call it
  # without building a site.
  module Discovery
    module_function

    def origin(config)
      config = {} unless config.is_a?(Hash)
      pandorga = config["pandorga"]
      pandorga = {} unless pandorga.is_a?(Hash)
      identity = pandorga["identity"]
      identity = {} unless identity.is_a?(Hash)
      url = identity["url"].to_s.strip
      url = config["url"].to_s.strip if url.empty?
      url.sub(%r{/\z}, "")
    end

    def absolute(origin, path)
      path = path.to_s
      return path if path.match?(%r{\Ahttps?://}i)

      path = "/#{path}" unless path.start_with?("/")
      path = "/" if path.empty?
      base = origin.to_s.sub(%r{/\z}, "")
      return path if base.empty?

      "#{base}#{path}"
    end

    def public_paths(pages)
      Array(pages).filter_map do |page|
        data = page_data(page)
        next if data["sitemap"] == false

        url = page.respond_to?(:url) ? page.url.to_s : page["url"].to_s
        next if url.empty?
        next if File.extname(url).match?(/\A\.(xml|txt|json)\z/i)

        url
      end.uniq
    end

    def sitemap_xml(origin, paths, lastmods: {})
      locs = Array(paths).map { |path| absolute(origin, path) }.uniq
      mods = lastmods.is_a?(Hash) ? lastmods : {}
      body = locs.map do |loc|
        lastmod = mods[loc].to_s
        if lastmod.empty?
          "  <url><loc>#{xml_escape(loc)}</loc></url>"
        else
          "  <url><loc>#{xml_escape(loc)}</loc><lastmod>#{xml_escape(lastmod)}</lastmod></url>"
        end
      end.join("\n")
      <<~XML
        <?xml version="1.0" encoding="UTF-8"?>
        <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        #{body}
        </urlset>
      XML
    end

    def detail_paths(entries)
      Array(entries).filter_map do |entry|
        next unless entry.is_a?(Hash)

        url = entry["url"].to_s.strip
        next if url.empty?

        url.start_with?("/") ? url : "/#{url}"
      end.uniq
    end

    def detail_lastmods(origin, entries)
      mods = {}
      Array(entries).each do |entry|
        next unless entry.is_a?(Hash)

        url = entry["url"].to_s.strip
        next if url.empty?

        day = iso_date(entry["last_updated"]) || iso_date(entry["date"])
        next unless day

        mods[absolute(origin, url)] = day
      end
      mods
    end

    FEED_COLLECTIONS = %w[articles posts projects].freeze
    EPOCH = "1970-01-01T00:00:00Z"

    def atom_feed(origin, entries, site_name:)
      base = origin.to_s.sub(%r{/\z}, "")
      feed_url = absolute(base, "/feed.xml")
      home = absolute(base, "/")
      title = site_name.to_s.strip
      title = "Site" if title.empty?
      items = feed_items(entries)
      stamps = items.filter_map { |entry| rfc3339(entry["last_updated"]) || rfc3339(entry["date"]) }
      updated = stamps.max || EPOCH
      entries_xml = items.map { |entry| atom_entry(base, entry) }.join("\n")
      body = [
        %(<?xml version="1.0" encoding="UTF-8"?>),
        %(<feed xmlns="http://www.w3.org/2005/Atom">),
        %(  <title>#{xml_escape(title)}</title>),
        %(  <id>#{xml_escape(feed_url)}</id>),
        %(  <updated>#{updated}</updated>),
        %(  <link rel="self" href="#{xml_escape(feed_url)}"/>),
        %(  <link rel="alternate" href="#{xml_escape(home)}"/>),
        %(  <author><name>#{xml_escape(title)}</name></author>),
        entries_xml,
        %(</feed>),
        ""
      ].reject(&:empty?).join("\n")
      body.end_with?("\n") ? body : "#{body}\n"
    end

    def site_name(config)
      config = {} unless config.is_a?(Hash)
      pandorga = config["pandorga"]
      pandorga = {} unless pandorga.is_a?(Hash)
      identity = pandorga["identity"]
      identity = {} unless identity.is_a?(Hash)
      name = identity["name"].to_s.strip
      name = identity["short_name"].to_s.strip if name.empty?
      name = config["title"].to_s.strip if name.empty?
      name.empty? ? "Site" : name
    end

    def iso_date(value)
      text = value.to_s.strip
      match = text.match(/\A(\d{4}-\d{2}-\d{2})/)
      match ? match[1] : nil
    end

    def rfc3339(value)
      day = iso_date(value)
      day ? "#{day}T00:00:00Z" : nil
    end

    def feed_items(entries)
      Array(entries).select do |entry|
        entry.is_a?(Hash) && !entry["url"].to_s.strip.empty? &&
          FEED_COLLECTIONS.include?(entry["collection"].to_s.empty? ? entry["type"].to_s : entry["collection"].to_s)
      end.sort do |left, right|
        left_stamp = iso_date(left["last_updated"]) || iso_date(left["date"]) || ""
        right_stamp = iso_date(right["last_updated"]) || iso_date(right["date"]) || ""
        if left_stamp == right_stamp
          left["url"].to_s <=> right["url"].to_s
        else
          right_stamp <=> left_stamp
        end
      end
    end

    def atom_entry(origin, entry)
      link = absolute(origin, entry["url"])
      title = entry["title"].to_s.strip
      title = entry["slug"].to_s.strip if title.empty?
      title = "Untitled" if title.empty?
      summary = entry["description"].to_s.strip
      summary = entry["excerpt"].to_s.strip if summary.empty?
      when_stamp = rfc3339(entry["last_updated"]) || rfc3339(entry["date"]) || EPOCH
      summary_xml = summary.empty? ? "" : "\n    <summary>#{xml_escape(summary)}</summary>"
      [
        "  <entry>",
        "    <title>#{xml_escape(title)}</title>",
        "    <id>#{xml_escape(link)}</id>",
        "    <updated>#{when_stamp}</updated>",
        %(    <link rel="alternate" href="#{xml_escape(link)}"/>#{summary_xml}),
        "  </entry>"
      ].join("\n")
    end
    private_class_method :feed_items, :atom_entry

    def robots_txt(sitemap_url)
      <<~TXT
        User-agent: *
        Allow: /
        Disallow: /studio/

        Sitemap: #{sitemap_url}
      TXT
    end

    def xml_escape(value)
      value.to_s.gsub("&", "&amp;").gsub("<", "&lt;").gsub(">", "&gt;").gsub('"', "&quot;")
    end

    def page_data(page)
      return page.data if page.respond_to?(:data) && page.data.is_a?(Hash)

      data = page["data"]
      data.is_a?(Hash) ? data : {}
    end
    private_class_method :page_data
  end
end
