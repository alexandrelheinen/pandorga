# frozen_string_literal: true

require "date"
require "fileutils"
require "json"
require "pathname"
require "yaml"
require "pandorga/commands/studio_schema"
require "pandorga/detail_meta"
require "pandorga/discovery"
require "pandorga/registry"

module Pandorga
  module Commands
    # Option A (PLT-0.2): copy functions/ and studio/ from the gem into the site root
    # so Cloudflare Pages can compile Functions from the project root, then apply
    # site taxonomies and overrides to studio/schema.yml (PLT-AC-43).
    class InstallFunctions
      STAMP = ".pandorga-version"

      def run(argv)
        dest_root = Pathname.new(argv[0] || Dir.pwd).expand_path
        gem_functions = Pathname.new(Pandorga.gem_path("functions"))
        gem_studio = Pathname.new(Pandorga.gem_path("studio"))

        unless gem_functions.directory?
          warn "error: gem has no functions/ directory at #{gem_functions}"
          return 1
        end

        copy_tree(gem_functions, dest_root.join("functions"))
        copy_tree(gem_studio, dest_root.join("studio")) if gem_studio.directory?
        hydrate_studio_schema(dest_root)
        write_site_config(dest_root)

        stamp = dest_root.join("functions", STAMP)
        stamp.write("#{Pandorga::VERSION}\n")
        puts "pandorga install-functions: copied to #{dest_root} (v#{Pandorga::VERSION})"
        0
      end

      private

      def copy_tree(src, dest)
        FileUtils.rm_rf(dest) if dest.exist?
        FileUtils.mkdir_p(dest.dirname)
        FileUtils.cp_r(src, dest)
      end

      def hydrate_studio_schema(dest_root)
        config_path = dest_root.join("_config.yml")
        schema_path = dest_root.join("studio", "schema.yml")
        return unless config_path.file? && schema_path.file?

        config = load_yaml(config_path)
        schema = load_yaml(schema_path)
        return unless schema.is_a?(Hash)

        missing = StudioSchema.apply_taxonomies!(schema, config)

        overrides_path = dest_root.join("studio.overrides.yml")
        if overrides_path.file?
          extra = load_yaml(overrides_path)
          StudioSchema.apply_overrides!(schema, extra) if extra.is_a?(Hash)
        end

        header = "# Installed by pandorga install-functions #{Pandorga::VERSION}; " \
                 "tag vocabularies come from _config.yml pandorga.taxonomies.\n"
        schema_path.write("#{header}#{YAML.dump(schema)}")

        missing.each do |name|
          warn "pandorga install-functions: warning: no taxonomy for #{name}; its Studio tags picker is empty"
        end
      end

      def load_yaml(path)
        YAML.safe_load(path.read, permitted_classes: [Date, Time], aliases: true) || {}
      end

      def write_site_config(dest_root)
        config_path = dest_root.join("_config.yml")
        config = config_path.file? ? load_yaml(config_path) : {}
        config = {} unless config.is_a?(Hash)
        payload = {
          "contentBase" => content_base(config),
          "origin" => Pandorga::Discovery.origin(config),
          "siteName" => Pandorga::Discovery.site_name(config),
          "siteSuffix" => site_suffix(config),
          "redirects" => Pandorga::DetailMeta.redirects_from_file(dest_root.join("_redirects").to_s)
        }
        dest_root.join("functions/_lib/site-config.js").write("export const siteConfig = #{JSON.generate(payload)};\n")
      end

      def content_base(config)
        return "" if PandorgaRegistry.static_backend?(config)

        PandorgaRegistry.content_base_url(config)
      end

      def site_suffix(config)
        pandorga = config["pandorga"]
        pandorga = {} unless pandorga.is_a?(Hash)
        identity = pandorga["identity"]
        identity = {} unless identity.is_a?(Hash)
        short = identity["short_name"].to_s.strip
        short = identity["name"].to_s.strip if short.empty?
        short = config["author"].to_s.strip if short.empty?
        short.empty? ? "" : " | #{short}"
      end
    end
  end
end
