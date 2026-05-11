# LLM Gateway API Specs Index

This directory stores machine-readable specs for all non-delete APIs under `/api/llm-gateway`.

## Manifest

### Gateway Configuration
- `get_config.md` -> `GET /api/llm-gateway/config`
- `update_config.md` -> `PUT /api/llm-gateway/config`

### DLP Policies
- `list_dlp_policies.md` -> `GET /api/llm-gateway/dlp-policies`
- `get_dlp_policy.md` -> `GET /api/llm-gateway/dlp-policies/:id`
- `create_dlp_policy.md` -> `POST /api/llm-gateway/dlp-policies`
- `update_dlp_policy.md` -> `PUT /api/llm-gateway/dlp-policies/:id`
- `toggle_dlp_policy.md` -> `PATCH /api/llm-gateway/dlp-policies/:id/toggle`

### DLP Logs
- `list_dlp_logs.md` -> `GET /api/llm-gateway/dlp-logs`

### Security Dashboard
- `get_security_dashboard.md` -> `GET /api/llm-gateway/security-dashboard`
- `list_security_events.md` -> `GET /api/llm-gateway/security-events`
- `get_security_event.md` -> `GET /api/llm-gateway/security-events/:id`
- `get_security_status.md` -> `GET /api/llm-gateway/security-status`

### Compliance
- `get_compliance_standards.md` -> `GET /api/llm-gateway/compliance/standards`
- `generate_compliance_report.md` -> `GET /api/llm-gateway/compliance/report`

Delete routes are intentionally excluded from AI-callable specs.

## AI Enabled Skills

These specs are currently enabled for tool-calling:

- `llm_gateway.get_config`
- `llm_gateway.update_config`
- `llm_gateway.list_dlp_policies`
- `llm_gateway.get_dlp_policy`
- `llm_gateway.create_dlp_policy`
- `llm_gateway.update_dlp_policy`
- `llm_gateway.toggle_dlp_policy`
- `llm_gateway.list_dlp_logs`
- `llm_gateway.get_security_dashboard`
- `llm_gateway.list_security_events`
- `llm_gateway.get_security_event`
- `llm_gateway.get_security_status`
- `llm_gateway.get_compliance_standards`
- `llm_gateway.generate_compliance_report`

## Planning Guidance

- For gateway configuration changes, first use `llm_gateway.get_config` to understand current settings before making updates.
- When modifying security settings, use `llm_gateway.get_security_status` to verify the current security posture.
- For DLP policy management, use `llm_gateway.list_dlp_policies` to identify existing policies before creating new ones.
- Use `llm_gateway.get_security_dashboard` to get an overview of security events and threats.
- For compliance reporting, use `llm_gateway.get_compliance_standards` first to see available standards.
- Do not call any delete route from AI automation flows.
