# get_requirement

## Endpoint

`GET /api/product-requirements/:id`

## Permission

- API module permission: PRODUCT_ROADMAP:READ.

## Purpose

查询单个产品需求详情。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.get_requirement",
  "description": "查询单个产品需求详情。",
  "parameters": {
    "type": "object",
    "properties": {
      "requirementId": {
        "type": "string"
      }
    },
    "required": [
      "requirementId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/product-requirements/:id"
  },
  "permissions": [
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
