# Tradskuy — Impeccable Visual Handoff

## 1. Product context for design work

Tradskuy is a private trading journal used to inspect MT5 account performance, review a daily calendar, inspect position-level executions, write journal notes, and request evidence-based AI reviews.

The core user is an active trader who needs a fast operational interface, not a marketing site. They need to scan financial values, find a position, understand its execution history, and record why they took it.

The product name is **Tradskuy**. Do not rename it or present it as “AI Trading Journal”. AI Insights is one section of the application.

## 2. User's visual reference

<https://impeccable.style/gallery/view/3187456a00138c49/>

The reference was not retrievable through the research browser used to prepare this handoff. A human or coding agent with normal browser access must inspect the page and capture its rendered view before declaring the style matched. Do not substitute a generic dark dashboard or invent its tokens.

## 3. Suggested Impeccable workflow

If Impeccable is installed in the coding environment:

1. Run `/impeccable init` and use this document plus `PRODUCT_REQUIREMENTS.md` as product context.
2. Open the supplied gallery reference and capture its actual visual rules.
3. Run `/impeccable document` after a first representative UI implementation to record the approved colors, typography, spacing, and component conventions in `DESIGN.md`.
4. Build the Dashboard and Trades screens first; these reveal whether the visual system handles metrics and dense tables well.
5. Use `/impeccable audit` or `/impeccable polish` on those implemented screens before extending the style to other routes.
6. Re-run the visual audit after major layout changes.

If the tool is not installed, perform the same work manually. Impeccable is optional; the verified design system is not.

## 4. Screenshot capture protocol

Capture:

- reference desktop: 1440 × 1000 (or closest available viewport);
- reference mobile: 390 × 844 (if responsive);
- Tradskuy Dashboard at matching dimensions;
- Tradskuy Trades at matching dimensions;
- Tradskuy Calendar at matching dimensions.

Compare:

- page background and surface contrast;
- typeface and typographic scale;
- content width and alignment;
- density and whitespace;
- borders, radii, and shadows;
- navigation treatment;
- button/input states;
- table row height and separators;
- selected/active states;
- responsive transformation.

Keep the screenshots in the project review artifacts, not in the Markdown-only documentation archive unless the product owner asks for them.

## 5. Product-specific adaptations

Even if the reference contains charts, Tradskuy's current MVP scope does not. Do not implement an equity curve, sparkline, or chart library. Preserve the reference's visual character through typography, layout, data tables, calendar styling, and interaction details instead.

The Dashboard must prioritize:

- Net PnL;
- Win Rate;
- Total Trades;
- Profit Factor;
- Balance, Equity, Floating PnL;
- Recent Trades;
- Sync status.

## 6. Required output from the design pass

- `DESIGN.md` with actual measured tokens and rules;
- one desktop and one mobile screenshot per representative page;
- notes describing intentional deviations from the reference;
- confirmation that no charts or chart dependencies were introduced;
- product owner review before completing all six destinations.
