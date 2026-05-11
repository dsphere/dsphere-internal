# get_summary

## Endpoint

`GET /api/todos/summary`

## Permission

- API module permission: TASKS:READ.

## Purpose

获取某成员的待办摘要。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tasks.get_summary",
  "description": "获取某成员的待办摘要。",
  "parameters": {
    "type": "object",
    "properties": {
      "assignedTo": {
        "type": "string"
      },
      "todayDate": {
        "type": "string"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/todos/summary"
  },
  "permissions": [
    "TASKS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
