# Tradskuy — Technical References

Research baseline: 24 December 2026. Provider documentation and plan limits can change; verify again during implementation and before launch.

## User-provided product source

- `TradeJournal AI Product Blueprint Review.pdf`, Review Draft 0.9, 24 December 2026. Used for product workflow, MT5 data entities, position reconstruction, PnL policy, WITA time handling, navigation, privacy boundary, and MVP acceptance criteria.

## User-provided visual reference

- Impeccable gallery view: https://impeccable.style/gallery/view/3187456a00138c49/
- The exact view did not load in the research environment. Its detailed visual tokens have not been extracted. See `DESIGN_SYSTEM.md` and `IMPECCABLE_HANDOFF.md`.

## Official technical documentation

### Vite

- Getting Started: https://vite.dev/guide/
- Vercel Vite deployment: https://vercel.com/docs/frameworks/frontend/vite

Vite builds optimized static assets. The current Vite getting-started documentation lists supported React TypeScript templates and Node.js requirements; Tradskuy executes Vite through Bun (`bun --bun vite`) instead of the Node.js runtime. See Bun's Vite guide: https://bun.sh/guides/ecosystem/vite

### Bun

- Runtime and package manager: https://bun.sh/docs
- Migrate from npm install: https://bun.sh/docs/guides/install/from-npm-install-to-bun-install
- Test runner and Vitest compatibility: https://bun.sh/docs/cli/test

Tradskuy locks dependencies with `bun.lock` and runs package scripts with Bun 1.3.x. Tests use Vitest under the Bun runtime with `happy-dom`; `jsdom` is not compatible with Bun's `undici` shim at the pinned versions.

### Tailwind CSS

- Install Tailwind CSS with Vite: https://tailwindcss.com/docs/installation/using-vite

The official setup uses `tailwindcss` and `@tailwindcss/vite`. Tailwind scans templates and emits CSS at build time; no runtime styling engine is required.

### Vercel Functions

- Bun runtime: https://vercel.com/docs/functions/runtimes/bun
- Node.js Runtime: https://vercel.com/docs/functions/runtimes/node-js
- Configure Functions: https://vercel.com/docs/functions/configuring-functions
- Function limits: https://vercel.com/docs/functions/limitations
- `vercel.json` configuration: https://vercel.com/docs/project-configuration/vercel-json

Tradskuy uses `"bunVersion": "1.x"` in `vercel.json` so API Functions run on Bun (Bun runtime on Vercel is in Beta as of the 26 December 2026 docs). Valid `bunVersion` values are `"1.x"` and `"1.4.x"`; do not set `engines.node`, which takes precedence over `bunVersion`. Bun runtime does not provide automatic source maps, bytecode caching, or request metrics on `node:http`/`node:https`; confirm current maximum duration, memory, and plan limits before designing batch sizes.

### Supabase

- Auth: https://supabase.com/docs/guides/auth
- Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- JavaScript Auth reference: https://supabase.com/docs/reference/javascript/auth

Every exposed user-owned table should have RLS, explicit grants/policies, and tests for allowed and denied operations. Keep server-side secret keys out of browser code.

### MetaTrader 5

- Python integration: https://www.mql5.com/en/docs/python_metatrader5
- `history_deals_get`: https://www.mql5.com/en/docs/python_metatrader5/mt5historydealsget_py

The actual target account must be tested for available history fields and partial-close behavior before full implementation.

### Exness

- Trading API eligibility: https://get.exness.help/hc/en-us/articles/27866287512476-Exness-API
- Password types: https://get.exness.help/hc/en-us/articles/360013783060-Exness-password-types

The supplied blueprint records that Exness Standard MetaTrader accounts are not eligible for the Trading API and that investor/read-only credentials disable trade permissions. Confirm current broker policy and actual account behavior during Phase 0.

### OpenRouter

- Free model collection: https://openrouter.ai/collections/free-models

Model availability and free quotas change. Do not hard-code the assumption that a specific model is permanently free.

## Design methodology

- Impeccable getting started: https://impeccable.style/tutorials/getting-started/
- Impeccable context files: https://impeccable.style/docs/context/
- Impeccable document command: https://impeccable.style/docs/document/
- Impeccable gallery: https://impeccable.style/gallery/

Impeccable documents product context in `PRODUCT.md` and visual-system rules in `DESIGN.md`. The exact user-provided gallery view still needs to be opened and inspected.
