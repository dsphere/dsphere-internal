# get_entry

## Endpoint

`GET /api/knowledge/:id`

## Permission

- API module permission: KNOWLEDGE:READ.

## Purpose

获取知识库条目详情。

## Usage Guidance

- Use entryId as path parameter; resolve from list_entries first when ambiguous.
- Returns full entry including problem description, solution, attachments, versions.

## ToolSchema

```json
{
  "name": "knowledge.get_entry",
  "description": "获取知识库条目详情。",
  "parameters": {
    "type": "object",
    "properties": {
      "entryId": {
        "type": "string",
        "description": "知识库条目 ID"
      }
    },
    "required": ["entryId"]
  },
  "route": {
    "method": "GET",
    "path": "/api/knowledge/:id"
  },
  "permissions": [
    "KNOWLEDGE:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
