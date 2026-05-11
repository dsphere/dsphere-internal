# list_dlp_policies

## Endpoint

`GET /api/llm-gateway/dlp-policies`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

List all DLP policies configured for the tenant, ordered by priority.

## Usage Guidance

- Use this to understand existing DLP policies before creating new ones.
- Check policy priorities to avoid conflicts.

## ToolSchema

```json
{
  "name": "llm_gateway.list_dlp_policies",
  "description": "List all DLP policies configured for the tenant, ordered by priority.",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/dlp-policies" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
