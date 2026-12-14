# Studio

Pandorga Studio is the optional CMS. Cloudflare Pages Functions are installed
with:

```bash
bundle exec pandorga install-functions
```

## Authentication

The Function verifies a Clerk session JWT before any route. It caches that
instance's JWKS for 10 minutes. A token with no numeric `exp` is rejected.
When `CLERK_JWT_ISSUER` is set, the token `iss` must equal it (one trailing
slash is ignored). Leave `CLERK_JWT_ISSUER` unset on a development instance
that only configures `CLERK_FRONTEND_API` for the key set; those tokens still
sign in. `STUDIO_DEV_BYPASS=1` is ignored when `ENVIRONMENT` is `production`.

`Access-Control-Allow-Origin` is the request origin only when the host is
exactly `localhost`, `127.0.0.1`, or `::1` (any port, http or https), or when
the origin is listed exactly in `STUDIO_ALLOWED_ORIGINS`. An origin that
merely contains one of those strings is refused.

## Required environment

| Variable | Notes |
|---|---|
| `GITHUB_REPO` | `owner/name` — **required**, no default |
| `GITHUB_TOKEN` | Fine-grained PAT: Contents **read/write**, and Actions **read** for the pipeline indicator |
| `STUDIO_ALLOWED_ORIGINS` | Comma-separated exact Origins |
| `CLERK_*` | Auth (see Clerk docs) |
| `STUDIO_GUIDELINES_URL` | Optional; enables Refine |
| `STUDIO_LLM_API_KEY` | Required for AI Proof (Correct / Refine). Bearer token for an OpenAI-compatible Chat Completions API. Secret. |

AI Proof optional overrides (defaults target NVIDIA NIM; see
[studio-proof.md](features/studio-proof.md)):

| Variable | Default | Notes |
|---|---|---|
| `STUDIO_LLM_BASE_URL` | `https://integrate.api.nvidia.com/v1` | API root without `/chat/completions` |
| `STUDIO_LLM_MODEL` | `nvidia/nemotron-3-ultra-550b-a55b` | Model id |
| `STUDIO_LLM_JSON_MODE` | `prompt` | `prompt`, `json_object`, or `json_schema` |
| `STUDIO_LLM_EXTRA_BODY` | none | JSON object merged into the request (must not override `model` or `messages`) |
| `STUDIO_LLM_TIMEOUT_MS` | `45000` | Upstream timeout, clamped to 1000–55000 |
| `STUDIO_LLM_MAX_TOKENS` | `8192` | Sent as `max_tokens` |
| `STUDIO_LLM_TEMPERATURE_CORRECT` | `0` | Correct temperature override |
| `STUDIO_LLM_TEMPERATURE_REFINE` | `0.35` | Refine temperature override |

`GEMINI_API_KEY` and `GEMINI_MODEL` are no longer read. After deploying a
build that uses `STUDIO_LLM_*`, delete those Gemini variables from the
consuming site's Pages environment.

Optional overrides (prefer site `_config.yml` instead):

| Variable | Notes |
|---|---|
| `STUDIO_CONTENT_WORKFLOW` | Override workflow file; normally unused |
| `STUDIO_CONTENT_WORKFLOW_REF` | Override branch (default `main`) |

Compose the schema from templates and the page registry. Each registered
page contributes its template `studio.yml`; removing the page drops those
collections. Optional site patches live in `studio.overrides.yml`.

```bash
# From a site root that has _config.yml (e.g. examples/full):
bundle exec pandorga studio-schema
# Or pass the site path:
bundle exec pandorga studio-schema path/to/site
```

The command writes `studio/schema.yml` with a `media` block when templates
need uploads, shared `components`, and `content` groups whose collection
items match the registry.

## Content pipeline status

Studio Save commits to `main` through the GitHub Contents API. Publishing
JSON to the site’s object store is usually a separate Actions workflow on
that push. The toolbar always shows a chip for that second step (between
Theme and Revert).

### Site config (`_config.yml`)

Point Studio at the workflow in the site config — this is **not** a secret:

```yaml
pandorga:
  content:
    backend: r2
    workflow: content-pipeline.yml
    # workflow_ref: main   # optional
```

The Function reads `_config.yml` from the repo over the Contents API. An
optional `STUDIO_CONTENT_WORKFLOW` env var overrides the file (local experiments
only).

### Local (`localhost` / `127.0.0.1`)

The **Export** button sits in the same toolbar slot. It calls
`POST /__dev/reexport`, shows an exporting animation, then reloads. It does
not call the Actions API.

### Production

After load, the chip shows the latest run on the configured workflow. After
Save (or create / delete / media commit), it tracks **that** commit SHA.
Status polls update the chip in place so the editor keeps focus for the
whole run.

| State | Meaning |
|---|---|
| Pipeline (muted) | Idle / no recent run |
| Waiting… (orange) | Commit succeeded; no matching run yet |
| Exporting… (orange, spinning) | Run is `queued` / `in_progress` |
| Live (green) | Run completed with `conclusion=success` |
| Failed (red) | Run failed or cancelled, or Actions API denied |
| No run | No run appeared within about ten minutes |

Click opens the run URL when one exists.

API: `GET /api/studio/pipeline-status` (optional `?sha=<commit>`). The Save
response includes `commit` (Git commit SHA).

The PAT needs **Actions: Read** in addition to Contents write.

## Phone article

Below 768px the public article header is compact. The top bar shows the
logo and the configured wordmark (the first name when the site sets one),
then the theme icon and the word Explore. The article itself shows tags,
the title, the standfirst, one monospace line for the published date and
a later update, a hairline, and the words Back, Share, and Cite. The
title-face drop cap is unchanged.

## Chrome tokens

Studio color tokens in `studio-app/src/styles/studio.css` match
`_data/themes/light.yml` and `dark.yml`. Courier Prime is reserved for
dates, paths, and code. Rules are 1px. The chrome does not use drop shadows
or a ledger grid.

## Phone preview

At 960px and below the article preview opens at the width of its pane,
not at a 1280px desktop frame. The frame shows the tags, title,
standfirst, and dates, then the body with the same drop cap as the
published article. The editor body does not sit as an empty panel above
that frame.

The caption "Rendered with pandorga … article styles" uses
`Pandorga::VERSION`. Vite reads `lib/pandorga/version.rb` when it builds
`studio/` and injects that string. A release that bumps the gem version
and rebuilds Studio updates the caption with it.

## Body marks

The visual editor and the saved Markdown share one set of marks. Italic is
stored as `_word_`. A file that still uses `*word*` opens as italic and is
rewritten to underscores the next time that paragraph is edited. Bold is
`**word**`, including around italic (`**bold _and_ more**`). `***both***`
and `___both___` open as bold italic and save as `**_both_**`. Strike,
links, and inline code survive the same round trip. The preview and the
published article paint bold at weight 600 and italic in the italic cut of
the reading face.

## Phone editor

The editor tabs are Fields, Visual, Source, and Preview. Fields is the
front matter; it is not an accordion. Under the tabs, a monospace line
shows the file path and the word unsaved while the draft differs from
the last load or save. On a phone the format controls pin to the bottom:
bold, italic, strike, heading, quote, link, code, Correct, and Refine.
Insert and the letter-case controls leave the top chrome at that width.
The body sits on the page without a nested box.

## Phone follow-up

The collection search field is a single 44px row with a search icon. The
phone toolbar gives the collection name the free space beside Studio, and
ellipsizes it only when the label does not fit. Visual opens on the body.
Fields is the front matter. The back and delete icons have no frame. The
format bar is one 44px row. Correct and Refine are the same square icon
buttons as bold, italic, and the other marks, on that row and on the desktop
format row. Preview hides the editor body and the character counter, and the
drop cap follows the same `drop_cap` check as the published article. The
Google button and the email field are full 1px rectangles, and Continue is
flat petrol. The pending "Signed in as" line is Courier Prime, and Sign out
carries a logout icon.

## Phone list

A collection list on a phone shows a 56 by 42 thumbnail, or a Material
image mark when the entry has no thumbnail. The title is serif and stops
at two lines. The meta line is the date and the language, such as
`2026-11-12 · EN`. The status pill, the filename, and the per-row edit and
delete buttons are not on that row. Delete is a control in the editor.
Search sits on its own row. Sort and New sit on the next row. The
page-size select is hidden. Paging is ‹ and › with a range such as
`1-10 of 37`. The heading is the collection name with the count beside it.

## Phone toolbar

At 960px and below the bar is a single 56px row: the collections menu, the
word Studio, the collection label only (one line, ellipsis), the pipeline
or Export icon, and Save. The open entry's title stays out of that row.
Revert and the theme menu move into the collections menu. Wider screens
keep the full Writing / Articles / title crumb in the bar.

## Sign-in and theme

Studio and the public site share the `site-theme` key (`light`, `dark`, or
`system`). A value left under the old `studio-theme` key is copied once and
then removed. An inline script in `studio-app/index.html` sets `data-theme`,
`color-scheme`, and `theme-color` before the first paint.

Clerk's sign-in card reads the same tokens (`--primary`, `--background`,
`--on-surface`, `--on-surface-variant`, `--error`). Changing the theme
remounts SignIn so the card picks up the new palette. The login and pending
gates show the same theme menu as the editor. The word "edit" in the sign-in
title carries the highlighter mark. The pending Sign out button is that same
mark. The Development mode line under the form is Clerk's own development
instance badge.

## Android shell

An optional Expo WebView APK lives under `studio-mobile/` in the git
repository (not in the Ruby gem). Configure Studio URL, package id, app name,
and EAS project id via env — see [studio-android.md](studio-android.md).
