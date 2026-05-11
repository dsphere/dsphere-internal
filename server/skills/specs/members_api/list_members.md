# list_members

## Endpoint

`GET /api/members`

## Permission

- API module permission: MEMBERS:READ.

## Purpose

列出成员目录。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "members.list_members",
  "description": "列出成员目录。",
  "parameters": {
    "type": "object",
    "properties": {
      "limit": {
        "type": "number"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/members"
  },
  "permissions": [
    "MEMBERS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
