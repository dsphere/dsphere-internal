# Members API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/members`

## AI Enabled Skills

- `members.create_member`
- `members.list_members`
- `members.update_member`

## Planning Guidance

- List members to disambiguate memberId before update_member.
- For create, name and email are required; roles and roleTitle are optional context.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
