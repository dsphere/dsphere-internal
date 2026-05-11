# toggle_dlp_policy

## Endpoint

`PATCH /api/llm-gateway/dlp-policies/:id/toggle`

## Permission

- API module permission: `LLM_GATEWAY` update.

## Purpose

Enable or disable a DLP policy without modifying other settings.

## Usage Guidance

- Use this for quick enable/disable operations.
- For other changes, use `llm_gateway.update_dlp_policy`.

## ToolSchema

```json
{
  "name": "llm_gateway.toggle_dlp_policy",
  "description": "Enable or disable a DLP policy without modifying other settings.",
  "parameters": {
    "type": "object",
    "properties": {
      "policyId": { "type": "number", "description": "The DLP policy ID" },
      "enabled": { "type": "boolean", "description": "New enabled state" }
    },
    "required": ["policyId", "enabled"]
  },
  "route": { "method": "PATCH", "path": "/api/llm-gateway/dlp-policies/:id/toggle" },
  "permissions": ["LLM_GATEWAY:UPDATE"],
  "nonDelete": true,
  "enabledForAi": true
}
```
