# Color Palette

All named tokens are **Verified** from `:root` computed custom properties of the live exhibit and its delivered CSS. RGB values are the exact 8-bit channels. Alpha colours and gradients are listed separately because they are not independent named tokens in the reference.

## 1. Named colour tokens

| Token | HEX | RGB | Role / usage | Status |
|---|---|---|---|---|
| `--navy` | `#0f1a3c` | `rgb(15, 26, 60)` | Page background base; text/icon colour on gold and mustard surfaces; base colour of meaning popover; `<meta name="theme-color">`; selection foreground. | Verified |
| `--navy-deep` | `#0a1230` | `rgb(10, 18, 48)` | Sticky header background; quilt frame background; scrollbar track. | Verified |
| `--navy-patch` | `#1a2a58` | `rgb(26, 42, 88)` | Default `.patch` background when no craft-colour modifier is applied (defined fallback; every visible patch in the page also has a colour modifier). | Verified |
| `--thread` | `#efe7d6` | `rgb(239, 231, 214)` | Primary warm text on dark surfaces; default patch text; dashed seam stitches; scrollbar thumb. | Verified |
| `--thread-2` | `#c7cbe0` | `rgb(199, 203, 224)` | Secondary / muted cool text on navy: ledes, nav links, captions, footer, brand subtitle, facts, legend, FAQ answers. | Verified |
| `--gold` | `#f2c14e` | `rgb(242, 193, 78)` | Primary accent: primary buttons, H1 highlighted phrase, stars, sparkle sky decoration, selection background, global focus-visible ring, reader selected outline, FAQ plus icon, sheet pin, hero sky. | Verified |
| `--gold-deep` | `#d9a531` | `rgb(217, 165, 49)` | Deeper gold; used only for the small stars in the Sunday note word list. | Verified |
| `--teal` | `#17655a` | `rgb(23, 101, 90)` | Craft patch — Chapter 1, Step 1, Values “No cartoon host”, Book 1. | Verified |
| `--rust` | `#a84b33` | `rgb(168, 75, 51)` | Craft patch — Chapter 3, Step 3, Values “No reading levels”, Book 2. | Verified |
| `--mustard` | `#d9a441` | `rgb(217, 164, 65)` | Craft patch — Chapter 4 (current), reader option Theo; dark navy text on this surface; Book 3. | Verified |
| `--plum` | `#5a3d78` | `rgb(90, 61, 120)` | Craft patch — Chapter 2, Step 2, Values “No points or streaks”, Book 4. | Verified |
| `--sky` | `#3a659e` | `rgb(58, 101, 158)` | Craft patch — Chapter 5 (next), Values “No talking down”, Book 5; vocabulary underline + active word background; focus outline for words. | Verified |
| `--rose` | `#954559` | `rgb(149, 69, 89)` | Craft patch — reader option Maya; Book 6. | Verified |
| `--cream` | `#f6efe0` | `rgb(246, 239, 224)` | Light paper surface: open book page, compare page, cream patch modifier; foreground of active/hovered hard word. | Verified |
| `--cream-2` | `#e9dfc9` | `rgb(233, 223, 201)` | Defined in `:root` but **not referenced anywhere** in the delivered CSS or markup. Kept as a token for fidelity, flagged unused. | Verified (unused) |
| `--ink` | `#2a2733` | `rgb(42, 39, 51)` | Primary text/icon colour on cream and sheet surfaces. | Verified |
| `--ink-2` | `#5b5666` | `rgb(91, 86, 102)` | Secondary text on cream/sheet: running headers, page footer, counts, sheet meta, signature, legend-like word list. | Verified |

### Additional literal colours (visible, not `:root` tokens)

| HEX | RGB | Where | Status |
|---|---|---|---|
| `#f6cb63` | `rgb(246, 203, 99)` | Hover background for `.tag:hover` and `.meaning .hear:hover`. | Verified |
| `#fbf8f1` | `rgb(251, 248, 241)` | Sunday note paper `.sheet` background (slightly lighter/warmer than `--cream`). | Verified |
| `#5b3d2a` | `rgb(91, 61, 42)` | Wooden shelf rail gradient top. | Verified |
| `#3f2a1c` | `rgb(63, 42, 28)` | Wooden shelf rail gradient bottom. | Verified |

---

## 2. Semantic mapping

| Semantic role | Token / value | Notes |
|---|---|---|
| Page background | `--navy` + fabric texture + fixed overlay | Body background is `var(--navy) url(assets/fabric-weave.webp) center/640px repeat`. |
| Surface (header / frame) | `--navy-deep` | Sticky header and quilt container. |
| Surface (patch default) | `--navy-patch` | Base patch before colour modifier. |
| Surface (paper) | `--cream` | Open page and compare page. |
| Elevated paper surface | `#fbf8f1` | Sunday note, distinguished by drop shadow, -1° rotation and pin. |
| Overlay surface | `--navy` at 100%, dashed border | Word meaning popover; intentionally opaque so it reads over the book page. |
| Text primary (dark bg) | `--thread` | Body copy, headings, patch text. |
| Text secondary (dark bg) | `--thread-2` | Ledes, captions, nav. |
| Text muted (dark bg) | `--thread-2` | No separate tertiary token exists; opacity reductions are used on some inline spans (e.g. `.fade-demo .s2` opacity .85, `.s3` .75, `.reader .who span` .9). |
| Text primary (light bg) | `--ink` | Book passages, sheet body. |
| Text secondary (light bg) | `--ink-2` | Running headers, notes, meta. |
| Border / divider | `--thread` at 60% via repeating gradient | Seam dividers and header bottom stitch. |
| Interactive default | `--gold` / `--navy` text | Primary tag button. |
| Interactive hover | `#f6cb63` / nav `--thread` | Button brightens; nav text brightens from `--thread-2` to `--thread`. |
| Interactive active (press) | `translateY(0)` on `.tag:active` | No separate active colour is defined. Expanded hard word uses `--sky` background + `--cream` text. |
| Focus ring | `--gold`, 2px dashed, offset 4px | Global `:focus-visible`; overridden to `--sky` on `.hard`, dashed gold on quiet tag and reader radio. |
| Selection | background `--gold`, text `--navy` | `::selection`. |
| Success | — | **Unavailable.** No success token, alert, banner or form validation exists. |
| Warning | — | **Unavailable.** |
| Error | — | **Unavailable.** |
| Information | — | **Unavailable as a semantic token.** `--sky` functions as the “learning/word help” colour inside book content. |
| Disabled | — | **Unavailable.** No disabled controls, `:disabled` styles, or skeleton/loading styles exist in the reference. |

> The palette is intentionally craft-colour based, not a typical success/warning/error product palette. No success, warning, error, disabled or loading colours were invented for this reconstruction.

---

## 3. Alpha overlays, gradients, textures

All values below are **Verified** from the delivered CSS.

### Fixed body lighting overlay (`body::before`)

Two stacked layers at `z-index: -1`, fixed to viewport, no pointer events:

```css
radial-gradient(120% 80% at 50% -10%, rgba(242, 193, 78, .10), transparent 55%),
linear-gradient(180deg, rgba(15, 26, 60, .35), rgba(10, 18, 48, .55))
```

A faint warm gold glow bleeds from the top centre while the lower page settles into deeper navy.

### Repeating stitch gradients

| Use | Gradient |
|---|---|
| Seam divider `.seam` | `repeating-linear-gradient(90deg, var(--thread) 0 9px, transparent 9px 16px)`, height 2px, opacity .6 |
| Header bottom `.top::after` | `repeating-linear-gradient(90deg, rgba(239,231,214,.5) 0 9px, transparent 9px 16px)`, height 2px |
| H1 em underline | `repeating-linear-gradient(90deg, var(--gold) 0 10px, transparent 10px 17px)`, height 3px, opacity .85 |
| Nav hover underline | `repeating-linear-gradient(90deg, var(--gold) 0 6px, transparent 6px 10px)`, height 2px |
| Legend line 1 (new word) | `repeating-linear-gradient(90deg, var(--sky) 0 6px, transparent 6px 10px)`, background-size 100% 3px |
| Legend line 2 (getting there) | `repeating-linear-gradient(90deg, rgba(58,101,158,.75) 0 4px, transparent 4px 9px)`, background-size 100% 2px |
| Legend line 3 (known) | `linear-gradient(90deg, rgba(58,101,158,.25), rgba(58,101,158,.25))`, background-size 100% 1px |
| Shelf rail | `linear-gradient(180deg, #5b3d2a, #3f2a1c)` |

### Patch / paper / button translucency

| Element | Value |
|---|---|
| `.patch::after` stitch border | `rgba(239, 231, 214, .72)` |
| `.patch.mustard::after` | `rgba(15, 26, 60, .55)` |
| `.patch.cream::after` | `rgba(42, 39, 51, .35)` |
| `.patch::before` weave overlay | `mix-blend-mode: soft-light; opacity: .38` (`.patch.cream::before` opacity `.28`) |
| `.tag` default stitch | `rgba(15, 26, 60, .55)` |
| `.tag.quiet` stitch token | `rgba(239, 231, 214, .7)` (its `::after` border is hidden; token retained) |
| `.tag.quiet` default outline | `rgba(239, 231, 214, .25)` solid 2px, offset -2px |
| `.tag.quiet:hover` | `rgba(239, 231, 214, .08)` |
| `.quilt` inset edge | `inset 0 0 0 1px rgba(239, 231, 214, .08)` |
| `.quilt::before` stitch | `rgba(239, 231, 214, .35)` |
| `.hard` default underline | `var(--sky)` 2px dashed |
| `.hard:hover` | `rgba(58, 101, 158, .13)` |
| `.hard.thin` | `rgba(58, 101, 158, .7)` 1px dashed |
| `.meaning::after` | `rgba(239, 231, 214, .6)` |
| `.meaning .close:hover` | `rgba(239, 231, 214, .1)` |
| `.reader .avatar` | `rgba(239, 231, 214, .16)`; on mustard reader `rgba(15, 26, 60, .15)` |
| `.book::before` weave | opacity `.35` |
| `.book::after` stitch | `rgba(239, 231, 214, .45)`; mustard `rgba(15, 26, 60, .4)` |
| `.book.mustard::before` etc. | inherits `.book::before` |
| `.faq details` border | `rgba(239, 231, 214, .35)` |
| Scrollbar (Firefox) | `scrollbar-color: rgba(239, 231, 214, .55) var(--navy-deep)` |
| WebKit scrollbar thumb | `rgba(239, 231, 214, .45)`, 2px solid `--navy-deep` border |

### Texture overlays

- `public/assets/fabric-weave.webp` (1024 × 1024 actual file) is used three ways:
  - body background: `center / 640px repeat`;
  - `.patch::before` and `.book::before`: `center / 420px repeat` (patches) and `center / 380px repeat` (books), `soft-light`.
- Soft-light weave sits above the patch colour and below content due to `isolation: isolate` and `z-index: 1` on child content.

---

## 4. Patch colour pairings (foreground / background)

| Surface | Default foreground | Inset stitch | Notes |
|---|---|---|---|
| `.patch` / teal / rust / plum / sky / rose | `--thread` | `rgba(239,231,214,.72)` | White-warm text on saturated cool/warm patches. |
| `.patch.mustard` | `--navy` | `rgba(15,26,60,.55)` | Only patch with dark ink; stars also use navy. |
| `.patch.cream`, `.page`, `.compare-page` | `--ink` | `rgba(42,39,51,.35)` | Secondary copy `--ink-2`. |
| `.sheet` (not a `.patch`) | `--ink` | none (no dashed inset) | Pin dot gold, paper shadow. |

---

## 5. Verified contrast ratios

Computed with the WCAG 2.x relative-luminance formula from the hex tokens above. **AA** normal text = 4.5:1; **AA large** = 3:1; **AAA** = 7:1.

| Foreground | Background | Ratio | Result |
|---|---|---|---|
| `--thread` `#efe7d6` | `--navy` `#0f1a3c` | **13.84 : 1** | AAA |
| `--thread` `#efe7d6` | `--navy-deep` `#0a1230` | **14.95 : 1** | AAA |
| `--thread` `#efe7d6` | `--navy-patch` `#1a2a58` | **11.26 : 1** | AAA |
| `--thread-2` `#c7cbe0` | `--navy` `#0f1a3c` | **10.58 : 1** | AAA |
| `--thread-2` `#c7cbe0` | `--navy-deep` `#0a1230` | **11.42 : 1** | AAA |
| `--thread-2` `#c7cbe0` | `--navy-patch` `#1a2a58` | **8.61 : 1** | AAA |
| `--gold` `#f2c14e` | `--navy` `#0f1a3c` | **10.15 : 1** | AAA |
| `--navy` `#0f1a3c` | `--gold` `#f2c14e` | **10.15 : 1** | AAA (primary button) |
| `--gold` `#f2c14e` | `--navy-patch` `#1a2a58` | **8.25 : 1** | AAA |
| `--thread` `#efe7d6` | `--teal` `#17655a` | **5.61 : 1** | AA |
| `--thread` `#efe7d6` | `--rust` `#a84b33` | **4.59 : 1** | AA (closest to limit in the palette) |
| `--thread` `#efe7d6` | `--plum` `#5a3d78` | **7.19 : 1** | AAA |
| `--thread` `#efe7d6` | `--sky` `#3a659e` | **4.83 : 1** | AA |
| `--thread` `#efe7d6` | `--rose` `#954559` | **5.22 : 1** | AA |
| `--navy` `#0f1a3c` | `--mustard` `#d9a441` | **7.57 : 1** | AAA |
| `--ink` `#2a2733` | `--cream` `#f6efe0` | **12.77 : 1** | AAA |
| `--ink-2` `#5b5666` | `--cream` `#f6efe0` | **6.18 : 1** | AA |
| `--ink` `#2a2733` | sheet `#fbf8f1` | **13.78 : 1** | AAA |
| `--ink-2` `#5b5666` | sheet `#fbf8f1` | **6.67 : 1** | AA |
| `--sky` `#3a659e` | `--cream` `#f6efe0` | **5.19 : 1** | AA (underline / active word chip) |
| `--cream` `#f6efe0` | `--sky` `#3a659e` | **5.19 : 1** | AA (active word text) |
| `--gold-deep` `#d9a531` | sheet `#fbf8f1` | **2.11 : 1** | Decorative star icons only (non-text); not used for text. |

### Contrast observations

- All **text** pairings in the reference meet WCAG AA; most clear AAA. The rust patch is the tightest text pairing at 4.59:1, so it should not be darkened or have text opacity reduced below 1.
- Faded underline stages (`opacity: .85` / `.75` on demo words, thin underline at 70% alpha) are decorative/illustrative text examples inside a larger explanatory sentence; the full sentence remains readable at the base text contrast. Underline itself is a non-text indicator accompanied by legend text.
- `--gold-deep` appears only as a star glyph, not as readable text.
- Focus rings: gold on navy is 10.15:1; gold on any patch is ≥ 4.59:1 (on rust) and gold on cream is 1.47:1 — for words inside pages the focus ring is deliberately overridden to `--sky` (5.19:1 on cream) for visibility.

---

## 6. Dark / light surface combinations

| Context | Surface stack | Text | Notes |
|---|---|---|---|
| Dark site shell | `--navy` + weave + fixed overlay → content directly on fabric | `--thread`, secondary `--thread-2` | Header and footer are part of this shell (`--navy-deep` header). |
| Coloured patch | patch colour + soft-light weave + inset dashed stitch | `--thread`; mustard uses `--navy` | Patch colour always flat (no gradients). |
| Paper card | `--cream` + soft-light weave (28%) + inset dashed ink stitch | `--ink`, `--ink-2` | `.compare-page`, `.page`. |
| Pinned note | `#fbf8f1`, rotate -1°, drop shadow, gold pin | `--ink`, `--ink-2` | Not stitched like a patch; reads as paper pinned to fabric. |
| Popover | `--navy`, shadow, dashed stitch inset 5px | `--thread`, `--thread-2` | Appears directly over cream page for high contrast. |
| Primary CTA | `--gold`, hover `#f6cb63`, dashed navy stitch inset 5px | `--navy` | Shadow depth. |
| Quiet CTA | transparent over fabric, 2px translucent thread border | `--thread` | No stitch inset. |

---

## 7. Colour usage counts (source audit)

Occurrences of `var(--token)` in the delivered page (reference audit, for weighting decisions):

`gold` 19, `thread` 12, `thread-2` 12, `display` 12, `stitch-w` 14, `navy` 9, `ease` 9, `sky` 7, `ink` 6, `ink-2` 6, `text` 6, `navy-deep` 5, `book` 5, `teal`/`rust`/`mustard`/`plum`/`rose` 2 each, `cream` 2, `r` 2, `navy-patch` 1, `gold-deep` 1, `cream-2` 0.

This confirms gold, thread and navy carry the system; the craft colours are deliberate accents rather than a co-equal rainbow.
