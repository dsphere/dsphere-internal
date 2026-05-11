# list_dlp_logs

## Endpoint

`GET /api/llm-gateway/dlp-logs`

## Permission

- API module permission: `LLM_GATEWAY` read.

## Purpose

List DLP detection logs with filtering and pagination.

## Usage Guidance

- Use date range filters to narrow down results.
- Filter by detectorType to focus on specific types of sensitive data.
- Filter by actionTaken to see blocked vs logged vs masked events.

## ToolSchema

```json
{
  "name": "llm_gateway.list_dlp_logs",
  "description": "List DLP detection logs with filtering and pagination.",
  "parameters": {
    "type": "object",
    "properties": {
      "page": { "type": "number", "description": "Page number (default: 1)" },
      "pageSize": { "type": "number", "description": "Page size (default: 20, max: 100)" },
      "detectorType": { "type": "string", "description": "Filter by detector type (email, phone, credit_card, etc.)" },
      "actionTaken": { "type": "string", "enum": ["logged", "masked", "blocked"], "description": "Filter by action taken" },
      "startDate": { "type": "string", "description": "Filter by start date (ISO format)" },
      "endDate": { "type": "string", "description": "Filter by end date (ISO format)" },
      "userId": { "type": "string", "description": "Filter by user ID" }
    },
    "required": []
  },
  "route": { "method": "GET", "path": "/api/llm-gateway/dlp-logs" },
  "permissions": ["LLM_GATEWAY:READ"],
  "nonDelete": true,
  "enabledForAi": true
}
```
