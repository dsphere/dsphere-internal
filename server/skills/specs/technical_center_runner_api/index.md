# Technical Center Runner API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/dspherecli`

## AI Enabled Skills

- `technical_center_runner.get_agent_status`
- `technical_center_runner.get_channels_health`
- `technical_center_runner.list_agents`

## Planning Guidance

- Read-only Runner visibility requires QA or Product Roadmap read access as enforced server-side.
- list_agents vs get_agent_status vs get_channels_health: use status/health for ops checks.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
