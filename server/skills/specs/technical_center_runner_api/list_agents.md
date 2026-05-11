# list_agents

## Endpoint

`GET /api/dspherecli/runner-agents`

## Permission

- API module permission: QA:READ, PRODUCT_ROADMAP:READ.

## Purpose

列出可见的 Runner agent。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "technical_center_runner.list_agents",
  "description": "列出可见的 Runner agent。",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/dspherecli/runner-agents"
  },
  "permissions": [
    "QA:READ",
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
