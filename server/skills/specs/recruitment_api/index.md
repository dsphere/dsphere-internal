# Recruitment API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/recruitment`

## AI Enabled Skills

- `recruitment.create_candidate`
- `recruitment.get_candidate`
- `recruitment.list_candidates`
- `recruitment.update_candidate`

## Planning Guidance

- List candidates with filters, then get_candidate by id for detail before updates.
- For create, name is required; job_id and owner_id fields align with service expectations.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
