# Editorial maturity and mobile clarity

Issue: [#118](https://github.com/alexandrelheinen/pandorga/issues/118)

This note records the P0 baseline and the phase plan. P1 implements the
token foundation. P2 through P7 stay follow-up work.

## Intent

Pandorga already ships a configurable publishing shell, a theme token
layer, and a field-backed content runtime. Issue 118 asks whether that
shell reads as a mature editorial publication on a phone, without copying
another paper's identity and without turning the platform into a redesign
of one consuming site.

P0 checks the six hypotheses in the issue against `examples/full` and the
deployed consuming site. Measurements are DOM and CSS values, the
`PLT-AC-73` regression gate, and `scripts/lighthouse-home.sh`. Screenshots
were not taken.

## Scope

In for this note:

- Baseline findings, strengths, and items that stay untouched.
- The P1 token and typography contract.
- Planned identifiers and the settled decisions for P2 through P6.

Out for this change set:

- Homepage composition, navigation chrome, preview components, long-form
  reading, and the 320 px overflow repair. Those belong to later phases.
- A Node build for the public shell.
- Site-specific copy from the consuming site.

## Method

`examples/full` ran locally. The consuming site was loaded from its public
Pages URL. Both were measured at 320, 375, 390, 430, 768, 1024, and 1440
CSS px, in light and dark themes, on the home page, the seven listing
templates, and one detail page. Root font size is 110%, so `1rem` is
17.6 px.

`PLT-AC-73` passed on `examples/full` at 320, 390, and 1440 in both
themes. Lighthouse mobile performance on the built example home scored 99
(FCP 1.6 s, LCP 2.0 s, TBT 0 ms, CLS 0.006, Speed Index 1.6 s). That run
is a pull-request measurement under `PLT-AC-24` / `PLT-AC-26`, not a
release publication.

## Strengths that measurements support

- The home type ladder required by `PLT-AC-65`, `PLT-AC-70`, and
  `PLT-AC-136` holds on both sites. At 390 px the hero is 41.47 px, the
  band title is 36.13 px, and a listed article card title is 24.67 px. At
  1440 px those steps are 48.53 px, 43.20 px, and 24.67 px. The consuming
  site's featured article title is 29.97 px at 390 px and 36.13 px at
  1440 px, above the listed card and below the band title.
- Listing entry titles share 27.31 px (`--type-card-lg`) on Articles,
  Rascunhos, Sources, Bibliography, and Projects, at 390 px and 1440 px
  (`PLT-AC-55`).
- Body weight follows `PLT-AC-57`: 350 below 768 px and 300 from 768 px.
  Body size is 18.93 px. Prose is 21.12 px below 1024 px and 22.00 px from
  there.
- Light and dark themes keep canvas and ink apart: light canvas `#f4f4f4`
  with black text, dark canvas `#141418` with white text.
- `examples/full` showed no horizontal overflow at the seven widths.
  Detail pages on both sites also stayed within the viewport.
- Featured presentation, when it appears, already uses a 2 px accent rule
  (`PLT-AC-49`) and a Featured badge. Home project links stay names
  (`PLT-AC-41`). The articles featured slot collapses when no thumbnail
  is eligible (`PLT-AC-22`).
- `pandorga.fonts`, `shell_theme`, and the four default faces remain the
  configuration surface.

## Hypothesis results

The issue listed six hypotheses. Each result below is either a
measurement or a judgment. Judgments are marked as such.

### 1. Visual hierarchy

Verified. Hierarchy is present, and it is uneven.

On the consuming home, featured and listed article titles differ by
5.3 px at 390 px and by 11.5 px at 1440 px. The featured card also carries
the badge and the 2 px rule. Listed cards do not. That is a real step.

The step is not named in the token layer. `--type-card`, `--type-card-lg`,
and a local `--home-featured-title-size` carry the sizes. A later
component cannot ask for "featured headline" without knowing the home
sheet.

`examples/full` has one article and that article has no `thumbnail`.
`pickFeatured` therefore draws no home featured card and no articles-index
lead. The example still lists the article. Hierarchy that depends on a
thumbnail cannot be reviewed on the default full example.

Judgment: size alone is a weak cue on a phone. P2 should keep the badge,
the rule, and the measure, and should not invent importance from date.

### 2. Homepage narrative

Verified as a composition fact, not as a defect against current ACs.

At 390 px the first viewport of both sites contains the hero and the top
of the Projects band. Articles begin near 1007 px on the example and near
1156 px on the consuming site. Five bands follow registry order: hero,
projects, articles, blog, references.

Judgment: a reader can tell whose site this is from the first viewport.
The later bands still arrive as a sequence of collections. That is the
P2 question. `pandorga.pages` order and `home: false` stay the controls.

### 3. Typography and spacing as one system

Verified. The scale exists, and it is not yet a semantic system.

`base.css` already declares `--type-*`, `--space-*`, `--gutter`, and
`--gutter-mobile`. `--reading-measure` is declared in `article.css`, so a
home document does not expose it on `html`. DESIGN.md still records some
older rem steps and a white canvas, while the live canvas is `#f4f4f4`.
`docs/theming.md` still lists Cinzel Decorative and Newsreader as gem
defaults, while `shared.yml` and `PLT-AC-56` use Ancizar Serif and Ancizar
Sans.

Section titles that measured `scrollHeight` 3 px above `clientHeight` did
so from line-height rounding, not from clipped words. Draft card titles
on the consuming site clamp at three lines, which is `PLT-AC-49`.

### 4. Navigation

Verified against current chrome rules, with a later-phase remainder.

The section rail is `display: none` through 1024 px and `display: flex` at
1440 px, matching `PLT-AC-49`. The Explore control remains the phone and
tablet path. Theme and menu buttons measure 39.59 px square. The wordmark
link measures 26.39 px. Several text calls to action are 28.67 px to
33.95 px tall. WCAG 2.2 target size is a P6 item. Current ACs specify
2.25 rem buttons, so this is not a regression against those ACs.

Judgment: relationships among the seven templates are carried by registry
labels and the Explore menu. P3 can make the current section clearer
without changing URLs.

### 5. Mobile layouts

Verified, with one overflow on the consuming site.

`examples/full` did not overflow at 320 px. The consuming home at 320 px
had `scrollWidth` 328 and `clientWidth` 320 in both themes. The overflowing
boxes were a Rascunhos band note (`right` 327.8 px) and a draft card title
link (`right` 330.6 px). From 375 px the same home did not overflow.

Phone gutters on listing bands compute to 17.6 px (`--gutter-mobile`).
The hero inner uses its own padding, including `0` on the stacked phone
hero. That split is existing home CSS, not a missing token.

`PLT-AC-73` does not load the consuming site, and `examples/full` has
short draft titles, so the 320 px overflow is outside the current gate.

### 6. Repeated presentation patterns

Verified as partial consistency.

Listing titles already share one size. Home cards, draft cards, listing
rows, and featured leads still use different title steps and different
local classes. Sources still hand-build cards, as DESIGN.md already
records. P4 owns that cleanup. P1 only names the roles those components
should consume.

## What stays untouched in P1

- Palette values, page accents, highlighter marks, and footer shards.
- `pandorga.fonts` families and the `PLT-AC-57` weights.
- Hero and band title sizes in `PLT-AC-136` and the ladder in
  `PLT-AC-65` / `PLT-AC-70`.
- Listing title size in `PLT-AC-55`.
- Home project links in `PLT-AC-41` and `PLT-AC-88`.
- Featured slot collapse in `PLT-AC-22`.
- The 2 px featured rule in `PLT-AC-49`.
- Detail meta and action layout in `PLT-AC-71`.
- Lighthouse policy in `PLT-AC-24` / `PLT-AC-26`.
- `ADR-001` history, including its Architectural Ledger wording, and
  `ADR-006` hero draw and title step.
- Theme file keys, `shell_theme`, and the `DESIGN.md` title Brazilian
  Ledger.
- Public URLs, the seven template keys, and field-backed rendering.

## Naming

The owner prefers Brazilian Ledger. `DESIGN.md` stays titled Brazilian
Ledger. `docs/theming.md` uses that preferred document name. `ADR-001`
keeps its accepted Architectural Ledger wording. CSS headers and the
block library may still say Architectural Ledger. Theme file keys and
`shell_theme` stay unchanged. The two names refer to one design system.

## Featured metadata, field-backed rendering, and Studio

Today featured selection is not an editorial field. The runtime draws one
eligible entry, prefers a thumbnail, and holds the slug in
`sessionStorage`. The articles index may reserve a slot until that draw
finishes (`PLT-AC-22`). Home projects no longer use a specimen card
(`PLT-AC-88`).

P2 must not infer primary or secondary importance from date or collection
alone. The owner accepted an optional `featured` field for P2:

- Optional `featured: true` on a writing or project entry, default absent.
- Optional `featured_rank` only if more than one primary slot is needed.
- When the field is omitted, the current session draw stays, so existing
  sites need no migration.
- Empty or false renders no Featured badge and no reserved gap.
- Studio schema gains the field as optional, with `keep_empty` only if an
  explicit false must be stored.
- Export includes the field only when present.
- The renderer still draws no badge without the supporting field or the
  existing draw result.

P1 does not add the field. P2 implements it.

## Phase plan

| Phase | Work | Planned ids |
| --- | --- | --- |
| P1 | Semantic type roles and layout tokens | `PLT-AC-141`, `PLT-AC-142`, `PLT-AC-143` |
| P2 | Home hierarchy and composition | `PLT-AC-144` |
| P3 | Navigation and discovery | `PLT-AC-145` |
| P4 | Preview components and listing layouts | `PLT-AC-146` |
| P5 | Long-form reading | `PLT-AC-147` |
| P6 | 320-430 px repair, target size, overflow wrap | `PLT-AC-148` |
| P7 | Docs, extend `PLT-AC-73` to 375/430/768/1024, final review | `PLT-AC-149` |

P2 through P7 identifiers are reserved here so later work does not reuse
them. Those phases are not implemented in this change.

### Settled decisions

1. Optional `featured` field. Accepted. P2 adds an optional,
   backward-compatible `featured` field. An omitted field keeps the
   current fallback draw, field-backed rendering, and Studio
   compatibility.
2. Ledger naming. Brazilian Ledger. `DESIGN.md` stays titled Brazilian
   Ledger. Docs use that preferred name. `ADR-001` history stays
   unchanged. Theme file and config keys stay unchanged.
3. Touch targets in P6. Raise theme, menu, chip, and text call-to-action
   targets to 44 px for WCAG 2.2 AA. P6 records the change in the spec
   and an ADR that supersedes the 2.25 rem rule in `PLT-AC-49` and
   `PLT-AC-113`.
4. Consuming-site 320 px overflow in P6. Accepted. P6 may adjust the
   phone draft grid or title wrap to fix the overflow and shall keep the
   `PLT-AC-49` clamp counts.

P1 aliases existing sizes and does not change the ladder. P6 writes the
touch-target ADR when that phase starts.

## P1 acceptance criteria

See `PLT-AC-141`, `PLT-AC-142`, and `PLT-AC-143` in
[docs/spec.md](../spec.md).

## Constraints

- Tokens only. No hex in new rules.
- Both palettes emit the same names.
- No Node build for the public shell.
- Existing `--type-*`, `--gutter`, and `--space-*` names stay, so current
  gates keep their selectors.
- P1 does not change computed title or body sizes.
