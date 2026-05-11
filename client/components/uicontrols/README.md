# UI Element Style Consistency and Enforcement

This directory is the source of truth for shared UI elements and style consistency in the client app.
All new UI pages, subpages, lists, buttons, tabs, drawers, and drawer tabs should default to this system.

## What This Enforces

- Reuse existing UI controls before creating any new style variant.
- Import shared controls from the public barrel only: `@/components/uicontrols`.
- Avoid feature-level ad-hoc styles that drift from the shared look and behavior.
- Prefer tokenized styles (`client/styles/tokens.css`) over hard-coded style values.

## Ownership Boundaries

- UI platform ownership:
  - `client/components/uicontrols/**`
  - `client/styles/tokens.css`
  - `client/styles/globals.css`
- Feature ownership:
  - Feature modules under `client/components/<feature>/**`.
- Rule:
  - Feature modules consume UI controls.
  - Shared base styles and shared variants are added in `uicontrols` first, then reused by features.

## Import Contract (Hard Rule)

- Allowed:
  - `import { PageLayout, StandardDrawer, TabSelector } from '@/components/uicontrols';`
- Not allowed:
  - Deep imports like `@/components/uicontrols/PageLayout`.
  - Re-implementing common primitives in feature directories when an existing control already exists.

## Lint and Enforcement System

### ESLint (UI guard)

Configured in `client/eslint.config.mjs`:

- Flags raw feature-level HTML primitives (`<button>`, `<input>`, `<select>`) to drive reuse of standard controls.
- Flags inline `style={{ ... }}` in feature components.
- Flags deep imports into `uicontrols` internals.
- Enforces module boundaries between `feature`, `uikit`, and `shared`.

### Stylelint (style consistency guard)

Configured in `client/.stylelintrc.cjs`:

- Flags hard-coded colors and style values for key properties.
- Encourages token-based styling via CSS variables.

## Rollout Phases

### Phase 1: Warn (default, non-breaking)

Use during migration and adoption:

- `cd client && npm run lint:ui-guard`
- `cd client && npm run lint:styles`

This phase surfaces drift but does not block progress.

### Phase 2: Error (strict, blocking)

Enable in CI after warning count is under control:

- `cd client && npm run lint:ui-guard:strict`
- `cd client && npm run lint:styles:strict`

Strict mode sets `UI_GUARD_PHASE=error` and fails on warnings.

## Migration Backlog Template

Use this template to track warning cleanup by module before enabling strict mode in CI.

Copy and maintain in your team issue tracker, project board, or sprint doc.

To generate module counts automatically, run:

- `cd client && npm run report:ui-warnings`

```md
### UI Guard Migration Backlog

| Module | Owner | `lint:ui-guard` Warnings | `lint:styles` Warnings | Top Warning Types | Target Date | Status | Notes |
|---|---|---:|---:|---|---|---|---|
| customer | @owner | 0 | 0 | n/a | YYYY-MM-DD | Done | |
| project | @owner | 0 | 0 | n/a | YYYY-MM-DD | In Progress | |
| rdproject | @owner | 0 | 0 | n/a | YYYY-MM-DD | Todo | |

#### Exit Criteria For Strict CI

- Every active module has `0` warn-phase violations for both guards.
- New PRs do not increase warning counts.
- Required shared variants are added to `uicontrols` and reused by features.
```

## Contributor Workflow

When creating a new UI element:

1. Check if an existing control in `uicontrols` already satisfies the need.
2. If yes, reuse it through `@/components/uicontrols`.
3. If no, add or extend a shared control in `uicontrols` (not inside a feature folder).
4. Prefer tokenized values from `client/styles/tokens.css`.
5. Run:
   - `cd client && npm run lint:ui-guard`
   - `cd client && npm run lint:styles`
6. Include screenshots and checklist items in PR template.

## New Variant Acceptance Criteria

A new shared variant is acceptable only if all are true:

- Existing controls cannot reasonably support the use case.
- The variant is reusable across multiple modules.
- The variant is added in `uicontrols` and exported through `index.ts`.
- Migration impact is documented in the PR.

## Quick Do / Don't

- Do:
  - Use `PageLayout`, `StandardDrawer`, `TabSelector`, and other shared controls.
  - Keep behavior and styling consistent with existing UI patterns.
- Don't:
  - Add page-specific base button/tab/drawer styles in feature files.
  - Bypass the barrel import contract.
  - Introduce hard-coded visual values when tokens should be used.
