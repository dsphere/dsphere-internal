# create_requirement

## Endpoint

`POST /api/product-requirements`

## Permission

- API module permission: PRODUCT_ROADMAP:EDIT.

## Purpose

创建产品需求。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.create_requirement",
  "description": "创建产品需求。",
  "parameters": {
    "type": "object",
    "properties": {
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
      "title"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/product-requirements"
  },
  "permissions": [
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
