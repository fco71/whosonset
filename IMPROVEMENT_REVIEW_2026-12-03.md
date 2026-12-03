# WhosOnSet / My Film Jobs — Improvement Review (2026-12-03)

Status: IN PROGRESS (review session 15:28 → 19:00 AST). Review only: no code, rules, data or deploys were changed.
Author: Claude (review pass for Francisco). Untracked file; delete or commit as you prefer.

Legend: **P0** = fix soon (bug, security, data risk) · **P1** = high value · **P2** = worthwhile · **P3** = nice to have.
Effort: S (< 1 day) · M (1–3 days) · L (a week+).

## Baseline (verified this session)
- `npx tsc --noEmit`: clean.
- `npx vitest run`: 18 files, 129/129 pass.
- Reachability scan from `src/index.tsx`: **95 source files (~21,200 lines) are never imported** — about a quarter of `src/`.

## Findings log (raw, filled as the review proceeds)

