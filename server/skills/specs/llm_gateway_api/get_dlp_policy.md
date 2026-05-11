# get_dlp_policy

## Endpoint

`GET /api/llm-gateway/dlp-policies/:id`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

Get details of a specific DLP policy by ID.

## Usage Guidance

- Use this to inspect a specific policy's configuration before updating it.

## ToolSchema

```json
{
  "name": "llm_gateway.get_dlp_policy",
  "description": "Get details of a specific DLP policy by ID.",
  "parameters": {
    "type": "object",
    "properties": {
      "policyId": { "type": "number", "description": "The DLP policy ID" }
    },
    "required": ["policyId"]
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/dlp-policies/:id" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
