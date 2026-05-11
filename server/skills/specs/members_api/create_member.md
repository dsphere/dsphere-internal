# create_member

## Endpoint

`POST /api/members`

## Permission

- API module permission: MEMBERS:EDIT.

## Purpose

创建成员。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "members.create_member",
  "description": "创建成员。",
  "parameters": {
    "type": "object",
    "properties": {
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
      "name",
      "email"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/members"
  },
  "permissions": [
    "MEMBERS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
