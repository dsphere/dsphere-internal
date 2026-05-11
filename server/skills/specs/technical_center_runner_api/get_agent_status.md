# get_agent_status

## Endpoint

`GET /api/dspherecli/runner-status`

## Permission

- API module permission: QA:READ, PRODUCT_ROADMAP:READ.

## Purpose

获取 Runner agent 聚合状态。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "technical_center_runner.get_agent_status",
  "description": "获取 Runner agent 聚合状态。",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/dspherecli/runner-status"
  },
  "permissions": [
    "QA:READ",
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
