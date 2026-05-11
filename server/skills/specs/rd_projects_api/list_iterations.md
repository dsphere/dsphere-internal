# list_iterations

## Endpoint

`GET /api/product-iterations`

## Permission

- API module permission: RD_PROJECTS:READ.

## Purpose

列出产品迭代。支持分页与常用筛选（状态、产品线、负责人、客户、关键词），用于「查看迭代列表/筛选迭代」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "rd_projects.list_iterations",
  "description": "列出产品迭代。支持分页与常用筛选（状态、产品线、负责人、客户、关键词），用于「查看迭代列表/筛选迭代」。",
  "parameters": {
    "type": "object",
    "properties": {
      "page": {
        "type": "number",
        "description": "可选，页码；与 limit 任一传入即走分页"
      },
      "limit": {
        "type": "number",
        "description": "可选，每页条数（最大 100）"
      },
      "q": {
        "type": "string",
        "description": "可选，关键词（名称/目标/负责人）"
      },
      "status": {
        "type": "string",
        "description": "可选，逗号分隔状态（如 NotStarted,InProgress）"
      },
      "statuses": {
        "type": "array",
        "items": { "type": "string" },
        "description": "可选，状态数组（会合并到 status）"
      },
      "productLineIds": {
        "type": "array",
        "items": { "type": "string" },
        "description": "可选，产品线 ID 数组"
      },
      "versions": {
        "type": "array",
        "items": { "type": "string" },
        "description": "可选，版本数组（支持 __empty__）"
      },
      "ownerKeys": {
        "type": "array",
        "items": { "type": "string" },
        "description": "可选，负责人名称数组（支持 __empty__）"
      },
      "customerIds": {
        "type": "array",
        "items": { "type": "string" },
        "description": "可选，客户 ID 数组"
      },
      "sortField": {
        "type": "string",
        "description": "可选，排序字段（default/name/version/status/owner/timeline/createdAt/productLine/customers）"
      },
      "sortDir": {
        "type": "string",
        "description": "可选，asc 或 desc"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/product-iterations"
  },
  "permissions": [
    "RD_PROJECTS:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
