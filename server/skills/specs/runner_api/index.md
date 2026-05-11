# Runner API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/dspherecli`

## AI Enabled Skills

- `runner.dispatch_rdtask_job`

## Planning Guidance

- Dispatch jobs only when the user needs a local Runner RDTASK; title is required.
- Respect QA or Product Roadmap edit rights as enforced server-side for this path.
- Do not use delete-style automation; this spec is non-delete and AI-enabled only.
