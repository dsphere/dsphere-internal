# get_iteration

## Endpoint

`GET /api/product-iterations/:id`

## Permission

- API module permission: RD_PROJECTS:READ.

## Purpose

查询单个产品迭代详情。用于「查看某个迭代详情」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "rd_projects.get_iteration",
  "description": "查询单个产品迭代详情。用于「查看某个迭代详情」。",
  "parameters": {
    "type": "object",
    "properties": {
      "iterationId": {
        "type": "string",
        "description": "迭代 ID（必填）"
      }
    },
    "required": [
      "iterationId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/product-iterations/:id"
  },
  "permissions": [
    "RD_PROJECTS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
