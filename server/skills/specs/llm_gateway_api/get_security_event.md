# get_security_event

## Endpoint

`GET /api/llm-gateway/security-events/:id`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

Get details of a specific security event by ID, including pattern matched, threat score, and metadata.

## Usage Guidance

- Use this to investigate specific security incidents in detail.
- Review the metadata for additional context about the event.

## ToolSchema

```json
{
  "name": "llm_gateway.get_security_event",
  "description": "Get details of a specific security event by ID, including pattern matched, threat score, and metadata.",
  "parameters": {
    "type": "object",
    "properties": {
      "eventId": { "type": "number", "description": "The security event ID" }
    },
    "required": ["eventId"]
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/security-events/:id" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
