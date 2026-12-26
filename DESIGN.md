# Tradskuy — Implemented Design

Design direction: a hand-stitched bedtime storybook rendered on dark indigo fabric, adapted from the Otterly reference to an operational trading journal. Full reference measurements are in `design/DESIGN-SYSTEM.md`, `design/COLOR-PALETTE.md`, and `design/TYPOGRAPHY.md`.

## Tokens (implemented in `src/styles/index.css`)

- Background: `--navy #0f1a3c` with `public/assets/fabric-weave.webp` (640px repeat) and a fixed warm/radial darkening overlay; `--navy-deep #0a1230` for header/navigation.
- Text: `--thread #efe7d6` primary, `--thread-2 #c7cbe0` secondary; `--ink #2a2733` / `--ink-2 #5b5666` on cream paper surfaces; `--cream #f6efe0`, `--cream-2 #e9dfc9`.
- Accent: `--gold #f2c14e` for primary actions, focus rings, selection; `--gold-deep #d9a531`.
- Patch palette: `--teal #17655a`, `--plum #5a3d78`, `--rust #a84b33`, `--mustard #d9a441`, `--sky #3a659e`, `--rose #954559`, plus `--navy-patch #1a2a58`.
- Semantic finance colors: `--profit #9ad9b9`, `--loss #f3a28d`, `--flat #c7cbe0`; status meaning is always also shown as text.
- Fonts: Fredoka display/UI (`--font-display`), Atkinson Hyperlegible body (`--font-body`), Literata editorial/journal/serif (`--font-serif`), bundled locally in `public/fonts`.

## Components and treatments

- Fabric patches (`.patch`, colored modifiers) with 14px radius, dashed running-stitch inset border, soft-light weave overlay.
- Seam dividers (`.seam`, repeating dashed thread) separate major regions.
- Primary buttons use gold with navy text; focus-visible uses a dashed gold ring; reduced-motion disables transitions.
- Cream paper surfaces are reserved for reading/writing material (journal fields, notes).
- Shared UI states in `src/components/ui.tsx`: Alert, PageHeader, LoadingBlock, ErrorBlock, EmptyState, StatCard, PnlValue, StatusPill, JournalPill.
- Navigation: desktop sidebar and mobile header/bottom bar; skip link to main content; six destinations: Dashboard, Calendar, Trades, AI Insights, Settings, plus Trade Detail from Trades.
- Data-display conventions: tabs/inputs/selects styled to match; tables scroll within containers on narrow screens; monetary values use consistent decimal formatting; no color-only status.

## Layout and responsiveness

- Fluid max-width content container; mobile-first stacking; verified layout breakpoints target 360, 390, 768, 1280, and 1440px widths.
- Calendar uses a Monday-first WITA month grid; day cells remain tappable at mobile widths.
- Forms stack on mobile and become inline/row on wider screens; account/token flows keep destructive or rotation actions explicit.
- No chart library, chart, sparkline, or equity curve is included.

## Intentional deviations from the Otterly reference

- Reference is a single-page marketing site for a children's reading app; Tradskuy is a six-destination authenticated tool, so the quilt/patch aesthetic is applied to an app shell, forms, tables, calendar, and admin settings rather than editorial sections.
- Reference has no alerts, validation states, loading skeletons, disabled controls, or tables; Tradskuy defines accessible operational states using the same palette and stitch motifs.
- Finance semantic colors (`profit`, `loss`, `flat`) are additions required for trading data; each is paired with text/sign.
- Dummy content is replaced by real data screens with explicit empty/error/loading states.
- Reference placeholder links and marketing interactions are not reproduced.

## Outstanding visual QA

- Reference screenshots exist under `design/screenshots/reference`.
- Local screenshots at the required viewports and `design/screenshots/local` captures have not been produced in this environment.
- Product-owner visual acceptance (Phase 0B) remains pending; no claim is made that the visual system is approved.
