# update_iteration

## Endpoint

`PUT /api/product-iterations/:id`

## Permission

- API module permission: RD_PROJECTS:EDIT.

## Purpose

更新产品迭代。用于「修改迭代状态/时间/负责人/范围」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.
- Provide `iterationId` first; then patch only changed fields.
- If setting `version`, it must be semver `x.y.z` and unique in selected product lines.

## ToolSchema

```json
{
  "name": "rd_projects.update_iteration",
  "description": "更新产品迭代。用于「修改迭代状态/时间/负责人/范围」。",
  "parameters": {
    "type": "object",
    "properties": {
      "iterationId": {
        "type": "string",
        "description": "迭代 ID（必填）"
      },
      "name": {
        "type": "string"
      },
      "productLineIds": {
        "type": "array",
        "items": { "type": "string" }
      },
      "requirementIds": {
        "type": "array",
        "items": { "type": "string" }
      },
      "priority": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "version": {
        "type": "string"
      },
      "bugfixOnly": {
        "type": "boolean"
      },
      "customerIds": {
        "type": "array",
        "items": { "type": "string" }
      },
      "customerNames": {
        "type": "array",
        "items": { "type": "string" }
      },
      "customerRequirements": {
        "type": "string"
      },
      "startDate": {
        "type": "string"
      },
      "endDate": {
        "type": "string"
      },
      "memberIds": {
        "type": "array",
        "items": { "type": "string" }
      },
      "memberNames": {
        "type": "array",
        "items": { "type": "string" }
      },
      "ownerId": {
        "type": "string"
      },
      "ownerName": {
        "type": "string"
      },
      "goalDescription": {
        "type": "string"
      }
    },
    "required": [
      "iterationId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/product-iterations/:id"
  },
  "permissions": [
    "RD_PROJECTS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
