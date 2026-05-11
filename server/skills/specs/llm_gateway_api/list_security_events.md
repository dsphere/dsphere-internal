# list_security_events

## Endpoint

`GET /api/llm-gateway/security-events`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

List security events with filtering and pagination. Security events include prompt injection attempts, DLP violations, and other security-related incidents.

## Usage Guidance

- Filter by severity to focus on critical issues first.
- Use eventType to filter specific types of security events.
- Check high severity events first when investigating security incidents.

## ToolSchema

```json
{
  "name": "llm_gateway.list_security_events",
  "description": "List security events with filtering and pagination. Includes prompt injections, DLP violations, and other security incidents.",
  "parameters": {
    "type": "object",
    "properties": {
      "page": { "type": "number", "description": "Page number (default: 1)" },
      "pageSize": { "type": "number", "description": "Page size (default: 20, max: 100)" },
      "eventType": { "type": "string", "description": "Filter by event type (prompt_injection, dlp_violation, jailbreak_attempt, etc.)" },
      "severity": { "type": "string", "enum": ["low", "medium", "high", "critical"], "description": "Filter by severity level" },
      "startDate": { "type": "string", "description": "Filter by start date (ISO format)" },
      "endDate": { "type": "string", "description": "Filter by end date (ISO format)" },
      "userId": { "type": "string", "description": "Filter by user ID" }
    },
    "required": []
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/security-events" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
