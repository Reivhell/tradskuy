# Otterly — Design System Specification

> Reverse-engineered from the live Impeccable gallery exhibit **“Children’s reading”** (Otterly).
> This document is the entry point for the extracted system. Every value marked **Verified** was read from the live browser (computed styles, DOM, network source) or from the delivered CSS/JS of the actual exhibit. Values that could not be verified are explicitly marked **Unavailable**.

---

## 1. Reference and inspection scope

| Item | Value | Status |
|---|---|---|
| Gallery URL supplied by client | `https://impeccable.style/gallery/view/3187456a00138c49/` | Verified |
| Gallery document title | `Children’s reading · Impeccable gallery` | Verified |
| Actual website preview (iframe `src`) | `https://impeccable.style/gallery/examples/3187456a00138c49/index.html` | Verified |
| Website document title | `Otterly — Real chapter books for kids 6 to 9, with help on the hard words` | Verified |
| Site type | Single-page marketing site for **Otterly**, an iPad reading app for children aged 6–9 | Verified |
| Gallery chrome | 48px header + notice area above a 1440 × 814px preview viewport at desktop; preview is sandboxed (`allow-scripts`) | Verified at 1440 × 900 |
| Stylesheet origin | Inline `<style>` in the exhibit document (design tokens + all component/section CSS) | Verified from delivered source |
| Script origin | Inline vanilla JS at the end of the exhibit document | Verified from delivered source |
| Font origin | `/gfonts/css2?family=Fredoka…&family=Atkinson+Hyperlegible…&family=Literata…` (Google Fonts CSS delivered through the same origin) | Verified |
| Raster assets | `assets/otter-patch.webp`, `assets/reading-patch.webp`, `assets/books-patch.webp`, `assets/fabric-weave.webp` | Verified |

### Important access / tooling note

The task requested Playwright MCP as the primary inspection tool. The configured Playwright MCP server failed to start with:

```
Chromium distribution 'chrome' is not found at /opt/google/chrome/chrome
Run "bunx playwright install chrome"
```

The live site was still fully accessible, so inspection continued with the installed **agent-browser 0.43.0** CLI driving bundled Chromium 157 through the same Playwright browser engine. It was used for navigation, viewport resizing, JavaScript evaluation, click/keyboard interaction and screenshots. No Chromium binary was installed into `/opt/google/chrome`, so the MCP server itself was not repaired. Screenshots at all five required viewports and computed-style extraction are from the real rendered exhibit, not from the gallery thumbnail.

### Accessible pages and routes

The exhibit is a **single page**. There are no additional internal pages to inspect. All interactive links either:

- scroll to an in-page anchor (`#how`, `#readers`, `#parents`, `#books`, `#questions`, `#download`); or
- are deliberate placeholders: App Store links carry `title="App Store link to be added"` and resolve to `#` or `#download`; footer links (`Privacy`, `Support`, `Press`) resolve to `#`.

No working App Store URL, privacy page, support page or press page exists in the reference. These are marked **Unavailable** and were not invented.

---

## 2. Verification legend

| Marker | Meaning |
|---|---|
| **Verified** | Measured in the live browser and/or read directly from delivered CSS/JS/HTML. |
| **Estimated** | Inferred from surrounding verified values; no direct measurement. Used sparingly. |
| **Unavailable** | Not present, not observable, or intentionally disabled in the exhibit. |
| **Reference quirk** | Behaviour or rendering that is reproduced for fidelity even though it looks unintended. |

---

## 3. Visual direction and design philosophy

**Verified direction: a hand-stitched bedtime storybook rendered on dark indigo fabric.**

The site does not use a conventional SaaS layout. It borrows its visual grammar from a **quilt / embroidery sampler**:

- A dark navy woven-fabric ground with a repeating soft diamond weave texture (`fabric-weave.webp`, 640px body tile, 420px patch tile, 380px book tile) and a fixed radial/linear darkening overlay.
- Warm cream “thread” (`#efe7d6`) type instead of pure white.
- Every card is a **fabric patch**: saturated craft colours (teal, plum, rust, mustard, sky, rose), 14px rounded corners, a 2px **dashed running-stitch** inset border and a soft-light weave overlay.
- A recurring **seam divider** (2px repeating dash: 9px thread, 7px transparent at 60% opacity).
- Two type voices collide intentionally: rounded, friendly **Fredoka** for display/UI and **Atkinson Hyperlegible** for reading clarity, with literary **Literata** serif inside the sample book pages so that the “book” feels distinct from the app shell.
- Gold (`#f2c14e`) is reserved for primary action, highlighted phrase, stars, focus ring and the hand-worked accents.

The philosophy maps to the product copy: *“A bookshop, not an arcade.”* The layout uses calm, generous breathing room, warm editorial copy and handmade tactility rather than gamified badges, bright gradients or glassmorphism.

### Primary visual focus

1. **Hero H1** — “Real chapter books. Help with *the hard words*, right when they need it.” The phrase *the hard words* is gold with a dashed stitched underline. It is the single largest element above the fold.
2. **The quilt demo** — a 3-column patchwork with a cream open book page occupying 2 columns × 2 rows. It demonstrates the product’s core interaction (tap a hard word) above the fold.
3. **Primary gold CTA** — “Download on the App Store”.

### How hierarchy guides attention

- **Above the fold (1440 × 900)**: header → H1 (left) + quilt (right) → lede → gold CTA → supporting quiet CTA → three trust facts → caption.
- **First scroll**: seam divider → “How a hard word gets easier.” → three equal coloured step patches (teal → plum → rust). Colour progression signals three stages, reading left to right.
- **Mid page**: alternating two-column rhythm — reader selector (left) / cream page (right); cream Sunday note (left) / embroidered illustration (right); illustration (left) / vertical book spines (right). This alternation prevents a repetitive card grid.
- **Late page**: “A bookshop, not an arcade.” statement (left) + four stacked “No …” patches (right); then low-density FAQ accordion; then a centred closing CTA with the otter mascot.
- **Colour hierarchy**: saturated patches are only used where content is a distinct unit (steps, reader choice, values, books). Body copy sits directly on the navy fabric. Cream surfaces are reserved for reading material (book page, Sunday note).

---

## 4. Information architecture and section ordering

Verified DOM order in `<main>` (desktop 1440 × 900, top offset / height in CSS px):

| # | Section / landmark | Anchor | Top | Height | Primary surface | Purpose |
|---|---|---|---|---|---|---|
| 0 | Sticky header `header.top` | — | 0 | 77 | `#0a1230` solid + stitched bottom edge | Brand, section nav, Download shortcut |
| 1 | Hero `section.hero` | — | 77 | 814 | Fabric + hero sky sparkle SVG + quilt | Promise, lede, CTAs, facts, interactive sample book |
| — | Seam divider `.wrap > hr.seam` | — | 891 | 2 | Transparent repeating dashes | Visual pause |
| 2 | How it works `#how` | `#how` | 893 | 860 | Fabric | Three-step explanation in teal/plum/rust patches |
| 3 | Two readers `#readers` | `#readers` | 1753 | 811 | Fabric + rose/mustard options + cream page | Interactive comparison of adaptive help |
| — | Seam divider | — | 2564 | 2 | Transparent dashes | Pause |
| 4 | For parents `#parents` | `#parents` | 2566 | 951 | Fabric + cream pinned sheet + illustration | Explain the weekly Sunday note |
| 5 | Books `#books` | `#books` | 3517 | 887 | Fabric + illustration + six stitched book spines | “Books first” shelf |
| — | Seam divider | — | 4404 | 2 | Transparent dashes | Pause |
| 6 | Stance `section.stance` | — | 4406 | 554 | Fabric + four small patches | “A bookshop, not an arcade.” values |
| 7 | FAQ `#questions` | `#questions` | 4960 | 747 | Fabric, native `<details>` rows | Six parent questions |
| 8 | Closing CTA `section.close-cta#download` | `#download` | 5707 | 657 | Fabric | Mascot, headline, App Store CTA, note |
| 9 | Footer `footer` | — | 6364 | 103 | Fabric | Copyright + three placeholder links |

Total document height at 1440 × 900: **6467px** (Verified). See `SPACING-AND-LAYOUT.md` for all viewport heights.

### Section-level hierarchy inside each block

- Section headings use a repeated **SectionHead**: H2 → 1rem top margin → `.lede` (max-width 32em, secondary thread colour). `.section-head` max-width 38em, left aligned.
- Content block beneath section head typically starts **3rem (48px)** lower (`margin-top: 3rem` on `.steps`, `.readers`, `.note-grid`, `.shelf-wrap`; FAQ `.faq` uses `2.5rem = 40px`).
- Section padding is fluid: `clamp(3.5rem, 8vw, 7.5rem)` top/bottom (56–120px). At 1440 this resolves to 115.2px.

---

## 5. Layout composition

| Pattern | Where | Desktop 1440 | Mobile 390 |
|---|---|---|---|
| Centered max-width container `.wrap` | Everywhere | `min(1180px, 100% − 2 × clamp(20px, 4vw, 56px))` → **1180px**, 130px side margins | **350px**, 20px side margins |
| Asymmetric 2-col | Hero | `5fr 6fr`, gap `clamp(2rem,4vw,4rem)` = 57.6px → 510.2 / 612.2px | 1 col, gap 32px |
| 3-col patch strip | Steps | `repeat(3, 1fr)`, gap 14px → 384px each | 1 col, gap 14px |
| Asymmetric 2-col | Readers | `5fr 7fr`, gap 57.6px → 467.7 / 654.7px | 1 col, gap 32px |
| Asymmetric 2-col | Sunday note | `6fr 5fr`, gap 57.6px → 612.2 / 510.2px | 1 col, gap 32px; illustration reordered first |
| Asymmetric 2-col | Shelf | `3fr 9fr`, gap 43.2px → 284.2 / 852.6px | 1 col, gap 24px; illustration centred at 220px |
| Asymmetric 2-col | Stance | `7fr 5fr`, gap 57.6px → 654.7 / 467.7px | 1 col, gap 32px |
| Text-only | FAQ | max-width 56em → **952px** (computed) | Full container width 350px |

All content inside `.wrap` is centred with `margin-inline: auto`. Text blocks are left aligned except the closing CTA, hero note and footer alignment behaviours. The closing CTA centres all children.

---

## 6. Whitespace, density and balance

- **High breathing room, low-to-medium density.** There are no dense dashboards, tables, sidebars or multi-column text walls. Reading measure is deliberately constrained: `.lede` max-width 32em, `.section-head` 38em, FAQ answers max-width 38em, FAQ container 56em.
- **Vertical rhythm**: section padding 56–120px; major content offsets 40–48px; card internal padding 22–36px (dish: `.step` clamp 22→34px, `.compare-page` 22→36px, `.sheet` 26→44px, `.page` 18–34px).
- **Small gaps** cluster on a 2px base: 8, 10, 12, 14, 16px. Text-to-icon gaps are relative `em` values (0.35–0.6em).
- **Balance**: hero left column is text-heavy and taller than the mosaic; the quilt is roughly 612 × 597px and vertically centred. Two-column blocks alternate cream/dark and image/card sides. Every section occupies a distinct horizontal band separated by 115px of fabric so no two patches visually collide.
- **Consistency**: identical patch construction, dashed stitch inset, radius, weave overlay and typography recur across all sections. New colours are not introduced per section except the fixed seven-colour patch palette.

---

## 7. Design principles used in implementation

1. **Use the actual assets and fonts** delivered by the reference (4 WebP files, 23 WOFF2 files including the three families’ full unicode subsets).
2. **Tokens first**: every colour, font stack, radius, stitch width, easing and key spacing value is centralised as a CSS custom property; components reference tokens rather than raw literals.
3. **Semantic HTML first**: `header`, `nav`, `main`, `section`, `article`, `fieldset`, `legend`, `details/summary`, `footer`, real buttons and labels.
4. **Reproduce verified behaviour only**: tap-a-word meaning popover, star stitching, reader comparison, FAQ accordion, smooth anchor scroll, sticky header. No invented carousels, menus, loaders or form validation.
5. **Reproduce reference quirks** where visible: six-book row at small widths hides rose + sky; at desktop the vertical spine titles of long books can extend below the 280px shelf box because the text is not clamped (documented in `COMPONENT-INVENTORY.md`); the count copy reads “1 words kept this chapter” after the first tap; the hero caption and footer placeholder links behave as in the reference.
6. **Accessibility preserved**: landmark structure, `aria-label`s, focus-visible rings, `aria-expanded`, dialog semantics, live regions, native radio and `<details>` keyboard support, `prefers-reduced-motion`, good verified contrast ratios (see `COLOR-PALETTE.md`).

---

## 8. Documentation map

| File | Contents |
|---|---|
| `DESIGN-SYSTEM.md` | This overview, scope, philosophy, hierarchy, layout rhythm |
| `COLOR-PALETTE.md` | Full colour table, alpha/gradients, contrast matrix, semantic mapping |
| `TYPOGRAPHY.md` | Font loading, files, complete scale, responsive type table |
| `SPACING-AND-LAYOUT.md` | Spacing scale, container, grids, dimensions, breakpoints, viewport metrics |
| `COMPONENT-INVENTORY.md` | Every reusable component, variants, states, relationship map |
| `INTERACTION-SPECIFICATION.md` | Verified behaviours, state changes, motion, keyboard, ARIA |
| `RESPONSIVE-SPECIFICATION.md` | Breakpoint rules and measured layout at all five viewports |
| `ASSET-INVENTORY.md` | Images, fonts, inline SVGs and usage |
| `REFERENCE-SCREENSHOTS.md` | Index of reference captures and what each proves |
| `VISUAL-QA-REPORT.md` | Local-vs-reference screenshot comparison and fixes (created after implementation) |

---

## 9. Overall verification summary

| Area | Confidence | Note |
|---|---|---|
| Colours | High — Verified | All 17 named tokens + literals read from computed custom properties and CSS. |
| Typography | High — Verified | Families, weights, sizes, line heights, letter spacing read from computed styles at 1440 and 390. |
| Spacing/layout | High — Verified | Computed box dimensions and section offsets at 1440, 1280, 768, 390 and 360. |
| Component states | High — Verified for hover/focus/checked/open/expanded/popover via CSS + live interaction tests | Disabled/loading states do not exist → Unavailable. |
| Animations | High — Verified from keyframes/transition declarations; visual state tested for popup; timing measured from CSS | Runtime frame-by-frame measurement not performed. |
| Assets | High — Verified | Widths/heights read from browser & WebP headers; all four original images downloaded. |
| Font licensing | Unavailable | Not stated in the exhibit; files are the same Google Fonts subsets served to the reference. |
