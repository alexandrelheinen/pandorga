# Home page adjustments

Status: specified  
Traceability: `PLT-AC-134` through `PLT-AC-139`

## Intent

The home page should show each project's thumbnail on a wide screen, keep the hero title a step above the band titles after both grow, give Projects the same header spacing as Articles and Rascunhos, draw a hero portrait from the pool on every load, and label home card actions in the band's language.

## Scope

In:

- Desktop home project cards (`.home-project-link`) at 1024px and wider.
- Home band titles and `.home-hero-title`.
- Desktop spacing of the Projects band relative to Articles and Rascunhos.
- Hero portrait choice and its preload when the pool is known at build time.
- The Read call to action on home draft, featured, and article cards.

Out:

- Project cards below 1024px stay text, with no thumbnail frame.
- The retired specimen card and icon strip stay retired (`PLT-AC-88`).
- Listing pages outside the home (for example the articles index "Read article" control).
- The "Featured" badge. It is a status chip, not a card call to action.
- Build-time randomness. Ruby cannot draw a different portrait per visit.

## Acceptance criteria

- `PLT-AC-134` When the viewport is at least 1024px wide and a home project entry has a `thumbnail`, the system shall paint that image at the top of `.home-project-link` in a 16:9 frame (`aspect-ratio: 16 / 9`, `object-fit: cover`, `overflow: hidden`). Below 1024px the system shall hide that frame. When `thumbnail` is empty, the system shall render no frame (`test-home-adjustments`).
- `PLT-AC-135` The desktop thumbnail shall use `filter: grayscale(var(--home-project-thumb-grayscale))` at rest and `grayscale(var(--home-project-thumb-grayscale-hover))` on hover and focus. Defaults are `90%` and `60%`. When `pandorga.home.project_thumbnails.grayscale` or `grayscale_hover` is set, the home page shall emit that value on `:root`. The keys are in the configuration reference (`test-home-adjustments`).
- `PLT-AC-136` Below 768px, `.home-band .ledger-section-banner .section-title` shall be `calc(var(--type-section) + 2pt)` and `.home-hero-title` shall be `calc(var(--type-section) + 6pt)`. From 768px the band title shall be `calc(var(--type-section-lg) + 4pt)` and the hero title shall be `calc(var(--type-section-lg) + 8pt)`. The hero stays about 4pt above the band title (`PLT-AC-99`). Neither size shall use `cqi` or `vw` (`test-home-hero-scale`, `test-css-structure`, `test-hero-name`, `test-hero-16x9`, `test-v3-layout`, `test-home-desk-layout`).
- `PLT-AC-137` From 1024px the Projects band shall use the same banner gap, note measure, and vertical padding as Articles and Rascunhos. The desktop portfolio rule shall keep `padding-top: var(--space-lg)` on `.ledger-section-banner` and shall leave `margin-bottom` at the shared `var(--space-xl)`, band padding at the shared `var(--space-3xl)`, and `.home-section-note` at `max-width: var(--reading-measure, 45rem)` (`test-home-adjustments`, `test-css-structure`).
- `PLT-AC-138` When `pandorga.home.hero_portrait` matches a pool entry `src`, the home shall show that entry. Otherwise each load shall draw one entry from `window.__pandorgaHeroPool` with `Math.random`, using the same bounds as `pickHeroPortrait`. The head script shall set `window.__pandorgaHeroPortrait` to that entry and inject `<link rel="preload" as="image">` for its `src` (plus `imagesrcset` and `imagesizes` when present). The build shall not pin `home_hero_pool | first` and shall not emit a static preload of a different file. An unpinned pool shall leave the hero `img` without a `src` until that script runs (`test-home-shell`, `test-home-adjustments`).
- `PLT-AC-139` Home draft, featured, and article cards shall label their call to action from the band locale via `translations.read`: `Ler` for `pt` and `pt-BR`, `Lire` for `fr`, `Leer` for `es`, and `Read` otherwise (`test-home-adjustments`).

## Constraints

- No Node build for the public shell. Thumbnails and the portrait script stay in the theme CSS and the inline head script.
- A card draws a thumbnail only when the listing field is present (`renderPosterMedia` returns nothing for an empty URL).
- The portrait preload is one image, the one the page will show (`PLT-AC-126`, `PLT-AC-132`).
- `PLT-AC-98` exact offsets and the token-only band size in `PLT-AC-70` are superseded by `PLT-AC-136`. The hero-to-band gap in `PLT-AC-99` stays about 4pt (5.0–5.7px).
- The "first pool entry, no second draw" clause of `PLT-AC-126` is superseded by `PLT-AC-138`. The no-fade rule in `PLT-AC-126` stands.
- `PLT-AC-88` still forbids the specimen card and the icon strip. `PLT-AC-134` adds a thumbnail inside the named link on desktop only.

## Design notes

Desktop project cards already are the link. The renderer prepends `renderPosterMedia` when `front_matter.thumbnail` is non-empty, resolved with `buildUrl`, and passes `thumbnail_srcset` through when the listing index has it. Below 1024px `.home-project-link > .ledger-poster` is `display: none`. From 1024px the frame is 16:9, the image is `object-fit: cover`, and a card that has a poster drops its padding so the frame sits on the card's top edge. Hover and focus scale the image by `1.04` over `--motion-duration-slow`, the same zoom as `.home-draft-card`. `prefers-reduced-motion: reduce` clears that transition, as it does for the draft cards.

Grayscale defaults live on `:root` in `assets/css/ledger/home.css`. `pandorga.home.project_thumbnails` overrides them the same way `hero_overlay` overrides the hero custom properties.

The Projects flush gap comes from the `min-width: 1024px` portfolio overrides: `margin-bottom: 0` on `.ledger-section-banner` (the shared banner uses `var(--space-xl)`), `padding-block: var(--space-2xl)` (other bands use `var(--space-3xl)` from 768px), and `max-width: 100%` on `.home-section-note` (other bands use the reading measure). Removing those three overrides is the unification. `padding-top: var(--space-lg)` stays so the accent bar clearance matches the writing bands.

`HomeShell.choose_portrait` returns the pinned entry when `hero_portrait` matches, and nil otherwise, so the document does not bake the first file. The head script's existing `choosePortrait` draws when the pool is inline, stores the choice, and injects the preload. The hero image script then calls `__pandorgaApplyHero`. A remote pool with no inline list still fetches `pages/home/portraits.json` first (`PLT-AC-132`).

`homeReadLabel` maps the band's `data-home-language` to the `read` row in `_data/translations.yml` (`enus`, `ptbr`, `frfr`, `eses`). `renderDraftCard`, `renderFeatured`, and the article `renderArchiveCard` call all use it. The articles index layout is unchanged.
