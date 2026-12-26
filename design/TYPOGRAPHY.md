# Typography

All families, weights, sizes, line heights and letter spacings below are **Verified** from the live browser (`getComputedStyle` at 1440 × 900 and 390 × 844) and from the exhibit’s delivered CSS/font CSS. Estimates are marked explicitly.

## 1. Typeface families

| Role | Family | Token | Fallback stack | Weights requested by reference | Source / files | Status |
|---|---|---|---|---|---|---|
| Display / headings / UI buttons / book-spine labels | **Fredoka** | `--display` | `"Fredoka", system-ui, sans-serif` | 400, 500, 600, 700 | Google Fonts CSS delivered through `/gfonts/css2`; Latin file `public/fonts/font-08.woff2` (single variable file reused by all four `@font-face` weights), plus Latin-ext `font-06` and Hebrew `font-07` | Verified |
| Body / reading-UI / captions / nav | **Atkinson Hyperlegible** | `--text` | `"Atkinson Hyperlegible", system-ui, sans-serif` | 400 normal, 400 italic, 700 normal | `/gfonts/css2`; Latin files `font-00.woff2` (400), `font-03.woff2` (400 italic), `font-04.woff2` (700) | Verified |
| Book passages, running heads, letter and spine-adjacent editorial copy | **Literata** | `--book` | `"Literata", Georgia, serif` | 400 normal, 600 normal, 400 italic | `/gfonts/css2?family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;1,7..72,400`; Latin files `font-11.woff2` (400/600 variable normal), `font-17.woff2` (400 italic) | Verified |

- **Only WOFF2** files are used (23 total, covering Latin, Latin-ext, Greek, Cyrillic, Hebrew, Vietnamese subsets as delivered by Google Fonts CSS). No local TTF/OTF/WOFF fallbacks are declared.
- **Font display:** `swap` on every `@font-face`.
- **Font preload:** none (`Unavailable`). Fonts are loaded by the stylesheet link `/fonts/site-fonts.css` in the host page; the exhibit uses `/gfonts/css2?...`.
- **Variation settings:** `.passage` sets `font-variation-settings: "opsz" 14`. Literata’s italic and normal files are separate `@font-face` declarations.
- **No substitutions:** all three original families are bundled locally. Falling back to generic sans/serif would change metrics (especially Hero wrapping and quilt page height), so the local implementation loads the delivered WOFF2 files.

### Faces actually loaded in the browser at inspection

At 1440 × 900, `document.fonts` reported `status: "loaded"` for all seven used faces:

```
Atkinson Hyperlegible 400 normal
Atkinson Hyperlegible 400 italic
Atkinson Hyperlegible 700 normal
Fredoka 500 normal
Fredoka 600 normal
Literata 400 normal
Literata 400 italic
```

Literata 600 normal is declared and used by `.running b` in the stylesheet (font-weight 600), but the browser’s deduplicated loaded list reported the 400 face file (same variable file `font-11.woff2` covers both). `document.fonts.status` was `"loaded"` before capture.

### Licensing

The exhibit does not state font licences. Fredoka, Atkinson Hyperlegible and Literata are distributed by Google Fonts, but no licence text ships with the reference; treat the bundled files as reference assets and confirm licence terms before redistribution. Status: **Unavailable in reference**.

---

## 2. Global typographic rules (Verified)

```css
body {
  font-family: var(--text);
  font-size: 1.0625rem;   /* 17px */
  line-height: 1.55;      /* 26.35px */
}
h1, h2, h3 {
  font-family: var(--display);
  font-weight: 600;
  line-height: 1.08;
  margin: 0;
  text-wrap: balance;
  letter-spacing: -.01em;
}
p { margin: 0; }
img { display: block; max-width: 100%; height: auto; }
a { color: inherit; }
input, button, textarea { caret-color: var(--gold); font: inherit; }
```

- No uppercase / title-case transformation is applied anywhere. `.sheet .h` explicitly sets `text-transform: none`.
- Default text alignment: left. Centred only for `.hero-note`, `.close-cta` (inherited by children), and `.close-cta .actions`.
- `text-wrap: balance` is applied to H1/H2/H3 and `.stance .big`. `.book .title` uses `text-wrap: nowrap`; `.hero h1 em` uses `white-space: nowrap` to keep “the hard words” on one line.
- Underlines:
  - `.hard`: `text-decoration: underline dashed var(--sky); text-decoration-thickness: 2px; text-underline-offset: .16em; text-decoration-skip-ink: none`.
  - `.hard.thin`: 1px dashed `rgba(58,101,158,.7)`; `.hard.known`: transparent decoration.
  - `.demo-word`, `.fade-demo .s1`: same dashed underline at 2px; `.s2`: 1px + opacity .85; `.s3`: no underline, opacity .75.
  - `.sheet .words span.done`: `line-through` at `rgba(42,39,51,.35)`, opacity .75.
  - Footer links: no underline at rest; hover `underline dashed`, `text-underline-offset: .3em`.
  - Nav/brand/tag links: no underline.
- Selection: `background: var(--gold); color: var(--navy)`.

---

## 3. Complete typography scale

`—` means not set / not applicable. Computed sizes are in CSS px at the named viewport. Line heights without a unit in the source are computed px.

| Token / role | Family | Weight | Size (source) | 1440px | 1280px | 768px | 390px / 360px | Line height | Letter spacing | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Hero H1 | Fredoka | 600 | `clamp(2.5rem, 1.2rem + 3.4vw, 4.375rem)` | 68.16px | 62.72px | 45.312px | 40px / 40px | 1.02 (69.52 / 63.97 / 46.22 / 40.8px) | −0.01em (−0.68px @1440) | Max-width = column 510.2px. `em` is normal style, gold, nowrap, 3px dashed underline at `bottom:-.06em`. |
| Section H2 | Fredoka | 600 | `clamp(2rem, 1.4rem + 2.2vw, 3.25rem)` | 52px | 50.56px | 39.30px | 32px / 32px | 1.08 (56.16 / 54.6 / 42.44 / 34.56px) | −0.01em (−0.52px @1440) | Wraps inside `.section-head` max-width 38em. |
| Closing CTA H2 | Fredoka | 600 | `clamp(2.25rem, 1.5rem + 3vw, 4rem)` | 64px | 62.4px | 47.04px | 36px / 36px | 1.08 (69.12 / 67.39 / 50.80 / 38.88px) | −0.01em (−0.64px @1440) | Overrides section H2 inside `.close-cta`. |
| Stance statement `.big` | Fredoka | 500 (strong 600) | `clamp(1.5rem, 1.1rem + 1.5vw, 2.375rem)` | 38px | 36.8px | 29.12px | 24px / 24px | 1.25 (47.5 / 46 / 36.4 / 30px) | normal | `text-wrap: balance`; `strong` is gold 600. |
| Step H3 | Fredoka | 600 | `1.75rem` | 28px | 28px | 28px | 28px | 1.08 (30.24px) | −0.01em (−0.28px) | Overrides global `h3 { font-size:1.5rem; font-weight:500 }` (the global rule itself is not used by another heading). |
| Brand wordmark | Fredoka | 600 | `1.65rem` | 26.4px | 26.4px | 26.4px | 26.4px | inherited 1.55 (40.92px) | .005em (0.132px) | Sits beside 46px mark; span line-height depends on children. |
| Brand subtitle | Atkinson Hyperlegible | 400 | `.8125rem` | 13px | 13px | hidden | hidden | 1.3 (16.9px) | normal | `--thread-2`; hidden ≤860px. |
| Lede `.lede` | Atkinson Hyperlegible | 400 | `clamp(1.125rem, 1rem + .45vw, 1.3125rem)` | 21px | 21px | 19.456px | 18px / 18px | 1.6 (33.6 / 33.6 / 31.13 / 28.8px) | normal | Max-width 32em; secondary colour in section heads; hero lede inherits thread primary. |
| Body regular | Atkinson Hyperlegible | 400 | `1.0625rem` | 17px | 17px | 17px | 17px / 17px | 1.55 (26.35px) | normal | Base `body` size. |
| Step paragraph | Atkinson Hyperlegible | 400 | `1rem` | 16px | 16px | 16px | 16px / 16px | 1.55 (24.8px) | normal | `.step p`. |
| FAQ question | Fredoka | 500 | `1.25rem` | 20px | 20px | 20px | 20px / 20px | inherited 1.55 (31px) | normal | `<summary>`; plus icon 20px gold; rotates 45° when open. |
| FAQ answer | Atkinson Hyperlegible | 400 | inherits 17px | 17px | 17px | 17px | 17px / 17px | 1.6 (27.2px) | normal | `.faq .a`; max-width 38em; `b` uses `--thread` and default bold 700. |
| Body small / facts / legend / footer | Atkinson Hyperlegible | 400 (nav 700) | `.9375rem` | 15px | 15px | 15px | 15px / 15px | 1.55 (23.25px) | normal | `.facts`, `.legend`, `.reader .who span`, `.shelf-note`, footer, `.meaning .hear` (Fredoka 600), `.tag.small` (Fredoka 600). |
| Caption / hero note / `.running` / sheet meta | Atkinson 400; Literata italic 400 for `.running` and `.sheet .sig` | 400 | `.875rem` | 14px | 14px | 14px | 14px / 14px | 1.55 (21.7px) | normal | `.hero-note`, `.running`, `.sheet .h` (Atkinson 400, `.h b` 700 ink), `.compare-page .count`. |
| Micro / chapter subtitle / page footer / kept message / brand small | Atkinson Hyperlegible | 400 | `.8125rem` | 13px | 13px | 13px | 13px / 13px | 1.55 inherited (20.15px) except brand small 1.3 | normal | `.chapter .ch small`, `.page .foot`, `.meaning .kept`. `.page .foot b` and `.compare-page .count b` are 700 ink. |
| Nav links | Atkinson Hyperlegible | 700 | `.9375rem` | 15px | 15px | hidden | hidden | inherited 1.55 (23.25px) | normal | Padding `.4rem .1rem`; `--thread-2` → hover `--thread`. |
| Primary tag button | Fredoka | 600 | `1.0625rem` | 17px | 17px | 17px | 17px / 17px | 1 (17px) | .01em (0.17px) | Padding `.85em 1.35em`; gap `.6em`; icon `1.15em`. |
| Small tag button / popover “Hear it” | Fredoka | 600 | `.9375rem` | 15px | 15px | 15px | 15px / 15px | 1 (15px) | .01em (0.15px) | `.tag.small` padding `.6em 1em`; “Hear it” padding `.5em .8em`. |
| Reader name | Fredoka | 600 | `1.25rem` | 20px | 20px | 20px | 20px / 20px | 1.3 (26px) | normal | `.reader .who` LH 1.3; description Atkinson 15px at LH 1.3. |
| Reader monogram `.avatar` | Fredoka | 600 | `1.25rem` | 20px | 20px | 20px | 20px / 20px | inherited 1.55 (31px) | normal | 48px circle, white-space normal. |
| Reader pick legend | Atkinson Hyperlegible | 700 | `.9375rem` | 15px | 15px | 15px | 15px / 15px | inherited 1.55 (23.25px) | normal | `--thread-2`; margin-bottom .5rem. |
| Book spine title | Fredoka | 600 | `clamp(.95rem, .8rem + .4vw, 1.2rem)` | 18.56px | 17.92px | 15.872px | 15.2px / 15.2px | 1.3 | .01em | `writing-mode: vertical-rl; transform: rotate(180deg)`. Subtitle `small` Atkinson 700 at .8em (≈14.85px @1440). |
| Open-page running head | Literata | 400 italic (b = 600 normal) | `.875rem` | 14px | 14px | 14px | 14px / 14px | inherited 1.55 (21.7px) | normal | `--ink-2`; flex row, space-between, gap 1rem. |
| Book passage | Literata | 400 | `clamp(1.0625rem, .95rem + .55vw, 1.25rem)` | 20px | 20px | 19.424px | 17.35px / 17.18px | 1.62 | .002em (0.04px @1440) | `font-variation-settings: "opsz" 14`; paragraphs separated by .75em top margin. |
| Hard word button | Literata | inherited 400 | inherits passage | 20px | 20px | 19.424px | 17.35px / 17.18px | inherits 1.62 | inherits .002em | `all: unset` then font inherit; button is semantically a button. |
| Sunday note body | Literata | 400 | `clamp(1.0625rem, .98rem + .35vw, 1.1875rem)` | 19px | 19px | 18.368px | 17.045px / 17.045px | 1.6 (30.4 / 27.27px) | normal | `.sheet p + p { margin-top: .9em }`; `em` italic 400; `.sig` italic `--ink-2`. |
| Sunday note words | Atkinson Hyperlegible | 400 | `.9375rem` | 15px | 15px | 15px | 15px / 15px | inherited 1.6 (24px) | normal | Icons `.95em`; `.done` line-through + opacity .75. |
| Meaning popover word | Fredoka | 600 | `1.25rem` | 20px | 20px | 20px | 20px / 20px | inherited 1.55 (31px) | normal | Paired `span` “means” is Atkinson 400 `.875rem` `--thread-2`. |
| Meaning definition | Atkinson Hyperlegible | 400 | `1rem` | 16px | 16px | 16px | 16px / 16px | 1.45 (23.2px) | normal | `--thread`. |
| Meaning kept label | Atkinson Hyperlegible | 400 | `.8125rem` | 13px | 13px | 13px | 13px / 13px | inherited 1.55 (20.15px) | normal | `--gold`; star icon `.9em`. |
| Demo word (steps) | Literata | 400 | `1.375rem` | 22px | 22px | 22px | 22px / 22px | inherited 1.55 (34.1px) | normal | Underlined dashed 2px. |
| Buttons / form fields | — | — | — | — | — | — | — | — | — | The page has no text inputs, selects, textareas or submit buttons. Radio inputs are visually hidden and represented by `.reader` labels. |

### Heading inventory

- **H1:** one — `#h1` in hero.
- **H2:** seven — How, Two readers, Sunday note, Books, Stance, Questions, Closing CTA.
- **H3:** three — step titles only.
- **H4–H6:** none in the document. No styles are defined for them. Status: **Unavailable / not used**.
- FAQ questions use `<summary>`, not heading elements. Card titles inside the quilt use `<span>`/`<div>`, not headings.

---

## 4. Responsive typography summary

All rules below are **Verified**. Fluid sizes are clamped CSS, so they scale continuously with viewport between breakpoints; table values are measured at required viewports.

| Element | 1440 | 1280 | 768 | 390 | 360 | Constraint |
|---|---|---|---|---|---|---|
| H1 | 68.16 | 62.72 | 45.312 | 40 | 40 | `clamp(2.5rem, 1.2rem + 3.4vw, 4.375rem)` |
| H2 | 52 | 50.56 | 39.296 | 32 | 32 | `clamp(2rem, 1.4rem + 2.2vw, 3.25rem)` |
| Close CTA H2 | 64 | 62.4 | 47.04 | 36 | 36 | `clamp(2.25rem, 1.5rem + 3vw, 4rem)` |
| Stance `.big` | 38 | 36.8 | 29.12 | 24 | 24 | `clamp(1.5rem, 1.1rem + 1.5vw, 2.375rem)` |
| `.lede` | 21 | 21 | 19.456 | 18 | 18 | `clamp(1.125rem, 1rem + .45vw, 1.3125rem)` |
| Passage | 20 | 20 | 19.424 | ~17.35 | ~17.18 | `clamp(1.0625rem, .95rem + .55vw, 1.25rem)` |
| Sheet body | 19 | 19 | 18.368 | ~17.05 | ~17.05 | `clamp(1.0625rem, .98rem + .35vw, 1.1875rem)` |
| Book title | 18.56 | 17.92 | 15.872 | 15.2 | 15.2 | `clamp(.95rem, .8rem + .4vw, 1.2rem)` |
| Step H3 | 28 | 28 | 28 | 28 | 28 | fixed |
| FAQ question | 20 | 20 | 20 | 20 | 20 | fixed |
| Body / nav / button small | 17 / 15 / 15 | same | same | same | same | fixed rem values |

Hidden typography at small widths: `.brand small` (≤860px), `.nav` (≤860px). Typography sizes themselves do not otherwise switch at a breakpoint; they are fluid via `clamp()`.

---

## 5. Font files bundled

The complete delivered CSS (`public/fonts/fonts.css`) contains **23 WOFF2 files**. The Latin files actually required for this English page are:

| File | Family | Style | Weight(s) | Size | Used by |
|---|---|---|---|---|---|
| `font-00.woff2` | Atkinson Hyperlegible | normal | 400 | 11 KB | Body, ledes, captions |
| `font-03.woff2` | Atkinson Hyperlegible | italic | 400 | 12 KB | Declared (no visible italic Atkinson text in default content) |
| `font-04.woff2` | Atkinson Hyperlegible | normal | 700 | 12 KB | Nav, bold inline labels, `.h b`, book subtitle |
| `font-08.woff2` | Fredoka | normal | 400 / 500 / 600 / 700 (one variable file) | 30 KB | All display headings, buttons, brand, avatars, FAQ questions |
| `font-11.woff2` | Literata | normal | 400 / 600 (variable) | 84 KB | Passages, book text, running heads; 600 for bold running title |
| `font-17.woff2` | Literata | italic | 400 | 47 KB | Running headers, sheet signature, emphasized note text |

Remaining files (`font-01`, `02`, `05`, `06`, `07`, `09`, `10`, `12`–`16`, `18`–`22`) are non-Latin unicode-range subsets. They are retained for full parity but are not requested for the visible English page. Sizes are from the downloaded files in `public/fonts/`; unicode ranges are declared in `fonts.css` and are unchanged from the reference.

Loading strategy in the local build: single `<link rel="stylesheet" href="/fonts/fonts.css">` in `index.html`; local files at `/fonts/font-XX.woff2`; no external Google Fonts request at runtime.

---

## 6. Unavailable typography information

- Exact optical-size axis range of the bundled Literata file beyond the CSS request (`7..72`) was not inspected; the page explicitly sets `"opsz" 14` on passages. Status: **Unavailable / not needed for fidelity**.
- Font licences: not present in reference. Status: **Unavailable in reference**.
- Native UA styles for H4–H6: not used and not verified because no such elements exist. Status: **Unavailable**.
- Rendering differences across operating systems/browsers due to font rasterisation: **Estimated** to be minimal because WOFF2 files are served locally and loaded before capture; not measured cross-browser.
