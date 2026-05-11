# update_dlp_policy

## Endpoint

`PUT /api/llm-gateway/dlp-policies/:id`

## Permission

- API module permission: `LLM_GATEWAY` update.

## Purpose

Update an existing DLP policy.

## Usage Guidance

- First use `llm_gateway.get_dlp_policy` to inspect current settings.
- Only include fields that need to be changed.

## ToolSchema

```json
{
  "name": "llm_gateway.update_dlp_policy",
  "description": "Update an existing DLP policy. Only include fields that need to be changed.",
  "parameters": {
    "type": "object",
    "properties": {
      "policyId": { "type": "number", "description": "The DLP policy ID to update" },
      "name": { "type": "string", "description": "Policy name" },
      "type": { "type": "string", "enum": ["email", "phone", "credit_card", "ssn", "api_key", "custom_regex"], "description": "Detection type" },
      "priority": { "type": "number", "description": "Priority (lower = higher priority)" },
      "enabled": { "type": "boolean", "description": "Whether policy is enabled" },
      "config": {
        "type": "object",
        "description": "Policy configuration",
        "properties": {
          "pattern": { "type": "string", "description": "Regex pattern (for custom_regex type)" },
          "action": { "type": "string", "enum": ["log", "mask", "block"], "description": "Action to take on detection" }
        }
      }
    },
    "required": ["policyId"]
  },
  "route": { "method": "PUT", "path": "/api/llm-gateway/dlp-policies/:id" },
  "permissions": ["LLM_GATEWAY:UPDATE"],
  "nonDelete": true,
  "enabledForAi": true
}
```
