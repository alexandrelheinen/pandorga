# frozen_string_literal: true

require "json"
require "open3"
require "uri"

module Pandorga
  # Lookup rules for detail URLs. The head rewrite lives in
  # functions/_lib/detail-meta.mjs so the Pages Function and local serve
  # share one implementation. Spec: docs/features/detail-metadata.md.
  module DetailMeta
    ROUTES = [
      ["/articles/", "articles", "/pages/articles/"],
      ["/posts/", "posts", "/pages/blog/"],
      ["/blog/", "posts", "/pages/blog/"],
      ["/projects/", "projects", "/pages/projects/"],
      ["/products/", "products", "/pages/cv/"]
    ].freeze

    DETAIL_SOURCE = %r{\A/(?:articles|posts|blog|projects|products)/[^/]+/?\z}
    REDIRECT_STATUSES = [301, 302, 303, 307, 308].freeze

    module_function

    def normalize_path(path)
      value = path.to_s.split("?").first.to_s.split("#").first.to_s
      value = "/#{value}" unless value.start_with?("/")
      value = "#{value}/" unless value.end_with?("/")
      value
    end

    def match_detail_path(pathname)
      normalized = normalize_path(pathname)
      ROUTES.each do |prefix, collection, shell|
        next unless normalized.start_with?(prefix)

        rest = normalized.delete_prefix(prefix).delete_suffix("/")
        return nil if rest.empty? || rest.include?("/")

        slug = decode_slug(rest)
        return nil if slug.nil? || slug.empty? || slug.include?("/") || slug.include?("\\") || slug.start_with?(".")

        return { "collection" => collection, "slug" => slug, "shell" => shell }
      end
      nil
    end

    def decide(pathname, entries, redirects: [])
      match = match_detail_path(pathname)
      return { "kind" => "ignore" } unless match

      requested = normalize_path(pathname)
      Array(redirects).each do |rule|
        next unless rule.is_a?(Hash)
        from = (rule["from"] || rule[:from]).to_s
        to = (rule["to"] || rule[:to]).to_s
        next if from.empty? || to.empty?
        next unless normalize_path(from) == requested

        status = (rule["status"] || rule[:status] || 301).to_i
        return { "kind" => "redirect", "status" => status, "location" => to, "shell" => match["shell"] }
      end

      return { "kind" => "unavailable", "shell" => match["shell"] } unless entries.is_a?(Array)

      entry = resolve_entry(entries, match["slug"], match["collection"])
      return { "kind" => "missing", "shell" => match["shell"] } unless entry

      canonical = normalize_path(entry["url"])
      if !canonical.empty? && canonical != "/" && requested != canonical
        return {
          "kind" => "redirect",
          "status" => 301,
          "location" => entry["url"].to_s,
          "entry" => entry,
          "shell" => match["shell"]
        }
      end

      { "kind" => "hit", "entry" => entry, "shell" => match["shell"] }
    end

    def resolve_entry(entries, slug, collection)
      items = Array(entries).select { |entry| entry.is_a?(Hash) && collection_of(entry) == collection }
      exact = items.find { |entry| entry["slug"] == slug }
      return exact if exact

      aliased = items.find { |entry| Array(entry["aliases"]).include?(slug) }
      return aliased if aliased

      stripped = slug.to_s.sub(/^(?:\d{4}-\d{2}-\d{2}-|\d{8}-)/, "")
      return nil if stripped.empty? || stripped == slug

      items.find { |entry| entry["key"] == stripped }
    end

    def collection_of(entry)
      value = entry["collection"].to_s
      value.empty? ? entry["type"].to_s : value
    end

    def redirects_from_file(path)
      return [] unless path && File.file?(path)

      File.read(path).lines.filter_map do |line|
        stripped = line.strip
        next if stripped.empty? || stripped.start_with?("#")

        parts = stripped.split(/\s+/)
        next if parts.length < 3

        source, target, code = parts
        next if source.include?(":") || source.include?("*")
        next unless source.match?(DETAIL_SOURCE)

        status = code.to_i
        next unless REDIRECT_STATUSES.include?(status)

        { "from" => source, "to" => target, "status" => status }
      end
    end

    def config_from_shell(html)
      suffix = js_string(html, "siteSuffix")
      base = js_string(html, "contentBase")
      canonical = html.to_s[/rel="canonical"[^>]*href="([^"]+)"/, 1]
      canonical = html.to_s[/href="([^"]+)"[^>]*rel="canonical"/, 1] if canonical.nil?
      origin = origin_from(canonical)
      name = html.to_s[/"@type": "Person",\s*"name": ("(?:\\.|[^"\\])*")/, 1]
      site_name = name ? JSON.parse(name) : ""
      {
        "origin" => origin,
        "contentBase" => base,
        "siteSuffix" => suffix,
        "siteName" => site_name
      }
    end

    def rewrite_html(html, kind:, entry: nil, config: {})
      script = Pandorga.gem_path("functions/_lib/rewrite-stdin.mjs")
      return nil unless File.file?(script)

      payload = JSON.generate(
        "html" => html.to_s,
        "kind" => kind,
        "entry" => entry,
        "config" => config
      )
      stdout, status = Open3.capture2("node", script, stdin_data: payload)
      return nil unless status.success?

      stdout
    rescue StandardError
      nil
    end

    def read_response_body(res)
      body = res.body
      return body if body.is_a?(String)

      return nil unless body.respond_to?(:read)

      text = body.read
      body.close if body.respond_to?(:close)
      text.force_encoding("UTF-8")
    end

    def close_body(res)
      body = res.body
      return if body.is_a?(String) || body.nil?
      body.close if body.respond_to?(:close)
    end

    def apply_to_response!(res, original_path, root)
      index_path = File.join(root.to_s, "data", "writing_index.json")
      entries = nil
      if File.file?(index_path)
        parsed = JSON.parse(File.read(index_path))
        entries = parsed if parsed.is_a?(Array)
      end
      redirects = redirects_from_file(File.join(root.to_s, "_redirects"))
      decision = decide(original_path, entries, redirects: redirects)
      case decision["kind"]
      when "ignore", "unavailable"
        nil
      when "redirect"
        close_body(res)
        res.status = decision["status"]
        res["Location"] = decision["location"]
        res["Content-Length"] = "0"
        res.body = ""
      when "hit", "missing"
        html = read_response_body(res)
        return if html.nil? || html.empty?

        config = config_from_shell(html)
        rewritten = rewrite_html(html, kind: decision["kind"], entry: decision["entry"], config: config)
        body = rewritten || html
        res.body = body
        res["Content-Length"] = body.bytesize.to_s
        res.header.delete("etag") if res.respond_to?(:header)
        if decision["kind"] == "missing"
          res.status = 404
          res["X-Robots-Tag"] = "noindex"
        end
      end
    end

    def decode_slug(value)
      URI.decode_www_form_component(value.to_s)
    rescue ArgumentError
      nil
    end

    def js_string(html, key)
      match = html.to_s.match(/#{Regexp.escape(key)}:\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/)
      return "" unless match

      literal = match[1]
      return JSON.parse(literal) if literal.start_with?('"')

      literal[1..-2]
    rescue JSON::ParserError
      ""
    end

    def origin_from(url)
      return "" if url.nil? || url.empty?
      return "" unless url.match?(%r{\Ahttps?://}i)

      uri = URI.parse(url)
      origin = "#{uri.scheme}://#{uri.host}"
      origin = "#{origin}:#{uri.port}" if uri.port && ![80, 443].include?(uri.port)
      origin
    rescue URI::InvalidURIError
      ""
    end
    private_class_method :decode_slug, :js_string, :origin_from
  end
end
