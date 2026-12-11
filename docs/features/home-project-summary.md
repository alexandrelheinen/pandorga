# Home project card summary

Status: specified  
Traceability: `PLT-AC-140`

## Intent

A reader on the home page should see the sentence an editor wrote for a project. Portfolio entries keep that sentence in `tagline`. Article and media entries keep theirs in `description`. The card uses that field when it is present, and a body extract only when both are blank.

## Scope

In:

- `listingPreview` in the content runtime, the shared summary for listing cards.
- The text of `.home-project-summary` inside `.home-project-link`.

Out:

- The two-line clamp on `.home-project-summary`.
- The projects index. Its lead, hero, and system card already print `tagline` before the shared preview.
- Article and draft cards that declare `description`, or that declare neither `description` nor `tagline`.
- The listing index shape. Export already stores `tagline`, `description`, and `excerpt`.
- `HomeShell.blurb_for`. The reserved preview already prefers `tagline`.

## Acceptance criteria

- `PLT-AC-140` When a home project card is drawn from a listing entry whose `description` is blank and whose `tagline` is not, the system shall set `.home-project-summary` to that `tagline`. A non-blank `description` shall win over `tagline`, `excerpt`, and the body. When `description`, `tagline`, and `excerpt` are blank, the system shall use the body extract. An article with `description`, and a draft with only `excerpt`, shall keep those texts. The projects index shall keep printing `tagline` ahead of the shared preview. `.home-project-summary` shall stay clamped to two lines (`test-home-project-summary`).

## Constraints

- The public shell has no Node build. The change stays inside the concatenated content runtime.
- A card draws a summary from a field. The body extract is the fallback for an entry that declares neither `description` nor `tagline` nor `excerpt`.
- The portfolio Studio schema stores the editorial summary in `tagline`. The articles schema stores it in `description`. Posts declare neither, so their cards stay on the exported body excerpt.

## Design notes

`listingPreview` returns the first non-blank value among `front_matter.description`, `front_matter.tagline`, `front_matter.excerpt`, and `textExcerpt(body_markdown)`. A value that is only whitespace is blank. Home `paintPortfolio` passes that string to `renderHomeProjectLink` as `preview`, and the link writes it into `.home-project-summary`.

The listing index already carries the three fields. Export copies `tagline` from front matter. `description` on the index is the trimmed front-matter `description` from `TextExcerpt.listing_fields`. `excerpt` is the body extract from the same helper. Home `asItem` sets `front_matter` to the listing row, so `tagline` is on the item the card renders. `writingIndexAsListingItem` copies `tagline` for the projects index. The projects lead, the project hero, and `renderSystemCard` read `fm.tagline` before the shared preview, and that order stays.

`description` before `tagline` matches the detail view and the Studio preview. A portfolio entry that follows its schema has an empty `description`, so the home card and the projects index show the same `tagline`. An article that follows its schema has no `tagline`, so its card stays on `description`.

`.home-project-summary` keeps `-webkit-line-clamp: 2` and `line-clamp: 2`.
