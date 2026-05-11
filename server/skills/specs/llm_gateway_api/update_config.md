# update_config

## Endpoint

`PUT /api/llm-gateway/config`

## Permission

- API module permission: `LLM_GATEWAY` update.

## Purpose

Update LLM Gateway configuration. Supports partial updates - only specified fields will be changed.

## Usage Guidance

- First use `llm_gateway.get_config` to understand current settings.
- Only include fields that need to be changed.
- For security settings, be cautious and verify the impact before making changes.

## ToolSchema

```json
{
  "name": "llm_gateway.update_config",
  "description": "Update LLM Gateway configuration. Supports partial updates for routing, policies, security, and observability settings.",
  "parameters": {
    "type": "object",
    "properties": {
      "enabled": { "type": "boolean", "description": "Enable or disable the gateway" },
      "dlpEnabled": { "type": "boolean", "description": "Enable or disable DLP scanning" },
      "routing": {
        "type": "object",
        "description": "Routing configuration",
        "properties": {
          "defaultModel": { "type": "string", "description": "Default model to use when none specified" },
          "fallbackModel": { "type": "string", "description": "Fallback model when primary fails" },
          "aliases": {
            "type": "array",
            "description": "Model aliases for routing",
            "items": {
              "type": "object",
              "properties": {
                "sourceModel": { "type": "string" },
                "targetModel": { "type": "string" }
              }
            }
          }
        }
      },
      "policies": {
        "type": "object",
        "description": "Policy configuration",
        "properties": {
          "allowedModels": { "type": "array", "items": { "type": "string" }, "description": "List of allowed models" },
          "maxTokensLimit": { "type": "number", "description": "Maximum tokens limit per request" },
          "requestRateLimitPerMinute": { "type": "number", "description": "Rate limit per user per minute" }
        }
      },
      "enabledModelKeys": { "type": "array", "items": { "type": "string" }, "description": "Enabled model keys (provider::model format)" },
      "observability": {
        "type": "object",
        "description": "Observability settings",
        "properties": {
          "enableMetrics": { "type": "boolean" },
          "enableRequestLogging": { "type": "boolean" }
        }
      },
      "security": {
        "type": "object",
        "description": "Security settings",
        "properties": {
          "threatLevel": { "type": "string", "enum": ["strict", "moderate", "permissive"] },
          "promptInjection": {
            "type": "object",
            "properties": {
              "enabled": { "type": "boolean" },
              "blockJailbreakPatterns": { "type": "boolean" },
              "blockSpecialTokens": { "type": "boolean" }
            }
          },
          "inputSanitization": {
            "type": "object",
            "properties": {
              "normalizeUnicode": { "type": "boolean" },
              "stripInvisibleChars": { "type": "boolean" },
              "decodeEncodings": { "type": "boolean" }
            }
          },
          "outputProtection": {
            "type": "object",
            "properties": {
              "enabled": { "type": "boolean" },
              "blockSystemPromptLeakage": { "type": "boolean" },
              "dlpAction": { "type": "string", "enum": ["log", "mask", "block"] }
            }
          },
          "ueba": {
            "type": "object",
            "properties": {
              "enabled": { "type": "boolean" },
              "analysisIntervalHours": { "type": "number" },
              "baselineWindowDays": { "type": "number" },
              "sensitivityLevel": { "type": "string", "enum": ["low", "moderate", "high"] }
            }
          }
        }
      }
    },
    "required": []
  },
  "route": { "method": "PUT", "path": "/api/llm-gateway/config" },
  "permissions": ["LLM_GATEWAY:UPDATE"],
  "nonDelete": true,
  "enabledForAi": true
}
```
