<!-- PR title: reference the issue, e.g. "B-03: fail-fast on missing JWT secrets" -->

## What & why
Closes #<issue-number>.

<!-- One or two sentences. What changed and why. -->

## Definition of Done
- [ ] Scoped to a single issue / blocker — no drive-by changes
- [ ] Route → service → repository layering respected (no Prisma in routes)
- [ ] No `any`, no `@ts-ignore`; `pnpm typecheck` clean
- [ ] `pnpm lint` clean (ESLint + Prettier)
- [ ] Unit tests added/updated; `pnpm test` green, zero skips

## Financial-path checklist (delete if not a money path)
- [ ] **Real-DB integration test** added (mocked-only does not count — hard rule)
- [ ] All ledger/transaction writes inside `prisma.$transaction()`
- [ ] Idempotency verified (duplicate request = no double effect)
- [ ] No derived financial total stored/trusted blindly
- [ ] Tax logic, if any, lives only in `bet.service.ts`

## Anti-pattern self-check (CLAUDE.md §11)
- [ ] No client-submitted odds trusted (fetched from Redis at acceptance)
- [ ] No secrets in code; new env vars documented in `.env.example`
- [ ] No floating promises; async work goes through BullMQ

## Evidence
<!-- Test output, screenshots, or the DoD report. -->
