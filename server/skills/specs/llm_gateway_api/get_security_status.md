# get_security_status

## Endpoint

`GET /api/llm-gateway/security-status`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

Get the current security pipeline status including which security features are enabled and their configuration.

## Usage Guidance

- Use this to verify security features are properly configured.
- Check before making security-related configuration changes.

## ToolSchema

```json
{
  "name": "llm_gateway.get_security_status",
  "description": "Get the current security pipeline status including enabled features and configuration.",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/security-status" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
