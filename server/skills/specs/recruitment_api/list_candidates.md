# list_candidates

## Endpoint

`GET /api/recruitment/candidates`

## Permission

- API module permission: RECRUITMENT:READ.

## Purpose

列出候选人，支持多条件筛选。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "recruitment.list_candidates",
  "description": "列出候选人，支持多条件筛选。",
  "parameters": {
    "type": "object",
    "properties": {
      "search": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "jobId": {
        "type": "string"
      },
      "ownerId": {
        "type": "string"
      },
      "minScore": {
        "type": "number"
      },
      "page": {
        "type": "number"
      },
      "limit": {
        "type": "number"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/recruitment/candidates"
  },
  "permissions": [
    "RECRUITMENT:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
