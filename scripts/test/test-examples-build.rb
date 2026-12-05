# frozen_string_literal: true

# Refs: PLT-AC-6 — examples build with the static backend and fictional persona.
require "pathname"
require "open3"
require "fileutils"

ROOT = Pathname.new(__dir__).join("../..").expand_path
EXE = ROOT.join("exe/pandorga")

def run!(*cmd, chdir:)
  env = {
    "RUBYOPT" => "-I#{ROOT.join('lib')}",
    "PANDORGA_SITE_ROOT" => chdir.to_s,
    "CONTENT_API_BASE_URL" => "",
    "CONTENT_EXPORT_SKIP_VALIDATE" => "1",
    "JEKYLL_ENV" => "production"
  }
  stdout, stderr, status = Open3.capture3(env, *cmd, chdir: chdir.to_s)
  return [stdout, stderr] if status.success?

  warn "FAIL test-examples-build: #{cmd.join(' ')} (cwd=#{chdir})\n#{stdout}\n#{stderr}"
  exit 1
end

%w[minimal full].each do |name|
  example = ROOT.join("examples", name)
  unless example.join("_config.yml").file?
    warn "FAIL test-examples-build: missing #{example}"
    exit 1
  end

  FileUtils.rm_rf(example.join("_site"))
  FileUtils.rm_rf(example.join("_content_json"))

  redirects_path = example.join("_redirects")
  original_redirects = redirects_path.file? ? redirects_path.read : nil

  begin
  run!("bundle", "install", "--quiet", chdir: example) if example.join("Gemfile").file?
  run!("ruby", EXE.to_s, "export", "content", "_content_json", chdir: example)
  run!("bundle", "exec", "jekyll", "build", "--quiet", chdir: example)

  index = example.join("_site/index.html")
  unless index.file?
    warn "FAIL test-examples-build: #{name} missing _site/index.html"
    exit 1
  end
  html = index.read
  if html.match?(/Alexandre L\. Heinen|Loeblein Heinen/i)
    warn "FAIL test-examples-build: #{name} home HTML leaked owner identity"
    exit 1
  end
  if html.include?("Ada Example") == false && name == "full"
    warn "FAIL test-examples-build: full example missing fictional persona"
    exit 1
  end
  unless html.include?("home-hero") || html.include?("home-ledger")
    warn "FAIL test-examples-build: #{name} home layout missing"
    exit 1
  end
  static_summary = 'id="home-cv-summary" class="home-hero-summary font-body" data-content-static>'
  if name == "full"
    unless html.include?(static_summary) && html.include?("Ada Example designs publishing frames")
      warn "FAIL test-examples-build: full home summary is not static HTML"
      exit 1
    end
    if html.include?('data-content-fragment="cv/summary"')
      warn "FAIL test-examples-build: full home still hydrates the summary"
      exit 1
    end
    {
      "pages/articles/index.html" => "Articles",
      "pages/blog/index.html" => "Rascunhos",
      "pages/projects/index.html" => "Projects"
    }.each do |rel, title|
      listing = example.join("_site", rel).read
      heading = listing[/<h1 class="page-header-title.*?<\/h1>/m].to_s
      unless heading.include?(title) && heading.include?("data-content-static") && !heading.include?("Loading...")
        warn "FAIL test-examples-build: #{rel} static h1 is #{heading.inspect}"
        exit 1
      end
    end
  else
    unless html.include?('id="home-cv-summary" class="home-hero-summary font-body" data-content-fragment="cv/summary" data-content-quiet')
      warn "FAIL test-examples-build: minimal home dropped the summary fallback"
      exit 1
    end
    if html.include?(static_summary)
      warn "FAIL test-examples-build: minimal home inlined a missing summary"
      exit 1
    end
  end
  origin = name == "full" ? "https://example.org" : "https://example.com"
  sitemap = example.join("_site/sitemap.xml").read
  robots = example.join("_site/robots.txt").read
  unless sitemap.include?("<loc>#{origin}/</loc>") || sitemap.include?("<loc>#{origin}/index.html</loc>")
    warn "FAIL test-examples-build: #{name} sitemap missing the home URL\n#{sitemap}"
    exit 1
  end
  unless robots.include?("Sitemap: #{origin}/sitemap.xml")
    warn "FAIL test-examples-build: #{name} robots missing the sitemap line\n#{robots}"
    exit 1
  end
  built_redirects_path = example.join("_site/_redirects")
  unless built_redirects_path.file?
    warn "FAIL test-examples-build: #{name} missing built _redirects"
    exit 1
  end
  built_redirects = built_redirects_path.read
  [
    "/articles/:slug /pages/articles/ 200",
    "/posts/:slug /pages/blog/ 200",
    "/blog/:slug /pages/blog/ 200",
    "/projects/:slug /pages/projects/ 200",
    "/products/:slug /pages/cv/ 200"
  ].each do |line|
    unless built_redirects.include?(line)
      warn "FAIL test-examples-build: #{name} built _redirects missing #{line}\n#{built_redirects}"
      exit 1
    end
  end
  if original_redirects && redirects_path.read != original_redirects
    warn "FAIL test-examples-build: #{name} build edited the source _redirects"
    exit 1
  end
  unless html.include?('rel="alternate"') && html.include?('application/atom+xml') && html.include?('href="/feed.xml"')
    warn "FAIL test-examples-build: #{name} home does not link the Atom feed"
    exit 1
  end
  if html.include?("pandorga-static-summary")
    warn "FAIL test-examples-build: #{name} shell baked a detail summary"
    exit 1
  end
  feed_path = example.join("_site/feed.xml")
  unless feed_path.file?
    warn "FAIL test-examples-build: #{name} missing feed.xml"
    exit 1
  end
  feed = feed_path.read
  unless feed.include?('xmlns="http://www.w3.org/2005/Atom"') && feed.include?("<updated>")
    warn "FAIL test-examples-build: #{name} feed is not Atom\n#{feed}"
    exit 1
  end
  if name == "full"
    %w[
      /articles/2026-01-01-welcome/
      /posts/2026-01-02-note/
      /projects/demo-kit/
      /products/ledger-tool/
    ].each do |path|
      loc = "#{origin}#{path}"
      unless sitemap.include?("<loc>#{loc}</loc>")
        warn "FAIL test-examples-build: sitemap missing detail #{loc}"
        exit 1
      end
      page = example.join("_site#{path}index.html")
      if page.file?
        warn "FAIL test-examples-build: static detail page #{page}"
        exit 1
      end
    end
    unless feed.include?("Welcome to the full example") && feed.include?("A short draft note") && feed.include?("Demo Kit")
      warn "FAIL test-examples-build: feed missing entry titles\n#{feed}"
      exit 1
    end
    if feed.include?("/products/ledger-tool/")
      warn "FAIL test-examples-build: feed lists a product"
      exit 1
    end
  else
    loc = "#{origin}/articles/2026-01-01-hello/"
    unless sitemap.include?("<loc>#{loc}</loc>")
      warn "FAIL test-examples-build: sitemap missing detail #{loc}"
      exit 1
    end
    unless feed.include?("Hello from Pandorga")
      warn "FAIL test-examples-build: minimal feed missing the article title\n#{feed}"
      exit 1
    end
  end
  unless html.include?('application/ld+json') && html.include?('"@type": "Person"')
    warn "FAIL test-examples-build: #{name} home is missing JSON-LD"
    exit 1
  end
  ledger_faces = "family=Ancizar+Serif:ital,wght@0,400;0,600;1,400"
  unless html.include?(ledger_faces) && html.include?("&display=swap") && html.include?("__pandorgaFontsHref")
    warn "FAIL test-examples-build: #{name} home dropped the ledger font request"
    exit 1
  end
  unless html.include?("--font-title: 'Ancizar Serif', 'Pandorga Ancizar Fallback', serif")
    warn "FAIL test-examples-build: #{name} home dropped the title face"
    exit 1
  end
ensure
  redirects_path.write(original_redirects) if original_redirects
end
end

puts "PASS test-examples-build"
