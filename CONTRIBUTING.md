# Contributing to DSphere Internal

Thank you for your interest in contributing. This document describes how we work together on this monorepo.

## Code of Conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). By participating, you agree to uphold it.

## Ways to contribute

- **Issues** — Bug reports, feature ideas, and documentation gaps (use the appropriate GitHub issue template when available).
- **Pull requests** — Bug fixes, features, tests, and doc improvements.
- **Security** — Do **not** open public issues for vulnerabilities; see [SECURITY.md](SECURITY.md).

## Development setup

1. Clone the repository and enable Git hooks (see [README-EN.md](README-EN.md#installation)).
2. Install dependencies:
   - Root (frontend): `npm install`
   - Backend: `cd server && npm install`
3. Configure `.env` at the repository root and run database migrations from `server/` (`npm run migrate`).
4. Run locally: backend `cd server && npm run dev`, frontend from root `npm run dev`.

For Docker-based DB and release-style runs, see [README.md](README.md) and [README-EN.md](README-EN.md).

## Branching and commits

- Prefer **small, focused PRs** with a clear description of intent and user-visible impact.
- Commit messages should be **clear and imperative** (e.g. `Fix tenant scope on ticket export`).
- If your change touches security, multi-tenant boundaries, or migrations, **call that out explicitly** in the PR description.

## Coding standards

### Frontend (`client/`)

- Run lint and tests before pushing when you change client code:
  - `npm run lint:ui-guard` (and `lint:styles` if CSS changed)
  - `npm test` when applicable
- Follow existing patterns for React components, hooks, and TanStack Query usage.

### Backend (`server/`)

- Run `npm run lint` and `npm test` from `server/` for substantive API or module changes.
- Respect **tenant isolation**: scope queries and writes by `tenant_id` unless the code path is explicitly system-global (document why if so).
- Schema changes require coordinated updates per repository rules: migrations, `init_v5.sql`, and Prisma schema where applicable.

### Database migrations

- Use Knex migrations under `server/migrations/` with clear `up` / `down` and comments.
- Align SQL types and foreign keys with MySQL and Prisma expectations (signed/unsigned, etc.).

## Pull request checklist

When submitting pull requests:

- [ ] Describe **what** changed and **why**.
- [ ] Note any **API / contract** or **migration** impact.
- [ ] Run **client** lint/build/tests and **server** lint/tests as appropriate for your change.
- [ ] For UI changes, include **screenshots** or short notes on affected flows.

Reviewers may ask for tests, docs, or split PRs if the change is large.

## Documentation

- User-facing or architectural updates belong in the appropriate README file or inline code documentation.

## Getting help

- Open a discussion or issue (for non-security topics) as your hosting platform allows.
- For **commercial partnerships or enterprise support**, contact the maintainers. The MIT license does not require prior permission for commercial use.

Thank you for helping improve DSphere.
