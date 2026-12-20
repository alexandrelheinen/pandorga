# Platform and website separation migration plan

Status: **v1.2 ships a generic Expo Android Studio shell** under
`studio-mobile/` (git only; not in the Ruby gem). v1.1 already shipped
`pandorga new` and registry-driven listing runtimes; RubyGems publish remains
ready (`gem build` / `gem push`). Phase 0 spikes and §13 defaults are recorded
in [decisions.md](decisions.md) (`PLT-0.1`–`PLT-0.5`). Sites use the page
registry plus Jekyll layouts today; full §5.3 template packages continue to
evolve. The phase narrative below is the migration plan that produced this cut.

This repository currently holds two mixed concepts. It contains a publishing platform, which includes a Jekyll shell, a browser runtime, an R2 exporter, the Studio, and testing gates. It also contains the website of a specific person, which includes content, a private CV, studies, visual identity, and Cloudflare configuration. This document outlines a plan to extract the platform into a public, polished, and documented repository. The `website` repository will remain as a content manager and specific site implementation that consumes the platform as a versioned dependency.

Traceability prefix is `PLT`. See `[.guidelines/workflow/sdd.md](../../.guidelines/workflow/sdd.md)`.

## 1. Repository name

The proposed name is **pandorga**.

Pandorga is the word for kite in Southern Brazil, representing a light frame of sticks that only flies when someone glues the paper, chooses the colors, and releases the line. The metaphor represents exactly the boundary of this plan. The platform is the frame (templates, runtime, pipeline, Studio), while the website is the paper (content, identity, palette). The name is short, pronounceable in English, does not collide with any known tool in the Jekyll ecosystem, and provides natural names to the artifacts.

| Artifact | Name |
|---|---|
| Repository | `pandorga` |
| Gem (theme + plugins + CLI) | `pandorga` |
| CLI commands | `pandorga export`, `pandorga publish`, `pandorga doctor`, `pandorga new` |
| Reusable workflow | `<owner>/pandorga/.github/workflows/content-pipeline.yml@v1` |
| Editor | Pandorga Studio |

Alternatives, in case the owner prefers a descriptive name over a brand name, include `ledger-press` (referencing the "Architectural Ledger" design system) or `headless-folio`. Before settling on a name, phase 0 will verify availability on GitHub, RubyGems, and npm (§11, `PLT-0.4`).

The asset file `assets/images/pandorga-*.svg` and the include `page/hero-pandorga.html` belong to the website art, not the platform, and will remain in the `website` repository (§4). The platform name must not drag the specific art along with it.

## 2. Intent

The target audience includes anyone who wants a personal writing and portfolio website with a static shell, content served as JSON, and a custom CMS, without a Node pipeline for the public site. The first user is this website.

**Expected results**

1. A public `pandorga` repository that anyone can clone, configure, and publish without reading the code, containing examples that run without a Cloudflare account.
2. The `website` repository reduced to content, configuration, visual identity, and the few extensions that only make sense locally (private CV in PDF, studies, homepage art).
3. Modular pages where a page equals a template plus a collection. Declaring a page in the configuration is enough to make it appear in the navigation, on the homepage, in the routes, in the exporter, and in the Studio.

**Out of scope**

- Replacing Jekyll, Tailwind CDN, or R2. The platform inherits the current constraints (no Node build for the public site, no JS bundler, field-oriented rendering).
- Changing public URLs of this website. Every existing URL will continue to resolve after the migration (`PLT-AC-9`).
- Publishing the private CV, not even as an example (§6.4).

**Constraints**

- No Node build for the public site, no JS bundler, and Tailwind loaded via CDN (`AGENTS.md` § Constraints). The Studio remains the only piece compiled with Vite, and compilation happens in the platform CI, not during the website deployment.
- The runtime in `_includes/content-runtime/` remains a single module, concatenated in order.
- The names of editorial includes (`figure.html`, `xcite.html`, etc.) do not change and do not move from the root of `_includes/`, as they appear in published Markdown.
- Target stack is Ruby 3.3+ and Jekyll 4.3, with Cloudflare Pages and R2 as the documented deployment target.
- Field-oriented rendering ensures a template does not draw an element without a supporting field.
- No phase can leave production with a broken URL or expose private content, not even temporarily.

## 3. Boundary principles

1. The platform does not know the owner. No name, email, URL, bucket ID, Clerk ID, GitHub repository, tag vocabulary, or editorial text exists inside `pandorga`. All of this comes from the website configuration. A privacy gate (§6.3) fails the CI if anything leaks.
2. The website does not contain platform code. If a file in the `website` repository implements something that another site would also use, it is in the wrong repository. Local extensions exist, but through documented extension points (§5.6), not by copying and editing layouts.
3. Pages have a single source of truth. Navigation, homepage, routes, export, and Studio schema all derive from the same page registry (§5.2). Currently, this information is scattered across `_data/nav.yml`, `pages/*/index.html`, `_layouts/home.html`, `_redirects`, `export-content-json.rb`, `content_site_adapter.rb`, `tag_validator.rb`, and `studio/schema.yml`.
4. The platform is versioned, not copied. The `website` repository pins a version (`~> 0.x`) and updates via pull request. No hand-edited submodules are allowed.

## 4. Inventory of artifact destinations

This inventory is based on the current tree. "Platform" means moving the file to `pandorga` and generalizing what is coupled. "Website" means keeping the file in `website`.

| Current path | Destination | Note |
|---|---|---|
| `_layouts/shell.html`, `text.html`, `article.html`, `post.html`, `project.html`, `product.html` | Platform | Remove `Alexandre L. Heinen` from title suffix and default author. Read from `site.pandorga.identity`. |
| `_layouts/articles.html`, `blog.html`, `projects.html`, `resources.html`, `network.html`, `bibliography.html`, `cv.html` | Platform as templates (§5.3) | Each layout becomes a template module. |
| `_layouts/home.html` | Platform | Fixed bands become a loop over the page registry (§5.4). The hero becomes a module. |
| `_layouts/cv-print.html`, `_includes/cv/cv-print-*`, `_private/`, `_config_private.yml` | **Website** | Private CV with embedded contact data in `cv-print-header.html`. |
| `_includes/content-runtime/*` (15 fragments) | Platform | It remains a monolithic module and gains a template registry. |
| `_includes/page/*`, `_includes/theme/*` | Platform | Except `hero-pandorga.html` which goes to the website. |
| `_includes/figure.html`, `xcite.html`, `plotly.html`, `youtube*.html`, `video.html`, `tweet.html`, `mathjax.html` | Platform | Names stay in the root of `_includes/` because they appear in published Markdown. |
| `_includes/chord-tab.html`, `transcription.html`, `dict-card.html`, `cut-in.html`, `ongoing-product.html` | Platform as optional includes | These are generic. Phase 1 will check if any depend on data from this website. |
| `_plugins/*` | Platform (`lib/pandorga/`) | `tag_validator.rb` loses the embedded vocabulary (§5.2). `content_site_adapter.rb` and `timeline.rb` lose the fixed list of collections. |
| `_plugins/job_sections.rb`, `timeline.rb` | Platform (`cv` template) | |
| `_data/themes/*.yml`, `_data/translations.yml` | Platform as default, website overrides | The Architectural Ledger theme becomes the default theme. |
| `_data/nav.yml` | Removed | Generated by the page registry. |
| `pages/*/index.html` | Removed | Generated, except `pages/license/` which stays in the website. |
| `_redirects` | Split | Detail rules are generated by the platform. Legacy slugs and the content-key redirects block remain in the website. |
| `assets/css/base.css`, `article.css`, `global-link.css`, `assets/css/ledger/*` | Platform | Per-page CSS moves to the corresponding template. |
| `assets/css/cv-print.css` | Website | |
| `assets/tailwind-play.js` | Platform | |
| `assets/icons/favicon.svg`, `assets/images/*`, `favicon.ico` | Website | The platform provides a neutral favicon, the maskable launcher icons, and OG assets. A site file at the same path replaces the gem file. |
| `scripts/content/*`, `scripts/lib/*` | Platform (`pandorga` CLI) | `export-content-json.rb` will read the registry instead of the fixed list on lines 643 to 652. |
| `scripts/content/hero_portraits.rb`, `band_art.rb` | Platform | Generic mechanisms. The photos and palette belong to the website. |
| `scripts/pdf/*` | Platform (optional) | PDF generation from Markdown is useful for any website. |
| `scripts/cv/*` | **Website** | Generates the private CV PDFs. |
| `scripts/visual/*` | Platform | The list of pages to photograph comes from the registry. |
| `scripts/guidelines/*` | Website | The guidelines package belongs to the owner. The platform only reads a configurable URL. |
| `scripts/test/*` (35 gates) | Split (§8) | |
| `studio-app/`, `studio/` (build), `functions/api/studio/` | Platform | Remove `alexandrelheinen/website` as default `GITHUB_REPO` and the `origin.includes("alexandrelheinen")` from CORS. |
| `studio/schema.yml` | Generated | Composed of template schemas plus website overrides (§5.5). |
| `studio-mobile/` | Platform (optional, phase 6) | `dev.alexandrelheinen.studio` and the default URL become configuration variables. |
| `content/**` | **Website** | All editorial content. |
| `studies/**` | **Website** | Study data and scripts. |
| `docs/editorial/*`, `docs/content/taxonomy.md`, `docs/projects-illustration.md`, `docs/features/reimagined-borders.md` | Website | Editorial and design decisions for this website. |
| `docs/content/architecture.md`, `elements.md`, `studio.md`, `docs/deploy/cloudflare.md`, feature specs | Platform, rewritten in English | The website keeps a summary of the Pages project, with real IDs, in its own repository. |
| `DESIGN.md` | Platform (default theme) and a note in the website | |
| `.guidelines/` (private SSH submodule) | Website | The platform does not depend on it and documents its own conventions in `CONTRIBUTING.md`. |
| `.github/workflows/content-pipeline.yml`, `content-detail-url-gate.yml`, `visual-inspection.yml`, `python-quality.yml` | Platform as reusable workflows. Website calls with `uses:` | |
| `.github/workflows/generate-private-cv.yml`, `guidelines-pipeline.yml` | Website | |
| `LICENSE` (MIT) | Platform as MIT, holder to be decided (§13) | |
| `LICENSE-CONTENT` (CC BY 4.0), `pages/license/` | Website | The platform provides the `content_license` mechanism without a holder. |

## 5. Platform architecture

### 5.1 Distribution

The platform is a single gem that acts simultaneously as a Jekyll theme (`_layouts`, `_includes`, `assets`), a plugin (`lib/pandorga/**`, registered via `plugins:`), and a CLI (`exe/pandorga`). The website declares it as follows.

```ruby
# website/Gemfile
gem "pandorga", github: "<owner>/pandorga", tag: "v0.3.0"
```

```yaml
# website/_config.yml
theme: pandorga
plugins: [pandorga]
```

Using a Git source instead of RubyGems in the early versions avoids publishing too soon. Cloudflare Pages already runs `bundle install` during the build, so the Git source works without infrastructure changes. This will be verified in phase 0 (`PLT-0.1`).

During joint development, running `bundle config local.pandorga ../pandorga` points the website to the local checkout without editing the `Gemfile`.

The Studio and Pages Functions present the most difficult challenge. Cloudflare Pages reads `functions/` from the project root, not from inside a gem. There are two options to be decided by the `PLT-0.2` spike.

Option A is preferred. The Pages build command runs `bundle exec pandorga install-functions && jekyll build`, which copies `functions/` and the already compiled `studio/` from inside the gem to the root before Pages compiles the Functions. Nothing is vendored in the website Git repository.

Option B is the fallback. The command `pandorga sync` copies the files to the website and saves the version in `functions/.pandorga-version`. A gate in the website fails if the copy diverges from the version pinned in `Gemfile.lock`.

The Vite `studio-app` is compiled in the platform CI and published as a release artifact. The gem embeds the compiled `studio/` directory. The website remains without a Node build.

### 5.2 Page registry

A single configuration key describes the website pages. An example with the seven pages of this website is shown below.

```yaml
# website/_config.yml
pandorga:
  identity:
    name: "…"                # title, <title> suffix, default author, BibTeX
    first_name: "…"          # optional hero given name and top-bar wordmark
    last_name: "…"           # optional hero family name, kept whole
    url: "https://…"
    locale: en
  content:
    backend: r2              # r2 | static (static = JSON served from _site itself)
    base_url: "https://…"
  studio:
    repo: "<owner>/website"
    allowed_origins: ["https://…"]

  pages:
    - key: cv
      template: cv
      collections: { jobs: jobs, products: products, profile: data }
      path: /pages/cv/
      nav:  { group: Profile, icon: article_person }
      home: { band: hero }

    - key: projects
      template: portfolio
      collection: projects
      path: /pages/projects/
      detail: /projects/:slug/
      nav:  { group: Profile, icon: terminal }
      home: { limit: 4 }

    - key: articles
      template: articles
      collection: articles
      path: /pages/articles/
      detail: /articles/:slug/
      language: en
      accent: green
      taxonomy: { tags: [AI, Data, Robotics], max: 3, min: 1 }   # example vocabulary; each site declares its own
      nav:  { group: Writing, icon: newsmode }
      home: { featured: true, limit: 3 }

    - key: blog
      template: blog
      collection: posts
      path: /pages/blog/
      detail: /posts/:slug/
      language: pt-BR
      accent: ochre
      taxonomy: { tags: [arte, pesquisa, técnico], max: 3 }   # example vocabulary
      nav:  { group: Writing, icon: stylus_note }
      home: { limit: 4 }

    - key: resources
      template: media
      collection: resources
      path: /pages/sources/
      detail: /sources/:slug/
      nav:  { group: References, icon: media_link }
      home: { band: index, group: references }

    - key: network
      template: network
      sources: [articles, blog]          # pages, not collections
      path: /pages/network/
      nav:  { group: References, icon: flowchart }
      home: { band: index, group: references }

    - key: bibliography
      template: bibliography
      collection: bibliography
      cited_by: [articles, blog]
      path: /pages/bibliography/
      home: { band: index, group: references }
```

Registry rules are as follows.

The `template` attribute selects the module (§5.3). The `collection` attribute (or `collections`, when the template has more than one slot) points to folders inside `content/collections/`. Two pages can use the same template with different collections, such as two blogs in different languages.

The list order defines the navigation and homepage order. Setting `nav: false` removes the page from the menu. Setting `home: false` removes it from the homepage. If omitted, template defaults apply, meaning every declared page enters the tree and the homepage.

Everything that is currently editorial text, like titles, kickers, and band notes, remains in `content/pages/headers.yml`, indexed by `key`. The registry only states what exists. The content dictates how it is presented.

The `taxonomy` attribute replaces the `VOCABULARY` embedded in `tag_validator.rb`. The platform validates against what the website declares.

The registry is validated during the build using the schema in `lib/pandorga/registry/schema.yml`. A duplicate key, unknown template, non-existent collection, or conflicting route will fail the build with a message pointing to the line.

**Artifacts generated from the registry**

| Maintained manually today | Generated by the platform |
|---|---|
| `pages/<name>/index.html` | A Jekyll generator creates a `PageWithoutAFile` per entry. |
| `_data/nav.yml` | Available at `site.data.pandorga_nav`, grouped by `nav.group`. |
| Fixed bands in `_layouts/home.html` | A loop over pages with an active `home` attribute (§5.4). |
| Detail rules in `_redirects` | A generated block. The website keeps only legacy redirects. |
| Collection list in `export-content-json.rb` and `content_site_adapter.rb` | The exporter iterates over the registry. |
| `studio/schema.yml` | Composed dynamically (§5.5). |
| Page list for `visual-inspection` | Read directly from the registry. |

### 5.3 Templates

A template is a self-contained directory with an explicit contract.

```text
templates/<name>/
├── template.yml      # collection slots, mandatory and optional fields, nav and home defaults, detail routes
├── layout.html       # becomes _layouts/pandorga/<name>.html
├── home-band.html    # homepage band (optional)
├── runtime.js.html   # registers listing and detail logic in ContentRuntime.templates
├── style.css         # currently found in assets/css/ledger/<page>.css
├── studio.yml        # Studio fields for each collection slot
├── fixtures/         # minimal collection used by tests and examples
└── README.md         # contract, configuration, screenshot
```

The central runtime in `_includes/content-runtime/` remains a single module, as required by `AGENTS.md`. It gains `ContentRuntime.templates.register(name, {...})`. The listing code that currently lives in inline `<script>` tags inside each layout (400 to 460 lines of script in each of `articles.html`, `blog.html`, and `projects.html`) moves to the `runtime.js.html` of the template. Each layout loads only its own script.

The seven templates mapped to their current equivalents are listed below.

| Template | Current page | Collection slots | Detail | Default homepage band |
|---|---|---|---|---|
| `cv` | `/pages/cv/` | `jobs`, `products`, `profile` (data) | `/products/:slug/` | `hero` (summary + contacts + optional portrait) |
| `articles` | `/pages/articles/` | one writing collection | yes | grid of cards with featured item |
| `blog` | `/pages/blog/` | one writing collection | yes | dense list (ledger) |
| `media` | `/pages/sources/` | `resources` | `?resource=` | panel in the references group |
| `network` | `/pages/network/` | none. Derives from pages in `sources` | no | panel with graph art |
| `bibliography` | `/pages/bibliography/` | `bibliography` plus pages in `cited_by` | no | panel in the references group |
| `portfolio` | `/pages/projects/` | `projects` | yes | grid of system cards |

The `articles` and `blog` templates share the writing contract (`title`, `key`, `date`, `tags`, `language`, `thumbnail`, Markdown body with includes) and feed the `writing_index`, the network, and the citations. The only difference is the presentation. Any writing template page automatically enters the writing index. The `network` and `bibliography` templates declare which pages they read from.

The `cv` template only exports `body_public`. The rule currently in `PRIVATE_JOB_EXPORT_FIELDS` (`export-content-json.rb`, line 279) is reversed. The contract lists the exportable fields, and any other field (`body_extended`, `body_single_page`, or whatever the website invents) never leaves the repository. It becomes an allowlist, not a blocklist.

### 5.4 Homepage

The homepage becomes a composition.

The Hero is a standalone module. It reads identity data, the `home/subtitle` and `cv/summary` fragments (when a `cv` page exists), contact info, and the `hero-portraits` set if available. Optional `identity.first_name` and `identity.last_name` supply the hero name and the top-bar wordmark ([features/hero-name.md](features/hero-name.md)). Decorative art is a slot (`pandorga.home.hero_art: page/hero-pandorga.html`) that the website fills.

Bands are rendered one per page for any page with an active `home` attribute. They appear in registry order, each rendered by the `home-band.html` of its specific template.

Groups are formed by pages sharing the same `home.group` attribute. They share a panel band, like the current "Sources, Network & Bibliography" band. The band text for the group comes from `headers.yml` using the group key.

Background alternation (`home-band--contrast`) and accents (`page-accent--*`) derive from the registry `accent` attribute and the list position, rather than manually written classes.

### 5.5 Studio

The composed schema is built by the `pandorga studio-schema` command. It generates `studio/schema.yml` from the `studio.yml` of each used template, instantiated with the registry collections and taxonomy, plus an optional website `studio.overrides.yml`. This happens during the build process. The `test-studio-content-files` gate will compare the generated output with the expected output. `pandorga install-functions` applies the same taxonomy step to the installed `studio/schema.yml`, so editing `pandorga.taxonomies` changes the Studio tag options without a gem release (`PLT-AC-43`).

The Function operates without an embedded owner. `GITHUB_REPO` becomes mandatory without a default. CORS is read from `STUDIO_ALLOWED_ORIGINS` with exact equality instead of the current `origin.includes("pages.dev")` which accepts any Pages project.

Correct and Refine behaviors are updated. The guidelines package becomes a configurable URL (`STUDIO_GUIDELINES_URL`). Without it, Refine is disabled while Correct continues to function as outlined in `studio-proof.md`.

Android support ships in v1.2 as `studio-mobile/`. The `applicationId`, URL,
app name, and EAS project id come from env / EAS variables
(`STUDIO_WEB_APP_URL`, `STUDIO_ANDROID_PACKAGE` / `ANDROID_PACKAGE`,
`STUDIO_APP_NAME`, `EAS_PROJECT_ID`). See [studio-android.md](studio-android.md).

### 5.6 Website extension points

The website does not edit platform layouts. It uses the mechanisms listed below.

| Extension point | Usage in this website |
|---|---|
| Overriding an include by the same path (native Jekyll theme mechanism) | `page/hero-pandorga.html` |
| `pandorga.home.hero_art` | Kite art in the hero |
| `_data/themes/*.yml` in the website overriding the default theme | Custom palette, if it diverges |
| `_data/translations.yml` in the website overriding the default | Labels in Portuguese |
| `assets/css/site/*.css` (loaded after platform styles) | Local adjustments |
| Local templates in `_templates/<name>/` with the same contract | None today, but the door is open |
| Export hooks (`Pandorga::Export.register_derived`) | Custom band art, if the website wants a different one |
| Custom workflows alongside the reusable ones | Private CV and guidelines pipeline |

## 6. Privacy and polish

### 6.1 Occurrences found in platform code

A search for names, emails, domains, and bucket IDs outside of `content/`, `studies/`, and `docs/editorial/` revealed items that must become configuration before extraction.

| File | Occurrence | Destination |
|---|---|---|
| `_layouts/shell.html` | `Alexandre L. Heinen` in the `<title>` | `identity.name` |
| `_layouts/text.html` | default author in BibTeX | `identity.name` |
| `_includes/content-runtime/50-detail.html` | default author in BibTeX and `siteSuffix` | `ContentRuntimeConfig.defaultAuthor` (already exists) and `identity.name` |
| `_layouts/projects.html` | comment citing `alexandrelheinen/freshy` | Rewrite the comment with a neutral example |
| `functions/api/studio/_lib/github.js` | default `alexandrelheinen/website` | Mandatory `GITHUB_REPO` |
| `functions/api/studio/[[path]].js` | `origin.includes("alexandrelheinen")` | `STUDIO_ALLOWED_ORIGINS` |
| `studio-app/src/main.js` | R2 bucket public URL as default | `content.base_url`, injected in the Studio build |
| `studio-mobile/app.config.ts`, `eas.json`, `resolve-web-app-url.cjs`, tests | `dev.alexandrelheinen.studio` and URL | EAS variables. Tests use the `example.com` domain |
| `.dev.vars.example` | real Clerk issuer and real repo | Placeholders |
| `_config.yml` | R2 bucket ID, author, social, collection defaults with author | Stays in the website. The platform provides an example `_config.yml` |
| `scripts/lib/content_license.rb` | default license holder | `content_license.rights_holder` without a default |
| `scripts/pdf/md-to-pdf.mjs` | default author and domain (lines 454, 807, 812, 1359) | `identity` |
| `assets/icons/favicon.svg`, `assets/images/pandorga-*.svg` | custom art | Website. The platform provides neutral art |
| `_redirects` | bucket ID in the `/media/*` rule and real slugs | Rule `/media/*` generated from `content.base_url`. Slugs stay in the website |

### 6.2 Git history

The history of this repository contains editorial content, Studio commit messages with post paths (`studio: update content/collections/posts/…`), the private CV, and old versions of files with personal data. The platform starts with a fresh history. An initial commit will import the already cleaned directory (see phase 3), with a note in the `README` indicating that the project was extracted from a personal website. Preserving history with `git filter-repo` is only worthwhile if the owner insists, and it would require auditing every commit. The plan does not depend on it.

### 6.3 Privacy gates on public CI

The `test-no-personal-data` gate fails the build if it finds any term from a blocklist maintained outside the public repository (a CI secret with name, email, domain, IDs), plus generic patterns (emails that are not `@example.com`, `pub-[0-9a-f]{32}.r2.dev`, `pk_live_`, `sk_`, `github_pat_`).

Gitleaks runs on every push and pull request.

The `test-examples-fictional` gate ensures all example content uses a fictional persona and `example.com` or `example.org` domains.

### 6.4 CV in the public repository

The `cv` template is public. It displays a list of jobs, products, skills, languages, education, and contacts, all generated from data. The example uses an invented persona. The files `cv-print.html`, the `cv-print-*` includes, `_private/`, `_config_private.yml`, `scripts/cv/`, and the `generate-private-cv.yml` workflow remain outside the platform. The platform does not offer a private build. It only documents that the export respects the field list of the contract, which leaves the website free to keep any private fields it wants in its own repository.

### 6.5 Documentation

Documentation is written in English in the public repository.

```text
README.md                 # what it is, screenshot, quickstart in 5 commands
docs/
├── getting-started.md    # from zero to local site with the minimal example
├── configuration.md      # complete reference for `pandorga:` (generated from registry schema)
├── pages-and-templates.md
├── templates/<name>.md   # one per template: contract, fields, screenshots, home band
├── content-model.md      # collections, keys, Git chronology, license
├── includes.md           # figure, xcite, plotly, etc. (currently docs/content/elements.md)
├── studio.md             # Clerk, PAT, allowlist, composed schema
├── deploy/cloudflare.md  # Pages + R2 + watch paths
├── deploy/static.md      # `static` backend, without R2
├── theming.md            # tokens, themes, DESIGN.md
├── extending.md          # extension points, local templates
├── architecture.md
└── upgrading.md          # release notes
CONTRIBUTING.md, CHANGELOG.md, SECURITY.md, CODE_OF_CONDUCT.md, LICENSE
```

The file `configuration.md` is generated from the registry schema. A gate checks that it is updated, ensuring the reference does not diverge from the code.

### 6.6 Examples

| Example | Content | Backend |
|---|---|---|
| `examples/minimal` | One `articles` page, two articles, no Studio | `static` |
| `examples/full` | The seven templates, fictional persona, configurable Studio | `static` by default, `r2` documented |

The `static` backend (JSON generated in `_site/_content_json/` and served from the same origin) already exists in embryonic form in `content_local_serve.rb`. Making it a first-class backend is what allows an example to run with `bundle exec pandorga serve` and be published as a demo on any static host. The platform CI builds both examples and runs the gates against them. The `examples/full` directory is published as a demonstration site on every release.

## 7. Remaining content in the website repository

```text
website/
├── _config.yml              # identity, content, studio, pages (the registry)
├── Gemfile                  # gem "pandorga", tag: …
├── content/                 # unchanged
├── studies/                 # unchanged
├── _includes/page/hero-pandorga.html
├── _data/themes/, translations.yml   # only if they diverge from default
├── assets/icons/, assets/images/, favicon.ico
├── assets/css/site/         # local adjustments, if any
├── pages/license/
├── _redirects               # only legacy slugs and content-key block
├── cv-private/              # cv-print.html, cv-print-* includes, _private/, _config_private.yml, scripts/cv/
├── studio.overrides.yml     # optional
├── docs/                    # editorial, taxonomy, ops with real IDs, specs for this site
├── scripts/test/            # content and private CV gates (§8)
└── .github/workflows/       # call reusable workflows + private CV + guidelines
```

The files `AGENTS.md`, `README.md`, and `CONTRIBUTING.md` of the website shrink to cover only website concerns, pointing to the platform documentation for everything else.

## 8. Gates

The 35 gates in `scripts/test/` are divided into two groups.

Platform gates run against template fixtures and examples. They include `absent-field-absent-element`, `cdn-pins`, `content-detail-urls`, `content-keys`, `content-license`, `content-render-parity`, `content-validators`, `css-structure`, `detail-render-parity`, `dev-reexport`, `export-content-json-incremental`, `exported-fields-reach-the-view`, `form-control-theming`, `git-chronology`, `hero-portraits`, `home-band-art`, `language-export`, `ledger-blocks`, `listing-filter-contract`, `math-row-breaks`, `public-cv-export`, `r2-config-consistency`, `r2-json-sync`, `runtime-js-syntax`, `slim-writing-index`, `studio-*`, `text-excerpt`, `unwrap-media-src`, `withdrawn-content-export`, `writing-index-export-slugs`, `writing-slug-limits`, `xcite-chronology`, and `cloudflare-watch-paths-doc`. New platform gates will cover the page registry, navigation, homepage, routes generation, composed Studio schema, privacy, fictional examples, and updated configuration documentation.

Website gates run against real content using the gem validators. They include `content-validators` and `bibliography-usage` on `content/`, `franco-brazilian-marriage`, `favicon`, `r2-content-origin`, `guidelines-export`, `guidelines-pipeline-paths`, and `visual-inspection-pages`. A new gate will verify that the private CV does not leak into the public export.

The `validate.sh` script continues to exist in both repositories, each running its respective gates.

## 9. Phases

Each phase ends with `mise exec -- ./scripts/validate.sh` turning green and the website in production showing no visible changes, except where noted. Phases 1 to 3 happen inside this repository, because the real content and the gates that prove nothing broke are located here. Only phase 4 creates the public repository.

### Phase 0. Spikes and decisions

- `PLT-0.1` Check if Cloudflare Pages installs a gem from a Git source during build.
- `PLT-0.2` Check if Functions can be loaded from the gem (Option A from §5.1) or implement fallback B.
- `PLT-0.3` Verify the single gem working as theme, plugin, and CLI in Jekyll 4.3.
- `PLT-0.4` Verify name availability on GitHub, RubyGems, and npm.
- `PLT-0.5` Address owner decisions from §13.

Output requirements are short notes in this file documenting the result of each spike.

### Phase 1. Desensitize in place

Apply everything from §6.1 while remaining in this repository. Identity is read from configuration, CORS uses an explicit list, `GITHUB_REPO` loses its default value, Android tests use `example.com`, and tag vocabulary moves to `_config.yml`. Introduce `test-no-personal-data` restricted to the paths that will become the platform.

The risk is low because it only changes where the data lives. Output requirements state that the gate passes on platform paths.

### Phase 2. Page registry in place

This is the most invasive phase. It introduces `pandorga.pages` and the generator. It removes `pages/*/index.html` (except `license`), `_data/nav.yml`, and the fixed homepage bands. The exporter, adapter, timeline, and Studio schema update to read the registry. Inline layout code migrates to template modules registered in the runtime.

Parity proof requires side-by-side comparisons of `visual-inspection` captures for all pages before and after the change. The exported JSON must be identical byte-for-byte (`diff -r` of `_content_json/` before and after). The generated `_redirects` file must be equivalent to the current one. Suggested sub-PRs in order are registry and validation, generated pages and navigation, generated routes, exporter, homepage, Studio, and modularized templates one by one.

### Phase 3. Internal boundary

Move everything that is platform code to `vendor/pandorga/` as a local gem loaded via `path:` in the `Gemfile`, mimicking the final structure of the gem. The repository root is left only with website content (§7). The privacy gate expands to cover the entire `vendor/pandorga/` directory. Platform gates switch to running against fixtures rather than `content/`.

Output requirements state that `vendor/pandorga/` must build on its own. This is verified by copying the directory to an empty checkout and running the examples.

### Phase 4. Extraction and polish

Create the public repository with a fresh history starting from `vendor/pandorga/`. Write the documentation outlined in §6.5, the examples in §6.6, `CHANGELOG`, `SECURITY.md`, CI configuration (gates, gitleaks, privacy, example builds, Studio build), reusable workflows, and the `v1.0.0` release. Publish the demo site.

Output requirements state that a person without access to the `website` repository can follow `getting-started.md` and successfully run the minimal example locally.

### Phase 5. The cut in the website repository

Replace the `path:` directive with `github:, tag: v1.0.0`. Remove the `vendor/pandorga/` directory. Website workflows update to call the reusable workflows. Adjust the build command in Cloudflare Pages if Option A from §5.1 is successful. Update `AGENTS.md`, `README.md`, and `CONTRIBUTING.md`. Dependabot begins monitoring the gem.

Output requirements state that production is served by the pinned version, and all current public URLs respond identically (`PLT-AC-9`).

### Phase 6. After the cut

- **Done in 1.1:** `pandorga new` from `examples/minimal`; listing runtimes read collection/path from the registry (dual instances).
- **Ready in 1.1:** publish to RubyGems (`gem build pandorga.gemspec && gem push`).
- **Done in 1.2:** generic Android Studio shell (`studio-mobile/`) with example.com defaults and EAS/env identity; docs in [studio-android.md](studio-android.md). APK attach-to-release workflows stay consumer-owned.
- **Still open:** keep registry and template APIs stable across minors.

## 10. Versioning and cross-repository flow

- Semantic Versioning is used. Changing a template contract, the registry schema, or the exported JSON format constitutes a major change (or a minor change with a deprecation warning while in the `0.x` series).
- The JSON format in R2 gains a `schema_version` attribute in `manifest.json`. The runtime refuses unknown versions with a clear message instead of rendering incorrectly.
- Fixes originating from an issue in this website follow a strict flow. A pull request is made in the platform with a test against a fixture, followed by a release, and then an update pull request in the website. The installed gem must never be edited directly.
- Studio commits continue to merge directly into the `main` branch of the `website` repository. The platform does not receive automatic commits.

## 11. Risks

| Risk | Mitigation |
|---|---|
| Functions cannot be loaded from the gem | Fallback B from §5.1 with a version gate |
| Visual parity breaks in phase 2 | Before and after captures per page. Small sub-PRs. Identical JSON acts as objective proof |
| Published content depends on include names | Includes stay in the root of `_includes/` within the gem, keeping identical names |
| R2 serves old JSON to a new shell (or vice versa) during the cut | `schema_version` in the manifest. Publish content before the shell |
| Personal data leaks during extraction | Fresh history. Privacy gate with an external blocklist. Gitleaks. Manual review of the first commit |
| Monolithic runtime becomes hard to extend | Template registration in the runtime. The core remains unified, only templates are modules |
| Two maintenance sources delay fixes | Use `bundle config local.pandorga` to work on both simultaneously |
| Cloudflare watch paths change meaning | Review `docs/deploy/cloudflare.md`. Gem updates change `Gemfile.lock`, which must trigger a build |

## 12. Acceptance criteria

Criteria are written in EARS format. Every criterion is referenced by at least one gate.

- `PLT-AC-1` When the `pandorga` CI runs, the system must fail if any file contains the name, email, domain, bucket ID, Clerk ID, or repository of the owner (verified by `test-no-personal-data` and gitleaks).
- `PLT-AC-2` The `pandorga` history must not contain any commits from this repository.
- `PLT-AC-3` When a page is added to the registry without any other edits, the system must include it in the navigation, homepage, detail routes, export pipeline, and Studio schema. When it is removed, the system must exclude it from all these places.
- `PLT-AC-4` The system must offer the templates `cv`, `articles`, `blog`, `media`, `network`, `bibliography`, and `portfolio`, each with a `README`, fixtures, and a screenshot. When the registry instantiates the same template twice with different collections, the system must generate two independent pages.
- `PLT-AC-5` When the registry has a duplicate key, unknown template, non-existent collection, or conflicting route, the build must fail with a message indicating the entry and the problem.
- `PLT-AC-6` When someone without a Cloudflare account follows `getting-started.md`, `examples/minimal` and `examples/full` must run locally with the `static` backend.
- `PLT-AC-7` When a `cv` template collection contains fields outside the contract list, the export must not publish them.
- `PLT-AC-8` After the cut, the `website` repository must not contain layouts, runtime files, plugins, exporters, or Studio source code. All of these must come from the gem version pinned in `Gemfile.lock`.
- `PLT-AC-9` After the cut, every current public URL of the `website` (pages, details, legacy redirects, `/studio/`, `/media/*`) must respond with the same status and identical content as before.
- `PLT-AC-10` When the private CV workflow runs in the `website` repository, it must generate PDFs exactly as it does today. None of its files must exist in `pandorga`.
- `PLT-AC-11` When the registry schema changes without `docs/configuration.md` being regenerated, the `pandorga` CI must fail.
- `PLT-AC-12` When the runtime receives a `manifest.json` with an unknown `schema_version`, it must display an explicit error instead of attempting to render.
- `PLT-AC-13` When the home hero renders the subtitle, its font size must be `--type-body`, the size of the summary under the name (`test-hero-name`).
- `PLT-AC-14` When `pandorga.identity.first_name` or `last_name` is set, the hero must use that string whole and the top bar must show the first name. When a key is omitted, that part must keep the 1.4.9 split of `identity.name`. `identity.name` stays required (`test-hero-name`).
- `PLT-AC-15` Below 768px the hero name must be 3pt larger than the 1.4.9 size at that width, and a wrap must break only between the given name and the family name (`test-hero-name`).
- `PLT-AC-16` The home hero subtitle must be fetched before the stylesheets, painted without a "Loading..." swap, and given a one-line reserved box. The summary must not keep an empty min-height: a guessed box shifts the call to action when the paragraph arrives. Article and CV listings must reserve row space until their cards replace it (`test-hydrate-reserve`).
- `PLT-AC-17` `.writing-revised` must use the solid on-surface variant ink. A transparent mix of that ink fails 4.5:1 on the light paper (`test-hydrate-reserve`).
- `PLT-AC-18` A selectable home project inventory row must be a `button`, not an `article` with `role=button` (`test-hydrate-reserve`).
- `PLT-AC-19` The shell must not load the Tailwind Play CDN. Utilities come from `assets/css/tailwind.css`. A page loads `chrome.css`, `footer.css`, and the ledger sheet for its layout, not every ledger sheet (`test-css-delivery`).
- `PLT-AC-20` A hero portrait entry may set `srcset` and `sizes`. An entry with only `src` must keep that shape (`test-discovery`).
- `PLT-AC-21` The build must write `sitemap.xml` and `robots.txt` with a `Sitemap:` line, and the shell must emit JSON-LD for the site and the person named by `identity.name` (`test-discovery`, `test-examples-build`).
- `PLT-AC-22` The articles featured slot may reserve height only until the listing decides. On a page after the first, or when no specimen is drawn, that slot must collapse (`test-hydrate-reserve`).
- `PLT-AC-23` When `content/pages/cv/summary.md` is present, the home hero must include that summary as HTML (`data-content-static`) and must not replace it from script. The summary text uses `--color-legend`, the ink of the other description texts. When the file is absent, the quiet fragment remains. The body face keeps `font-display: swap` and a serif fallback. The loader include follows the preload script and the local sheets: that script is parser-blocking, so a sheet above it holds first paint on the font host. The text face is requested after the first paint and before the load event. A blocking sheet holds first paint on the font host, and the load event holds the hero summary until images finish. The Lighthouse example is `examples/full`, whose home includes that summary as static HTML, because that paragraph is the largest paint on a real site. The markdown library loads with `defer` (`test-hero-summary`, `test-examples-build`, `test-lighthouse-policy`, `test-css-structure`).
- `PLT-AC-24` Lighthouse mobile thresholds apply to releases. A stable release must score 90 or above. A score from 75 to 89 is acceptable only to ship a bug fix, because a slower release is better than a broken one. Immediately after that release, an urgent performance campaign must bring the score back to 90 or above. Below 75 is never acceptable for a release. A pull request or a merge may score lower when that is unavoidable to keep the work modular. CI warns on pull requests and on merges to main. The release build checks out the tag and publishes at 90 or above. A bug-fix release whose notes include `LIGHTHOUSE_BUGFIX=1` may publish from 75 to 89, and that release still fails below 75. The example server compresses text and answers concurrently, as the public site does (`scripts/lighthouse-home.sh`, `scripts/lighthouse_server.py`, `.github/workflows/validate.yml`, `.github/workflows/publish-gem.yml`, `test-lighthouse-policy`).
- `PLT-AC-25` The Material Symbols request names the icons it needs (`icon_names`). It must not download the full variable face. The shell links that subset from the head. The icon box is 1em so the fallback word does not widen the control (`test-lighthouse-policy`).
- `PLT-AC-26` The content runtime stays after the page so it does not block first paint. Page scripts that fill listings start when that runtime is assigned (`pandorga:runtime`). A script that runs earlier waits for the event. CI loads the built example home and fails when the projects band has no project link or the articles band has no card, on a phone viewport and on a desktop viewport. An empty home is not a passing score. When Chrome's DevTools port does not open on the first launch, the probe starts Chrome once more with a fresh profile and port before it fails; the list checks are the same on either launch (`scripts/lighthouse-home.sh`, `scripts/check_home_lists.mjs`, `test-home-lists`).
- `PLT-AC-27` Below 1024px the Rascunhos licence is a colophon under the entries. The blog layout loads `rascunhos.css` and then `writing.css`. The order rule lives in `rascunhos.css` at a higher specificity than `.rascunhos-body { display: block }`, so dropping or reordering the writing sheet cannot put the licence back above the texts (`test-rascunhos-licence`). On the home Articles band, article titles are 2pt larger than the size they already use, and below 768px the featured card has more top padding than the listed cards (`test-home-articles`).
- `PLT-AC-28` The site and Studio launchers use the site stamp (the polygons in `site-logo.html`) on the plate `#5e5d59` with the pastel triad. Studio adds one badge inside that stamp and no other difference. At 512, 192, 180, and 32 the two icons share a canvas size, and the stamp's pixel bounds (art size and padding) are the same. Maskable art stays inside the center 80% circle. The build writes `/site.webmanifest` and `/studio.webmanifest`, each with 192 and 512 icons of purpose `any` and purpose `maskable`. The shell links `/site.webmanifest`. Studio links `/studio.webmanifest`. The two apps have distinct `id` and `scope` values (`test-pwa-icons`).
- `PLT-AC-29` Home list hydration yields between bands. Band introductions yield between sections. A date formatter is reused instead of built once per card. The writing index must not fill every home band in one turn. Project, article, and post items still render after load (`test-home-lists`).
- `PLT-AC-30` A site may set `pandorga.fonts.title`, `body`, and `mono` (and optionally `label` and `subtitle`) to a Google Fonts family name, or to a map with `family` and optional `weights` and `italic`. Omitted roles keep Cinzel Decorative, Newsreader, Courier Prime, and Marcellus SC. The text faces still load after the first paint, and the font hosts stay preconnected before the preload script (`test-fonts`, `test-hero-summary`).
- `PLT-AC-31` A listing page's static `<h1>` is the title from `content/pages/headers.yml`, or the page title when that file has none. It is not the word Loading. The runtime leaves a `data-content-static` title in place (`test-lighthouse-policy`, `test-examples-build`).
- `PLT-AC-32` The top bar is a `<header>`. The section links are one `<nav aria-label="Sections">` inside it, not a nav nested in a nav. The skip link still targets `#page-content` (`test-shell-a11y`).
- `PLT-AC-33` In the dark theme, `on_tertiary_container` on `tertiary_container` is at least 4.5:1. The container colour stays `#6a684f`. The footer imprint separator uses `outline` on `panel_contrast`, at least 4.5:1 in both themes (`test-theme-contrast`).
- `PLT-AC-34` The hero portrait gate executes `pickHeroPortrait` from the runtime source. The crop ends at `showHeroPortrait`, after `pickHeroPortrait`, so it cannot stop on `applyHeroPortraitSources` (`test-hero-portraits.mjs`).
- `PLT-AC-35` One listing shell serves every detail URL. The build writes no HTML page for an article, post, project, or product. The published `_redirects` contains splat 200 rewrites (`/articles/:slug`, `/posts/:slug`, `/blog/:slug`, `/projects/:slug`, `/products/:slug`) onto the listing shells. The source `_redirects` is unchanged. When the client renders a detail it sets the canonical link and `og:url` from the address. Detail JSON-LD is not written into the shell file. Local serve rewrites every detail URL onto the shell. The served head, status, sitemap, and feed for those URLs are `PLT-AC-122` (`test-discovery`, `test-examples-build`, `test-detail-meta`).
- `PLT-AC-122` A detail URL serves that entry's metadata, an unknown slug is 404, and the sitemap and Atom feed list the content index. The Pages Function reads `data/writing_index.json` from the content origin (or from the site itself when the backend is static). A canonical slug is the listing shell with the entry title, lead, canonical URL, Open Graph tags, Twitter tags, and a noscript summary, status 200. An alias, a non-canonical prefix, or an explicit 3xx detail rule is 301. A slug missing from a loaded index is 404 with `noindex`. A failed index fetch is the shell with status 200. `/sitemap.xml` merges the built sitemap with every detail URL. `/feed.xml` is an Atom feed of articles, posts, and projects, and the shell links it. The build writes the same sitemap URLs and `feed.xml` when the writing index is available, and it still writes no detail HTML page. Full text in [features/detail-metadata.md](features/detail-metadata.md) (`test-detail-meta`, `test-examples-build`).
- `PLT-AC-36` Display math scrolls inside the article column. `mjx-container[display="true"]` and `mjx-container[jax][display="true"]` set `max-width: 100%`, `overflow-x: auto`, and `overflow-y: hidden`. Tables, figures, and article SVG are bounded to the column. Mermaid keeps `max-width: none` on its SVG and scrolls inside `.mermaid`. `html` and `body` do not set overflow, except the figure lightbox while it is open (`test-css-structure`).
- `PLT-AC-37` A detail URL served by a listing shell has one `h1`, the entry title. While that entry is showing, the listing heading is not an `h1`. The document title is the entry title, and `html` `lang` follows the entry language (`en`, `pt-BR`, `fr`, `es`). Returning to the listing restores the listing heading, title, and lang. Articles, posts, projects, and products all do this (`test-shell-a11y`).
- `PLT-AC-38` An inline formula stays in the line at every width. `.article-content mjx-container:not([display="true"])` is `display: inline`. The phone query does not set `inline-block`, `max-width`, `min-width`, or `overflow` on it. `contain: inline-size` applies only to `mjx-container[display="true"]` and `.math-display`. `html` and `body` do not set overflow (`test-css-structure`).
- `PLT-AC-39` Superseded by `PLT-AC-51`. `pandorga.home.hero_landscape` and home front matter `hero_landscape` are gone; the plate is 16:9 at every width.
- `PLT-AC-40` Superseded by `PLT-AC-51`. A hero portrait entry has no `landscape` field; every width draws from the same 16:9 entries.
- `PLT-AC-41` On the home, each project is one link whose visible text is the project name. The home list does not render an icon mark, a specimen plate, a tagline, tags, or outbound resource icons. A missing name renders no link. From 1024px that list matches `PLT-AC-88`. `home.limit_mobile` and `home.limit_desktop` cap the count. The projects index page is unchanged (`test-css-structure`, `test-home-hero-c4`).
- `PLT-AC-42` Every home listing band renders its kicker, title, and note slots (`data-content-section-kicker`, `data-content-section-title`, `data-content-section-note`). When `content/pages/headers.yml` was read at build time, the slots carry that text. When it was not, as on a `shell_content_agnostic` build, the kicker and note slots are empty and the runtime fills them from `pages/headers.json`, or removes a slot whose field is empty (`test-home-band-intro`).
- `PLT-AC-43` `pandorga install-functions` fills every Studio collection's `tags` picker (a `tags` field of type `select`) from the site's `_config.yml`. For each collection in the installed `studio/schema.yml` (the `content` groups, and the `collections` index when the schema has one), the picker's `options.values` equal `pandorga.taxonomies.<collection>.tags`, and `options.max` / `options.min` equal that entry's `max` / `min` when set. A collection without a top-level entry falls back to the `taxonomy` of the `pandorga.pages[]` entry whose `collection` names it, the same order the tag validator uses. A collection with no vocabulary at all keeps its picker with `values: []`, and the command prints a warning naming it. Free-text `tags` fields (type `string`) are left as they are. A site `studio.overrides.yml` is applied afterwards, as `pandorga studio-schema` does. The gem's `studio/schema.yml` ships no site vocabulary: its `tags` pickers carry `values: []` (`test-studio-taxonomy`).
- `PLT-AC-44` Project thumbnails get width variants. For every project whose `thumbnail` is a local `/media/...` image (jpg, jpeg, png, webp), the content export writes `variants/<stem>-480.jpg`, `-960.jpg` and `-1440.jpg` in the folder beside the image: a 16:9 center crop of the original, resized to that width, stripped of metadata, progressive JPEG at quality 82. A width larger than the original is skipped (no upscaling). A variant newer than its original is kept, so a rerun writes nothing. External URLs, videos and missing files are skipped. Without ImageMagick the export prints one warning and continues; an image ImageMagick cannot read prints a warning, keeps only its original, and does not stop the export. The exported project front matter carries `thumbnail_srcset` listing only the variants that exist, in ascending width; `thumbnail` stays the original. The project card and the home specimen render `srcset` and `sizes` when `thumbnail_srcset` is set, and only `src` otherwise (`test-thumbnail-variants`, `test-poster-srcset`).
- `PLT-AC-46` Chips, tags, facets, filters, and action/emphasis buttons use the top-rail felt-pen highlighter wash instead of hairline borders and inset rings, with `box-decoration-break: clone` and transparent or zero borders. Strengths use shared CSS tokens: menu-strength (18/14/5% light, 14/10/4% dark) for tags, badges, facets, selected filters, and active rail links; strong mark (28/22/8% light, 22/17/6% dark) for emphasis buttons; facet mark (14/11/4%); hover mark (30/24/9% light, 24/18/7% dark); and quiet mark (12/9/3% light, 10/7/3% dark) for neutral action controls and unselected filter hover. Formerly solid CTA buttons use a solid mark that stays opaque under the label and fades only in the trailing padding with unchanged on-primary text, solidifying on hover. Marks on chips, rail links, and filter chips vary deterministically across three `:nth-child` geometry variants without script. Unselected filters show no mark at rest and a quiet mark on hover; selected filters use the menu mark with on-surface text, and the rail filter left rule is removed while CV timeline lane options and zoom controls remain unchanged. Interactive pills keep a visible 2 px outline on `:focus-visible`. Active desktop rail links apply `page-accent--<accent>` for non-blue sections, while the mobile menu remains unchanged. Text in both themes achieves at least 4.5:1 contrast against composited mark heads and page backgrounds (`test-highlighter-pills`, `test-theme-contrast`, `test-shell-a11y`).
- `PLT-AC-47` The CV timeline supports temporal pan. When the reader drags the chart with the primary mouse or pen button without Shift, the chart pans horizontally by the pointer delta, while moves under 4 px count as clicks. Shift+drag selects a date range exactly as the plain drag did before, and the timeline controls show the hint "Shift+drag to select a period". The wrapper is keyboard-focusable (`tabindex="0"`, `role="region"`, `aria-label`) with a visible focus outline. While it has focus, arrow keys pan 10% of visible width, Shift+arrows and PageUp/PageDown pan 90%, Home moves to the range start, End moves to today, and `+`/`−` zoom; other keys, including Tab, are not intercepted. The controls include `‹`, `›`, and `Today` buttons with accessible names; `‹` and `›` are disabled and aria-disabled at bounds. Zoom, window resize, and lane toggles preserve the centered date (±1 day or clamped at a bound), and `scrollToToday()` runs only on initial load, End, or Today button activation. Vertical wheel scrolls the page normally, touch panning remains native, and smooth scrolling is disabled under `prefers-reduced-motion: reduce` (`test-timeline-pan`, `test-timeline-pan.mjs`).
- `PLT-AC-49` The theme draws one canvas (`--color-canvas`, from `neutrals.canvas`, else `panel_contrast`) under every page, with square hairline cards on the card surface and a 2px accent rule on featured cards. Home bands set the title and "View all" on one row with the note below; band titles, card titles, excerpts and metadata step down below 768px, metadata uses the mono face, and excerpts clamp to 3 lines below 768px and 4 from there. The featured article image comes first on phones, Rascunhos keep their tilt from 768px and show three untilted cards on phones (two side by side, the third a landscape card across both columns), the Sources / Network / Bibliography panels open with the title and Open link above the illustration, project posters run edge to edge, the top bar sits on the translucent canvas with bordered square theme and menu buttons and shows the section rail only from 1280px, where its labels fit, and the reading column has no box on phones. Text calls to action carry the strong highlighter mark instead of an underline, at 4.5:1 on every step a card or the canvas shows. The radial blur pools, the decorative shards outside the footer and the frame corners inside cards are removed. Palette, accents, fonts, mark hierarchy, icons, illustrations and footer are unchanged. Details in [features/v3-layout.md](features/v3-layout.md) (`test-v3-layout`, `test-shell-a11y`, `test-theme-contrast`).
- `PLT-AC-50` Section texts on the home page, the projects page and the CV page come from `content/pages/headers.yml` and are editable in Studio. Studio gains a projects page form (title, kicker, note, the home call to action and the two projects page banners), a `cta` field on every page shown on the home, a `note` on Sources and Network, and the CV section titles. The home references panels show each page's `headers.yml` title and, under it, its `note`. A field left out of `headers.yml` keeps the theme default; a field saved as an empty string renders nothing, with no empty wrapper, and a hidden heading leaves its default as the region's accessible name. Studio saves an emptied field as `""` (`keep_empty`) instead of deleting the key. The runtime fills field-backed labels from `pages/headers.json` so content-agnostic shells get the edited text. Details in [features/studio-section-texts.md](features/studio-section-texts.md) (`test-studio-section-texts`, `test-studio-schema-composition`).
- `PLT-AC-51` The home hero plate keeps a 16:9 base rule and 16:9 export variants ([features/hero-16x9.md](features/hero-16x9.md)). From 1024px the visible layout is superseded by CR-22 / PLT-AC-81…82 (photo as panel background, 50/50 masthead); the plate element still covers the hero panel with `object-fit: cover` and centered `object-position`. The layout renders one 1600×900 image with no picture source, the runtime draws from `pages/home/portraits.json` with no width switch, `hero_landscape` and the `landscape` entry field are removed, and the export writes 16:9 `variants/<stem>-{480,960,1440}.jpg` for each hero photograph with the project thumbnail generator (`test-hero-16x9`, `test-hero-portraits`).
- `PLT-AC-52` On the home, listed article cards set their tags and "Read" on one row, as the featured card does, and every card's top rule is the band accent (`--color-primary`) rather than a colour per position. A home band header whose kicker, title and note are all blank drops the text banner at build time when `headers.yml` was read and by the runtime otherwise; the index references band keeps a neutral `.ledger-section-banner--rule-only` plate edge, and the band keeps an `aria-label` from its panels' titles. Details in [features/home-article-cards.md](features/home-article-cards.md) (`test-home-article-cards`).
- `PLT-AC-53` The object-store publish syncs `collections/`, `data/`, `pages/` and `media/` as parallel jobs with unchanged upload, delete and verification semantics, prints each job's log in a fixed order, and uploads `manifest.json` only after every job succeeded. Details in [features/parallel-content-publish.md](features/parallel-content-publish.md) (`test-parallel-content-publish`).
- `PLT-AC-54` The home hero summary reads `content/pages/home/summary.md`, separate from the CV summary. An absent file falls back to `content/pages/cv/summary.md`; a blank one renders no hero summary. On a `shell_content_agnostic` build the hero is a quiet `home/summary` (or `cv/summary`) fragment hydrated from R2, so Studio edits do not need a shell redeploy. Content-coupled builds still bake static HTML for LCP (PLT-AC-23). The CV page keeps `cv/summary`, and Studio edits the hero text as "Hero summary" under Presentation. Details in [features/hero-summary-field.md](features/hero-summary-field.md) (`test-hero-summary`).
- `PLT-AC-55` Listing entry titles on the Articles, Rascunhos, Sources and Bibliography pages share one rule in `base.css` at `--type-card-lg` / 1.25 at every width, with no per-page or small-screen override ([features/listing-entry-titles.md](features/listing-entry-titles.md)).
- `PLT-AC-56` The default resolved typography stack uses exactly four families: Ancizar Serif for titles and wordmark (`--font-title`), Ancizar Sans for body and taglines (`--font-body`), Marcellus SC for labels (`--font-label`), and Courier Prime for code (`--font-mono`). Content titles use `--font-title` via `--font-content-title`, and default Google Fonts URLs contain no Cinzel face (`test-fonts`, `test-examples-build`).
- `PLT-AC-57` Body weights are site-configurable under `pandorga.fonts.body_weight` (desktop default 300) and `pandorga.fonts.body_weight_mobile` (mobile default 350). CSS variables `--weight-body` and `--weight-body-mobile` pass these values, and `@media (max-width: 767px)` rebinds `--weight-body` to the mobile weight (`test-fonts`).
- `PLT-AC-58` On the home hero, `.home-hero-family` renders in italic, primary color, with a highlighter mark wash scaled to ~40% intensity of detail action buttons, while `.home-hero-given` stays upright in default ink (`test-fonts`, `test-css-structure`).
- `PLT-AC-59` Italic titles are restricted to `.home-hero-family` and `.section-title em` / `.page-header-title em`; all other headings and card titles remain upright (`test-css-structure`).
- `PLT-AC-60` Heading and title selectors in ledger CSS do not apply `text-transform: uppercase` (`test-css-structure`).
- `PLT-AC-61` Superseded on the home by `PLT-AC-88`. The home projects column is a named link list at every width, not a logo-only button column beside a specimen.
- `PLT-AC-62` Superseded by `PLT-AC-68`. The home hero title container query clamps use Ancizar Serif factors (~6.9 for stacked family name line, ~10.81 for full name cap). Comments referencing Cinzel or italic 5.55 are removed (`test-hero-name`, `test-css-structure`).
- `PLT-AC-63` Fixed/list page titles (`.page-header-title`) are upright by default, removing `class="italic"` on `[data-content-header-title]`. Emphasis and marker wash are applied only via `<em>` elements. When `headers.yml` has no title for a key, `data-content-static` is omitted on fallback so runtime hydration fills inline emphasis (`test-css-structure`).
- `PLT-AC-64` On `.home-hero-family`, `font-style: italic` is removed, retaining primary color and raising marker strength to ~0.85–0.9× section alpha levels. Hero family is no longer treated as an italic exception (`test-fonts`, `test-css-structure`).
- `PLT-AC-65` Homepage typography ladder maintains hero > page list H1 > home section titles > specimen/featured project name > card titles. Section titles outrank specimen names at 390px and 1440px, using `--type-section` below 768 and `--type-section-lg` from 768 (`test-v3-layout`, `test-css-structure`).
- `PLT-AC-66` Every `em` inside title role elements (`.section-title`, `.page-header-title`, `.home-index-title`, `.card-title`, `.ledger-card-title`) receives the primary-color felt-marker wash grouped selector in both light and dark themes (`test-css-structure`).
- `PLT-AC-67` Superseded by `PLT-AC-71`. Mobile article/post detail meta + actions redesign (`test-mobile-density-home-measure`).
- `PLT-AC-68` Home hero phone/base clamps use upright Ancizar longer-part width (~6.9em). From 1024px CR-22.1 uses the approved B3 name clamp `calc(clamp(1.85rem, 2.6vw, 2.55rem) + 2pt)` instead of `--hero-name-fit` (`test-hero-name`, `test-css-structure`).
- `PLT-AC-69` Superseded on the home list by `PLT-AC-88`. Home project rows no longer render inventory glyphs (`test-css-structure`).
- `PLT-AC-70` Home band `.section-title` uses `--type-section` below 768 and `--type-section-lg` from 768, remaining above featured/specimen and card title roles. The exact token-only size is superseded by `PLT-AC-136` (`test-v3-layout`, `test-css-structure`).
- `PLT-AC-71` Under `@media (max-width: 767px)`, article/post `.text-detail-sidebar .article-meta` stacks published/updated dates with vertical spacing; thin dividers separate the block from header and body; `.detail-actions` is a nowrap equal-size icon-only row (Back, Share, Cite, reading size) with visually hidden labels and aria-labels; actions fit at 320px; clear gap before first prose / drop cap. Desktop rules unchanged (`test-mobile-density-home-measure`, `test-css-structure`).
- `PLT-AC-72` Detail reading-progress bar uses `position: fixed; top: 0` (not 4.25rem), remaining visible while the top bar hides on scroll, starting at scaleX(0) at scroll origin (`test-css-structure`, `test-regression-gate`).
- `PLT-AC-73` Additive headless browser regression gate tests home, articles list, EN article detail, and PT post detail at 320, 390, 1440 viewports in light and dark themes for horizontal overflow, element overlaps, hero family bounding, and progress bar alignment (`test-regression-gate`).
- `PLT-AC-80` Superseded on the home by `PLT-AC-88`. The home no longer draws a specimen card or an icon-button column (`test-regression-gate`, `test-css-structure`).

- `PLT-AC-81` When the viewport is at least 1024px wide, the home ledger places the hero band and the portfolio (Projects) band in two columns of exactly 50% of the masthead content width each; the projects band left edge is within 1px of the content midpoint (`test-regression-gate`).
- `PLT-AC-82` From 1024px, the hero portrait fills the hero panel as a covered centered background; name (+2pt vs prior desktop size), summary, and three CTAs paint on the photo with no frosted panel; CTAs share one row; family highlighter stays visible (`test-regression-gate`, `test-css-structure`).
- `PLT-AC-83` Below 1024px the hero photo is full viewport width; height hugs the copy with modest top breathing; Projects stacks below (`test-regression-gate`).
- `PLT-AC-84` A centered spotlight overlay (radial pool at 50% 50% plus vignette) is driven by `pandorga.home.hero_overlay` (`vignette`, `pool`) documented in [features/home-hero-b3.md](features/home-hero-b3.md) (`test-css-structure`).
- `PLT-AC-102` Hero overlay strength/pool independence, caps &lt; 1, charcoal shade ([features/home-hero-scale-overlay.md](features/home-hero-scale-overlay.md); `test-home-hero-overlay-split`).
- `PLT-AC-85` Cropped images on the home use computed `object-position` of `50% 50%`; specimen/featured/card plates stay 16:9 ±3% (hero background panel excepted) (`test-regression-gate`).
- `PLT-AC-86` Hero name matches B3 size clamps and fits inside the panel; summary text on the photo has luminance ≥ 0.45 (`test-regression-gate`).
- `PLT-AC-87` From 1024px the hero panel width is the left masthead column and its height matches the Projects column within 2px. The portrait uses `object-fit: cover` (centered) to fill that box; no fixed aspect ratio drives the panel (`test-regression-gate`).
- `PLT-AC-88` From 1024px the home hero is full width, with the text beside the photograph, and Projects is the next band: four named links in one row. Below 1024px those four links are two columns. No icon strip and no specimen card. Desktop thumbnails inside those links are `PLT-AC-134`. Details in [features/home-hero-c4.md](features/home-hero-c4.md) (`test-home-hero-c4`, `test-home-desk-layout`, `test-css-structure`, `test-regression-gate`).
- `PLT-AC-104` Superseded by PLT-AC-88. Contents-row icon/name centering applied only to the retired desktop list ([features/home-hero-c4.md](features/home-hero-c4.md)).
- `PLT-AC-105` Superseded by PLT-AC-88. The contents-row gray wash applied only to the retired desktop list ([features/home-hero-c4.md](features/home-hero-c4.md)).
- `PLT-AC-106` Superseded by PLT-AC-88. Contents-row padding balance applied only to the retired desktop list ([features/home-hero-c4.md](features/home-hero-c4.md)).
- `PLT-AC-114` Follow-up to the 2.3.38 phone pass (`test-studio-mobile`). The collection search control is one 44px field with a search icon; it does not grow on the column axis. At 960px and below the toolbar spacer does not consume free space, and the short collection crumb is `flex: 1 1 auto` with `min-width: 0`, so a label such as Articles stays whole until it truly overflows. The Visual tab shows only the body; the Fields tab shows only front matter; opening a file starts on Visual. The editor mast has no frame. The phone format bar is one 44px row: the same square icon buttons as the desktop format row, including Correct and Refine. The Preview tab hides the body stack and the character counter. The preview drop cap uses the same truthy `drop_cap` check as the live article. Clerk's Google button and email field draw a 1px rectangle on all four sides, and the Continue button is flat `var(--primary)` with no overlay. The pending line "Signed in as" is Courier Prime, and Sign out includes a logout icon.
- `PLT-AC-113` Restored in 2.3.40 to the 2.3.37 article page (`test-studio-mobile`, `test-detail-action-icons`). Below 768px the top bar hides the wordmark (`display: none` until 640px, where it returns at `calc(var(--type-dek) * 1.25)` in `--font-title`). The theme control and the menu control are 2.25rem square icon buttons. The menu button keeps `aria-label="Explore site pages"`, `title="Menu"`, a visually hidden Explore label (`sr-only`), and a visible Material `menu` glyph at 1.25rem. The theme glyph stays `--type-card`. Article dates stay stacked dossier rows: values use `--font-mono` at `--type-meta`, and the Published and Updated labels use `--type-label`. Back, Share, Cite, and the reading-size control are the icon-only row from `PLT-AC-71` and `PLT-AC-95`: glyph `calc(1rem + 2pt)`, clipped labels, boxes `height: 2.5rem` with `padding: 0`, centered. Desktop action glyphs stay `1rem` inside labeled pills (`--font-label` at `--type-label-lg`, padding `0.35rem 0.85rem`). The drop cap stays the title face.
- `PLT-AC-112` Studio chrome uses Courier Prime only for dates, paths, and code. Drop shadows are absent (`box-shadow` is `none`). The light and dark token block in `studio.css` matches `_data/themes/light.yml` and `dark.yml` for primary, background, on-surface, outline, and error (`test-studio-mobile`).
- `PLT-AC-111` On a viewport at or below 960px, Studio's article preview starts at the container width (the Mobile width) and does not scroll sideways. The preview document shows the entry tags, title, standfirst, and dates above the body, and the drop cap when the entry asks for one. The editor body does not leave an empty panel above that frame. `PANDORGA_VERSION` is read from `lib/pandorga/version.rb` at build time; the preview caption uses that string (`test-studio-mobile`).
- `PLT-AC-110` The Studio editor offers Fields, Visual, Source, and Preview tabs. Front matter is the Fields tab, not an accordion. A mono path line under the tabs shows the file and an unsaved marker while the entry is dirty. On a phone a format bar is pinned to the bottom with bold, italic, strike, heading, quote, link, code, Correct, and Refine. Insert and the size controls are not in the top chrome at 960px and below. The body has no nested frame (`test-studio-mobile`).
- `PLT-AC-109` The Studio collection list on a phone shows a 56 by 42 thumbnail (a Material `image` mark when the entry has none), a serif title of at most two lines, and a mono meta line of the date and language joined by ` · ` (no status pill, no filename, no per-row edit or delete). Delete is in the editor. Controls are a search field, then sort and a New primary on one row. The page-size select is hidden at 960px and below. Paging uses ‹ and › with a range such as `1-10 of 37`. The heading is the collection label with the count beside it (`test-studio-mobile`).
- `PLT-AC-108` At 960px and below, the Studio toolbar is one 56px row: menu button, the word Studio, a single-line collection label (ellipsis, never the open entry title), the pipeline icon, and Save. Revert and the theme menu move into the collections menu. Above 960px the toolbar keeps the full Writing / Articles / title crumb. The crumb must not wrap inside the bar or cover the editor (`test-studio-mobile`).
- `PLT-AC-121` Before the project names are drawn, the empty home project index keeps a row of height so the next band does not jump. The build-time preview is one named link (`test-hydrate-reserve`, `test-home-shell`).
- `PLT-AC-125` Before the project list is drawn, an empty home project index keeps a minimum row height at every width. When the build can see the project list (local collection or the content API), that index holds a preview of the longest project's name, one link, replaced when the list script paints (`test-home-shell`, `test-hydrate-reserve`).
- `PLT-AC-126` The home hero photograph is the largest paint, so it is not held for a detached image decode or a fade. With no `src` the plate stays transparent. Once `src` is set the photograph is opaque, and the opacity transition is gone. When the portrait pool is known at build time, the head preloads the one image the page will show and does not preload the others. Which entry that is, and that the preload matches it, is `PLT-AC-138`. When the pool is only on the content host, `pages/home/portraits.json` is fetched before the other home JSON, and that response sets `src` (`test-hero-portraits`, `test-home-shell`).
- `PLT-AC-130` When the content API has `pages/home/summary.json`, the home hero summary is static HTML in the document. When `data/contacts.json` lists contacts, those links are in the hero action row. An empty summary fragment and an empty contact slot are what move the hero and the projects band after first paint (`test-home-shell`).
- `PLT-AC-131` When the content API has `pages/headers.json` and the shell has no local page headers, each home band's title and note are in the first HTML. The title's `*emphasis*` is already an `<em>`. A local headers file is left as it is. An empty note that fills in after load is what drops `#home-band-projects` (`test-home-shell`).
- `PLT-AC-132` The home JSON fetches use `priority: "low"` and start on the next turn, after the hero image request. The hero image keeps `fetchpriority="high"`. When the portrait is already in the document, `pages/home/portraits.json` is not fetched ahead of that image. A shell with no baked portrait still fetches the portrait list first, at high priority (`test-home-shell`, `test-hero-portraits`).
- `PLT-AC-133` On a detail path (`/articles/:slug`, `/posts/:slug`, `/blog/:slug`, `/projects/:slug`, `/products/:slug`, `/resources/:slug`) the head starts `collections/<collection>/<slug>.json` at high priority before the listing index. Later content JSON uses `priority: "low"`. A listing path with no slug does not request a document (`test-home-shell`).
- `PLT-AC-127` A wide equation or proof does not widen the page. `.article-content` sets `overflow-x: clip` and leaves `overflow-y` visible, so the column is not a vertical scrollport. `.math-display` keeps `overflow-x: auto`, and its `mjx-container` still reports a scrollWidth wider than the column, so the equation scrolls in the box. `.proof` also sets `overflow-x: auto` and `overflow-y: hidden`. `html` and `body` still do not set overflow (`test-css-structure`).
- `PLT-AC-120` The Ancizar Sans fallback matches Ancizar Sans at weight 350, the phone reading weight, on an English paragraph (`size-adjust: 88.42%`, ascent 101.79%, descent 33.93%). The Ancizar Serif fallback matches Ancizar Serif at weight 400 on a section title (`size-adjust: 101%`, ascent 89.11%, descent 29.7%). The Marcellus SC fallback matches that face at weight 400 on a short label (`size-adjust: 111.85%`, ascent 87.09%, descent 25.01%). All three keep `line-gap-override: 0%` and `font-display` stays `swap`. From 768px the home hero summary stays `65ch`. The local faces are Arial/Liberation Sans and Times/Liberation Serif (`test-fonts`).
- `PLT-AC-128` After MathJax typesets an article at a 390px and a 360px viewport, every inline `mjx-container` has a used width greater than 0. A display equation still scrolls inside its box, and the document `scrollWidth` is not wider than the layout viewport (`test-inline-math-width`).
- `PLT-AC-115` When the articles listing is drawn at 390px, the featured card (`.writing-lead`, including `.writing-lead--illustrated`) keeps its title and the Read article control inside the card. The lead grid is `minmax(0, 1fr)` and its body and plate use `min-width: 0`, so a 16:9 plate with a fixed height cannot widen the card past the column (`test-css-structure`).
- `PLT-AC-116` When the reading-size menu opens, every step from −4 through +4 lies inside the viewport and below the sticky header. The menu opens on the side of the control that has more room, its max height is that room, and the menu scrolls internally when the steps do not fit. Focusing a step does not scroll the page (`test-reading-size-menu`).
- `PLT-AC-117` A long prose link wraps inside its column. `p a`, `.article-content a`, and `.description a` set `overflow-wrap: anywhere`. Display math, inline math below 768px, and tables keep scrolling in their own box. At a 390px viewport those boxes do not widen the page. `html` and `body` still do not set overflow (`test-css-structure`).
- `PLT-AC-118` The Studio API reflects `Access-Control-Allow-Origin` only for an origin whose host is exactly `localhost`, `127.0.0.1`, or `::1` (http or https, any port), or for an origin listed exactly in `STUDIO_ALLOWED_ORIGINS` or the local serve defaults. An origin that merely contains those strings, such as `https://localhost.evil.example`, is not reflected (`test-studio-auth`).
- `PLT-AC-119` Studio caches each Clerk JWKS document for 10 minutes. A token without a numeric `exp` is rejected. When `CLERK_JWT_ISSUER` is set, `iss` must equal that issuer, ignoring one trailing slash. When `CLERK_JWT_ISSUER` is unset, a token signed for the configured Frontend API is still accepted, so a development instance can sign in. The development bypass still requires `STUDIO_DEV_BYPASS=1` and an `ENVIRONMENT` other than `production` (`test-studio-auth`).
- `PLT-AC-134` From 1024px a home project card with a `thumbnail` paints that image at the top of `.home-project-link` in a 16:9 cover frame. Below 1024px the frame is hidden. An empty thumbnail draws no frame. Full text in [features/home-page-adjustments.md](features/home-page-adjustments.md) (`test-home-adjustments`).
- `PLT-AC-135` Desktop project thumbnails use `--home-project-thumb-grayscale` (default `90%`) and `--home-project-thumb-grayscale-hover` (default `60%`). `pandorga.home.project_thumbnails` emits overrides on `:root` ([features/home-page-adjustments.md](features/home-page-adjustments.md); `test-home-adjustments`).
- `PLT-AC-136` Home band titles gain 2pt below 768px and 4pt from 768px, and `.home-hero-title` gains the same amounts, so the hero stays about 4pt above the band title (`PLT-AC-99`). Exact declarations supersede `PLT-AC-98` ([features/home-page-adjustments.md](features/home-page-adjustments.md); `test-home-hero-scale`, `test-home-desk-layout`).
- `PLT-AC-137` From 1024px the Projects band header gap, note measure, and vertical padding match Articles and Rascunhos ([features/home-page-adjustments.md](features/home-page-adjustments.md); `test-home-adjustments`).
- `PLT-AC-138` An unpinned home hero draws one pool entry with `Math.random` on each load. A set `pandorga.home.hero_portrait` still wins. The head script preloads that chosen image and does not preload a different static file ([features/home-page-adjustments.md](features/home-page-adjustments.md); `test-home-shell`, `test-home-adjustments`).
- `PLT-AC-139` Home draft, featured, and article card calls to action use `translations.read` for the band locale (`Ler`, `Lire`, `Leer`, `Read`) ([features/home-page-adjustments.md](features/home-page-adjustments.md); `test-home-adjustments`).
- `PLT-AC-140` A home project card shows `tagline` when `description` is blank. A non-blank `description` wins over `tagline` and over the body excerpt. With neither field, and no `excerpt`, the card keeps the body extract. Articles and drafts keep their current summaries. The projects index still prints `tagline` first. The two-line clamp stays. Full text in [features/home-project-summary.md](features/home-project-summary.md) (`test-home-project-summary`).
- `PLT-AC-141` The theme shall expose semantic typographic roles as CSS custom properties: `--type-role-identity`, `--type-role-page-title`, `--type-role-featured`, `--type-role-headline`, `--type-role-section`, `--type-role-intro`, `--type-role-body`, `--type-role-meta`, `--type-role-caption`, and `--type-role-label`. Each role shall alias an existing ledger step (`--type-page`, `--type-card-lg`, `--type-card`, `--type-section`, `--type-dek`, `--type-body`, `--type-meta`, or `--type-label`) so computed sizes stay on the current ladder. `_data/themes/shared.yml` shall declare the same role map. Home featured titles and listed card titles shall consume the featured and headline roles. `pandorga.fonts` and the `PLT-AC-57` body weights stay unchanged. Details in [features/editorial-maturity.md](features/editorial-maturity.md) (`test-editorial-tokens`).
- `PLT-AC-142` The theme shall expose layout tokens `--layout-gutter`, `--layout-gutter-phone`, `--layout-measure`, `--layout-shell`, `--layout-section-y`, `--layout-section-y-wide`, `--layout-gap`, `--layout-gap-wide`, `--bp-sm`, `--bp-md`, `--bp-lg`, and `--bp-xl`. `--reading-measure` shall resolve on `html` to `--layout-measure` (45rem). Existing `--gutter`, `--gutter-mobile`, and `--space-*` names remain. `_data/themes/shared.yml` shall declare the layout map, and both palettes shall emit the same names (`test-editorial-tokens`).
- `PLT-AC-143` `DESIGN.md` shall stay titled Brazilian Ledger. Platform docs shall use Brazilian Ledger as the preferred document name. `ADR-001` history stays Architectural Ledger. `docs/theming.md` shall note that Architectural Ledger remains the `ADR-001` and CSS-header name for the same system. Theme file keys and `shell_theme` stay unchanged. `docs/theming.md` shall list the current default faces (Ancizar Serif, Ancizar Sans, Marcellus SC, Courier Prime) and the shared `type` and `layout` maps (`test-editorial-tokens`).
- `PLT-AC-144` Reserved for P2 home hierarchy and composition. Not implemented in the P1 token change. P2 shall add an optional `featured` field. When the field is omitted, the current session draw stays. The field shall remain field-backed and Studio-compatible ([features/editorial-maturity.md](features/editorial-maturity.md)).
- `PLT-AC-145` Reserved for P3 navigation and content discovery. Existing routes stay unchanged.
- `PLT-AC-146` Reserved for P4 preview components and listing layouts.
- `PLT-AC-147` Reserved for P5 long-form reading.
- `PLT-AC-148` Reserved for P6 responsive repair, target size, and overflow wrap. P6 shall raise theme, menu, chip, and text call-to-action targets to 44 px for WCAG 2.2 AA, and shall record that change in the spec and an ADR that supersedes the 2.25 rem rule in `PLT-AC-49` and `PLT-AC-113`. P6 may adjust the phone draft grid or title wrap to fix the consuming-site 320 px home overflow, and shall keep the `PLT-AC-49` clamp counts.
- `PLT-AC-149` Reserved for P7 documentation and an extension of `PLT-AC-73` to 375, 430, 768, and 1024 px.
- `PLT-AC-107` Studio sign-in follows the active theme. `CLERK_APPEARANCE` passes Clerk's current variable names (`colorPrimary`, `colorPrimaryForeground`, `colorForeground`, `colorMutedForeground`, `colorBackground`, `colorInput`, `colorInputForeground`, `colorNeutral`, `colorDanger`, `fontFamily`, `fontFamilyButtons`) as `var(--primary)` and the matching Studio tokens, with `borderRadius` `0`. Legacy `colorText` / `colorTextSecondary` and a hardcoded `#ffffff` card are absent. The card, card box, and primary button have no shadow; the primary button is solid `var(--primary)` with `backgroundImage: none`. Social buttons use `blockButton` at 44px. The sign-in and pending gates show the theme menu. Choosing a theme remounts SignIn. The stored choice is `site-theme`; an existing `studio-theme` value is copied once and removed. `studio-app/index.html` applies `data-theme` and `color-scheme` before first paint and sets `theme-color` to `#ffffff` or `#0c0c0e`. The sign-in title marks the word edit. The gate has no frame. Pending Sign out uses the highlighter primary button (`test-studio-mobile`).

## 13. Owner decisions

1. The name will be `pandorga` or one of the alternatives from §1.
2. The platform MIT copyright holder must be decided. It could be a proper name, which is personal data in a public repository, or a generic placeholder like "The Pandorga contributors".
3. The account location must be chosen. The repository can sit in a personal account or an organization created for the project. An organization keeps the repository URL free of a proper name.
4. The default theme needs definition. The current Architectural Ledger can become the public theme, or the website can maintain its own variation while the platform provides a more neutral theme.
5. Drafts and Sources in documentation need confirmation. The templates are named `blog` and `media`, but this website continues to call the pages Drafts and Sources, and the URLs (`/pages/blog/`, `/pages/sources/`) will not change.
6. The Android Studio inclusion ships in v1.2 (`studio-mobile/`, phase 6).
7. The fresh history approach described in §6.2 requires confirmation.