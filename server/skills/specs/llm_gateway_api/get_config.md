# get_config

## Endpoint

`GET /api/llm-gateway/config`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

Get the current LLM Gateway configuration including routing settings, policies, security settings, and observability options.

## Usage Guidance

- Use this as the first step before modifying gateway configuration.
- Check current settings to understand what changes are needed.

## ToolSchema

```json
{
  "name": "llm_gateway.get_config",
  "description": "Get the current LLM Gateway configuration including routing, policies, security, and observability settings.",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/config" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
