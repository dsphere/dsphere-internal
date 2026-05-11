# get_channels_health

## Endpoint

`GET /api/dspherecli/channels/health`

## Permission

- API module permission: QA:READ, PRODUCT_ROADMAP:READ.

## Purpose

获取 Runner channel 健康状态。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "technical_center_runner.get_channels_health",
  "description": "获取 Runner channel 健康状态。",
  "parameters": {
    "type": "object",
    "properties": {},
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/dspherecli/channels/health"
  },
  "permissions": [
    "QA:READ",
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
