# get_security_dashboard

## Endpoint

`GET /api/llm-gateway/security-dashboard`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

Get security dashboard statistics including threat counts, event summaries, and security posture overview.

## Usage Guidance

- Use this to get an overview of the security situation.
- Default period is 7 days; use 30d or 90d for longer trends.

## ToolSchema

```json
{
  "name": "llm_gateway.get_security_dashboard",
  "description": "Get security dashboard statistics including threat counts, event summaries, and security posture overview.",
  "parameters": {
    "type": "object",
    "properties": {
      "period": { "type": "string", "enum": ["7d", "30d", "90d"], "description": "Time period for statistics (default: 7d)" }
    },
    "required": []
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/security-dashboard" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
