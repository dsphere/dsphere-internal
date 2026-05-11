# list_todos

## Endpoint

`GET /api/todos`

## Permission

- API module permission: TASKS:READ.

## Purpose

列出待办事项。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tasks.list_todos",
  "description": "列出待办事项。",
  "parameters": {
    "type": "object",
    "properties": {
      "projectId": {
        "type": "string"
      },
      "assignedTo": {
        "type": "string"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/todos"
  },
  "permissions": [
    "TASKS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
