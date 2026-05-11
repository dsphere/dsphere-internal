# update_requirement

## Endpoint

`PUT /api/product-requirements/:id`

## Permission

- API module permission: PRODUCT_ROADMAP:EDIT.

## Purpose

更新产品需求字段（状态、优先级、负责人、关联项等）。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.update_requirement",
  "description": "更新产品需求字段（状态、优先级、负责人、关联项等）。",
  "parameters": {
    "type": "object",
    "properties": {
      "requirementId": { "type": "string" },
      "title": { "type": "string" },
      "description": { "type": "string" },
      "priority": { "type": "string" },
      "status": { "type": "string" },
      "source": { "type": "string" },
      "expectedDeliveryDate": { "type": "string" },
      "productManagerId": { "type": "string" },
      "requirementField": { "type": "string" },
      "projectRequirementId": { "type": "string" },
      "prdId": { "type": "string" },
      "projectIds": { "type": "array", "items": { "type": "string" } },
      "ticketIds": { "type": "array", "items": { "type": "string" } },
      "customerIds": { "type": "array", "items": { "type": "string" } },
      "productLineIds": { "type": "array", "items": { "type": "string" } },
      "iterationIds": { "type": "array", "items": { "type": "string" } },
      "featureIds": { "type": "array", "items": { "type": "number" } }
    },
    "required": [
      "requirementId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/product-requirements/:id"
  },
  "permissions": [
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
