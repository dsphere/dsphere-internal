# create_dlp_policy

## Endpoint

`POST /api/llm-gateway/dlp-policies`

## Permission

- API module permission: `LLM_GATEWAY` update.

## Purpose

Create a new DLP policy for sensitive data detection.

## Usage Guidance

- First use `llm_gateway.list_dlp_policies` to check existing policies.
- Supported types: email, phone, credit_card, ssn, api_key, custom_regex.
- For custom_regex type, provide a pattern in the config.

## ToolSchema

```json
{
  "name": "llm_gateway.create_dlp_policy",
  "description": "Create a new DLP policy for sensitive data detection. Types: email, phone, credit_card, ssn, api_key, custom_regex.",
  "parameters": {
    "type": "object",
    "properties": {
      "name": { "type": "string", "description": "Policy name" },
      "type": { "type": "string", "enum": ["email", "phone", "credit_card", "ssn", "api_key", "custom_regex"], "description": "Detection type" },
      "priority": { "type": "number", "description": "Priority (lower = higher priority)" },
      "enabled": { "type": "boolean", "description": "Whether policy is enabled" },
      "config": {
        "type": "object",
        "description": "Policy configuration",
        "properties": {
          "pattern": { "type": "string", "description": "Regex pattern (required for custom_regex type)" },
          "action": { "type": "string", "enum": ["log", "mask", "block"], "description": "Action to take on detection" }
        }
      }
    },
    "required": ["name", "type"]
  },
  "route": { "method": "POST", "path": "/api/llm-gateway/dlp-policies" },
  "permissions": ["LLM_GATEWAY:UPDATE"],
  "nonDelete": true,
  "enabledForAi": true
}
```
