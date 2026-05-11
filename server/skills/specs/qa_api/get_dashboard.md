# get_dashboard

## Endpoint

`GET /api/qa/dashboard`

## Permission

- API module permission: QA:READ.

## Purpose

获取 QA 仪表盘概览。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "qa.get_dashboard",
  "description": "获取 QA 仪表盘概览。",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/qa/dashboard"
  },
  "permissions": [
    "QA:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
