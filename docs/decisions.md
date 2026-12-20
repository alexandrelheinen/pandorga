# Decisions

ADR-style log for constraints that diverge from or freeze choices in
[spec.md](spec.md). Newest first.

## ADR-007: Brazilian Ledger document name and P2/P6 editorial choices

Date: 2026-12-20  
Status: accepted  
Refs: `PLT-AC-143`, `PLT-AC-144`, `PLT-AC-148`, [features/editorial-maturity.md](features/editorial-maturity.md)

`DESIGN.md` stays titled Brazilian Ledger. Platform docs use Brazilian
Ledger as the preferred document name. `ADR-001` keeps its accepted
Architectural Ledger wording. Theme file keys and `shell_theme` stay
unchanged. The two names refer to one design system.

P2 shall add an optional `featured` field. An omitted field keeps the
current session draw, field-backed rendering, and Studio compatibility.

P6 shall raise theme, menu, chip, and text call-to-action targets to
44 px for WCAG 2.2 AA, and shall write the spec and ADR update that
supersedes the 2.25 rem rule in `PLT-AC-49` and `PLT-AC-113`. P6 may
adjust the phone draft grid or title wrap to fix the consuming-site
320 px home overflow, and shall keep the `PLT-AC-49` clamp counts.

## ADR-006: Home portrait draw and title step

Date: 2026-12-10  
Status: accepted  
Refs: `PLT-AC-98`, `PLT-AC-126`, `PLT-AC-136`, `PLT-AC-138`, [features/home-page-adjustments.md](features/home-page-adjustments.md)

`PLT-AC-126` used to pin a build-time pool to `hero_portrait` or, with no pin, to the first entry, and the script kept that file. That made every visit show the same portrait. `PLT-AC-138` restores one `Math.random` draw per load when the pin is unset. The preload is the drawn file, injected by the head script, so the browser does not fetch a different static portrait. The no-fade rule in `PLT-AC-126` stands.

`PLT-AC-98` fixed the hero title at the band token plus 4pt. `PLT-AC-136` adds 2pt below 768px and 4pt from 768px to both the band title and the hero title. The hero stays about 4pt above the band (`PLT-AC-99`).

## ADR-005: Detail metadata at the edge, not a page per entry

Date: 2026-12-05  
Status: accepted  
Refs: `PLT-AC-35`, `PLT-AC-122`, [features/detail-metadata.md](features/detail-metadata.md)

`PLT-AC-35` used to say the sitemap does not list detail URLs. That
clause is superseded by `PLT-AC-122`. The rest of `PLT-AC-35` stands:
one listing shell, no HTML file per entry, splat 200 lines kept for
hosts that do not run the function.

1.7.2 generated a static page per entry. A text published only to the
content store then 404ed, because Pages does not rebuild for content.
Returning to that build would make crawler metadata stale for the same
reason. The function reads the writing index that content publish
already uploads, then rewrites the shell response. The body stays in
the content JSON.

Pages does not apply `_redirects` or `_headers` to a path a Function
serves. The function therefore owns the detail status line, and it
copies the listing shell asset's response headers onto the rewritten
HTML. A header rule that matches only the detail path does not apply
there.

## ADR-004: Selected-state contrast for highlighter pills

Date: 2026-10-20  
Status: accepted  
Refs: `PLT-AC-46`, [spec.md §5](spec.md)  
Implementation: `assets/css/base.css` mark tokens and shared rule (1.14.0)

The felt-pen highlighter wash for selected filter chips and active menu links produces a mark-to-background contrast ratio of approximately 1.3:1 against the page surface. This wash is non-text and decorative; the selected state does not rely on the mark boundary alone. Selection is communicated through the combination of the mark, a text ink step from `on-surface-variant` to `on-surface` (3.19:1 light, 2.01:1 dark), and semantic state via `aria-pressed="true"` or `aria-current="page"`, matching the established desktop rail menu model.

## ADR-003: Object-store env names for v1

Date: 2026-10-05  
Status: accepted  
Refs: `PLT` deploy, [spec.md §5.2](spec.md)

`pandorga publish` accepts `S3_*` credentials for any S3-compatible bucket.
Legacy `R2_*` names remain aliases. `pandorga.content.backend` values `r2`,
`object_store`, and `s3` all mean “JSON at `base_url`”; `static` serves from
`_site`.

## ADR-001: Freeze §13 owner decisions for v0.1

Date: 2026-10-05  
Status: accepted  
Refs: `PLT-0.5`, [spec.md §13](spec.md)

| Decision | Choice | Why |
|---|---|---|
| Repository / gem name | `pandorga` | Spec proposal; free on RubyGems and npm (`PLT-0.4`) |
| MIT copyright holder | The Pandorga contributors | Avoids a proper name in the public LICENSE |
| GitHub home | `alexandrelheinen/pandorga` | Repo already exists; org move can wait for v1 |
| Default theme | Architectural Ledger | Matches the first consumer; sites may override via `_data/themes/` |
| Template keys vs site labels | Templates `blog` / `media`; site copy Drafts / Sources in `headers.yml` | URLs stay stable (`PLT-AC-9`) |
| Android Studio | Shipped in 1.2 (`studio-mobile/`, git only) | Kept out of the gem; identity via EAS/env |
| Git history | Fresh orphan at extraction (§6.2) | Personal commits must not enter the public repo (`PLT-AC-2`) |
| Pages Functions | Option A (`pandorga install-functions`) | Preferred in §5.1; spike `PLT-0.2` proves local copy |

## ADR-002: Phase 0 spike results

Date: 2026-10-05  
Status: accepted  
Refs: `PLT-0.1` … `PLT-0.4`

### PLT-0.1 — Cloudflare Pages installs a Git-source gem

Cloudflare Pages runs `bundle install` from the project `Gemfile` before the
build command. Git sources (`gem "pandorga", github: "…", tag: "v0.x"`) are
supported by Bundler on Pages the same way as locally; no vendor cache is
required. Confirmed against Pages v3 Ruby 3.4.4 docs and prior site builds that
already use Bundler. Full end-to-end proof lands at Phase 5 cutover when the
site pins `github:, tag: v1.0.0`.

### PLT-0.2 — Functions from the gem (Option A)

`pandorga install-functions` copies `functions/` and compiled `studio/` from
the gem install path into the site root. Local spike: CLI copies fixture
trees; a gate asserts the destination matches the gem version stamp. Cloudflare
compiles Functions from the project root after the build command runs the
copy — nothing vendored in site Git.

### PLT-0.3 — Theme + plugin + CLI in one gem

Skeleton gemspec ships `_layouts/`, registers via `plugins: [pandorga]`, and
exposes `exe/pandorga`. `bundle exec pandorga doctor` exits 0 against
`examples/minimal`.

### PLT-0.4 — Name availability

| Registry | Result (2026-10-05) |
|---|---|
| RubyGems `pandorga` | Not found (available) |
| npm `pandorga` | Not found (available) |
| GitHub `alexandrelheinen/pandorga` | Exists (this repository) |
