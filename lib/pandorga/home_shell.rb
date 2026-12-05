# frozen_string_literal: true

require "cgi"
require "json"
require "net/http"
require "uri"

module Pandorga
  # Build-time hero pool and specimen preview for a content shell.
  # The public page either has the project files locally or reads them
  # from the content API. Both shapes feed the same preview.
  module HomeShell
    module_function

    OPEN_TIMEOUT = 3
    READ_TIMEOUT = 5

    def fetch_json(url)
      uri = URI(url.to_s)
      return nil unless uri.is_a?(URI::HTTP)

      http = Net::HTTP.new(uri.host, uri.port)
      http.use_ssl = uri.scheme == "https"
      http.open_timeout = OPEN_TIMEOUT
      http.read_timeout = READ_TIMEOUT
      request = Net::HTTP::Get.new(uri)
      response = http.request(request)
      return nil unless response.is_a?(Net::HTTPSuccess)

      JSON.parse(response.body)
    rescue StandardError
      nil
    end

    def blurb_for(entry)
      return "" unless entry.is_a?(Hash)

      %w[tagline excerpt description body].each do |key|
        text = entry[key].to_s.strip
        return text unless text.empty?
      end
      ""
    end

    def longest_project(entries)
      list = Array(entries).select { |entry| entry.is_a?(Hash) }
      list.max_by { |entry| [blurb_for(entry).length, entry["title"].to_s.length] }
    end

    def preview_html(entry)
      return "" unless entry.is_a?(Hash)

      title = entry["title"].to_s.strip
      blurb = blurb_for(entry)
      return "" if title.empty? && blurb.empty?

      title = "Project" if title.empty?
      plate = '<div class="ledger-poster" aria-hidden="true"></div>'
      lines = preview_lines(blurb)
      copy = blurb.empty? ? "" : %(<p class="ledger-card-copy font-body" style="--home-preview-lines: #{lines}">#{escape(blurb)}</p>)
      <<~HTML.strip
        <article class="ledger-system-card home-project-specimen home-project-specimen--preview" aria-hidden="true">
          <div class="home-specimen-strip"><span class="code-technical home-specimen-folio">#01</span></div>
          <div class="home-specimen-figure">#{plate}<h3 class="card-title ledger-card-title home-specimen-title"><span class="ledger-card-stretch">#{escape(title)}</span></h3></div>
          #{copy}
          <div class="ledger-card-foot home-specimen-foot"><span class="ledger-cta ledger-cta--emphasis home-specimen-open" aria-hidden="true"><span>Open project</span></span></div>
        </article>
      HTML
    end

    def absolute_media(base, path)
      value = path.to_s.strip
      return "" if value.empty?
      return value if value.match?(%r{\Ahttps?://}i)

      root = base.to_s.sub(%r{/+\z}, "")
      relative = value.sub(%r{\A/+}, "")
      return value if root.empty?
      return "#{root}/#{relative}" if relative.start_with?("media/")

      value.start_with?("/") ? value : "#{root}/#{relative}"
    end

    def absolute_srcset(base, srcset)
      srcset.to_s.split(",").filter_map do |part|
        bits = part.strip.split(/\s+/)
        next if bits.empty?

        bits[0] = absolute_media(base, bits[0])
        bits.join(" ")
      end.join(", ")
    end

    def normalize_pool(base, entries)
      Array(entries).filter_map do |entry|
        next unless entry.is_a?(Hash)

        src = absolute_media(base, entry["src"])
        next if src.empty?

        record = { "src" => src }
        srcset = absolute_srcset(base, entry["srcset"])
        sizes = entry["sizes"].to_s.strip
        record["srcset"] = srcset unless srcset.empty?
        record["sizes"] = sizes unless sizes.empty?
        record
      end
    end

    def escape(text)
      CGI.escapeHTML(text.to_s)
    end

    # The portrait the document preloads is the one the page shows.
    # A pin wins; otherwise the first pool entry. JS must not roll a
    # different file after that (PLT-AC-126).
    def choose_portrait(pool, prefer)
      list = Array(pool).select { |entry| entry.is_a?(Hash) && !entry["src"].to_s.empty? }
      return nil if list.empty?

      needle = prefer.to_s.strip.downcase
      unless needle.empty?
        found = list.find { |entry| entry["src"].to_s.downcase.include?(needle) }
        return found if found
      end
      list.first
    end

    def summary_html(markdown)
      text = markdown.to_s.strip
      return "" if text.empty?

      text.split(/\n{2,}/).map { |part| "<p>#{escape(part.strip)}</p>" }.join
    end

    def hero_contacts_html(contacts)
      Array(contacts).filter_map { |contact|
        next unless contact.is_a?(Hash)

        name = contact["name"].to_s.strip
        href = contact["href"].to_s.strip
        next if name.empty? || href.empty?

        icon = contact["icon"].to_s
        mailto = href.start_with?("mailto:")
        target = mailto ? "" : ' target="_blank" rel="noopener"'
        icon_html = icon.empty? ? "" : %(<span class="material-symbols-outlined ledger-cta-icon" aria-hidden="true">#{escape(icon)}</span>)
        %(<a href="#{escape(href)}"#{target} class="ledger-cta ledger-cta--emphasis ledger-cta--emphasis-alt home-hero-cta">#{icon_html}<span>#{escape(name)}</span></a>)
      }.join
    end

    def preview_lines(text)
      length = text.to_s.strip.length
      return 2 if length.zero?

      [(length / 42.0).ceil, 2].max
    end

    # Section titles use the same *emphasis* the runtime parses. The note
    # and the title have to be that HTML on the first paint, or the band
    # below them drops when the text arrives (PLT-AC-131).
    def inline_html(text)
      value = text.to_s.strip
      return "" if value.empty?

      escape(value).gsub(/\*([^*]+)\*/, "<em>\\1</em>")
    end
  end
end
