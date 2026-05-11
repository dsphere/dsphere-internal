# update_member

## Endpoint

`PUT /api/members/:id`

## Permission

- API module permission: MEMBERS:EDIT.

## Purpose

更新成员。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "members.update_member",
  "description": "更新成员。",
  "parameters": {
    "type": "object",
    "properties": {
      "memberId": {
        "type": "number"
      },
      "name": {
        "type": "string"
      },
      "email": {
        "type": "string"
      },
      "roles": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "roleTitle": {
        "type": "string"
      },
      "phone": {
        "type": "string"
      }
    },
    "required": [
      "memberId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/members/:id"
  },
  "permissions": [
    "MEMBERS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
