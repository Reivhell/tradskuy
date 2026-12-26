# Tradskuy — Instructions for the Implementing AI Agent

You are implementing **Tradskuy**, a private, read-only MT5 trading journal. Treat the documents in this package as the project contract.

## Operating rules

1. Read `README.md`, `PRODUCT_REQUIREMENTS.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, and `IMPLEMENTATION_PHASES.md` before changing the repository.
2. Work one phase at a time. Report the phase, changed files, tests, and acceptance status at the end of each phase.
3. Do not skip Phase 0. Prove investor/read-only MT5 history access before building the full analytics system.
4. Do not assume the inaccessible Impeccable reference's colors or typography. Inspect the live URL or ask for a screenshot, then document actual findings in `DESIGN.md`.
5. Keep the brand name exactly `Tradskuy`.
6. Use Vite + React + TypeScript + Tailwind CSS v4. Do not introduce Next.js.
7. Keep backend APIs in TypeScript Vercel Functions. Keep the MT5 connector as a separate Windows Python process.
8. Use Supabase Postgres, Supabase Auth, and RLS. Add SQL migrations and RLS tests.
9. Keep all provider secrets server-side. Never place a secret in a `VITE_` variable.
10. Do not implement broker order execution. No place/modify/cancel/close actions, no `order_send`, and no equivalent method.
11. Do not add a chart, equity curve, sparkline, chart package, or dummy chart data.
12. Use MT5 facts for financial records. Calculate metrics deterministically in backend code.
13. Keep journals separate from imported data. Sync must never erase user-authored notes.
14. Handle partial closes by reconstructing position lifecycles from deals and position identifiers.
15. Store timestamps in UTC and show dates/times in WITA (`Asia/Makassar`).
16. Do not silently sum different account currencies. Display account currency or define a conversion scope explicitly.
17. AI must not invent missing reasons, calculate authoritative metrics, or mutate financial/journal data.
18. Avoid unnecessary dependencies, speculative abstractions, and placeholder features.
19. Do not use fake trading records in production. Seed fixtures only in test/demo environments and label them clearly.
20. If a requirement is ambiguous, choose the smallest safe implementation consistent with this package and record the assumption. Do not silently expand scope.

## Code quality rules

- TypeScript strict mode.
- Validate API input at the boundary.
- Use decimal-safe arithmetic for financial calculations.
- Keep source IDs and unique constraints explicit.
- Paginate long histories.
- Add tests for financial math, reconciliation, RLS, and timezone boundaries.
- Keep UI components accessible and responsive.
- Do not add decorative code comments. Comments should explain constraints, edge cases, or non-obvious business logic only.

## Completion report format

At the end of each phase, provide:

- Phase and objective;
- files created/changed;
- database migrations/API routes/components created;
- tests executed and results;
- acceptance criteria passed/failed;
- known blockers or decisions requiring product-owner input;
- next phase that is safe to start.

Do not claim a phase is complete when its gate has not passed.
