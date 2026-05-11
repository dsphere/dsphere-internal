# list_projects

## Endpoint

`GET /api/projects`

## Permission

- API module permission: PROJECTS:READ.

## Purpose

列出销售项目，支持按客户限定。用于「销售项目列表/某客户的项目」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "sales_projects.list_projects",
  "description": "列出销售项目，支持按客户限定。用于「销售项目列表/某客户的项目」。",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": {
        "type": "string"
      },
      "limit": {
        "type": "number"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/projects"
  },
  "permissions": [
    "PROJECTS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
