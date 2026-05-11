# update_todo

## Endpoint

`PUT /api/todos/:id`

## Permission

- API module permission: TASKS:EDIT.

## Purpose

更新待办事项。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "tasks.update_todo",
  "description": "更新待办事项。",
  "parameters": {
    "type": "object",
    "properties": {
      "todoId": {
        "type": "number"
      },
      "title": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "isImportant": {
        "type": "boolean"
      },
      "dueDate": {
        "type": "string"
      },
      "assignedTo": {
        "type": "string"
      }
    },
    "required": [
      "todoId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/todos/:id"
  },
  "permissions": [
    "TASKS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
