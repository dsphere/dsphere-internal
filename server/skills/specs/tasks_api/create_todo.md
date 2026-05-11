# create_todo

## Endpoint

`POST /api/todos`

## Permission

- API module permission: TASKS:EDIT.

## Purpose

创建待办事项。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tasks.create_todo",
  "description": "创建待办事项。",
  "parameters": {
    "type": "object",
    "properties": {
      "title": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "isImportant": {
        "type": "boolean"
      },
      "dueDate": {
        "type": "string"
      },
      "projectId": {
        "type": "string"
      },
      "assignedTo": {
        "type": "string"
      },
      "customerIds": {
        "type": "array",
        "items": {
          "type": "number"
        }
      }
    },
    "required": [
      "title"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/todos"
  },
  "permissions": [
    "TASKS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
