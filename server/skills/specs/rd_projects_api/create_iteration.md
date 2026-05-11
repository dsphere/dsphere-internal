# create_iteration

## Endpoint

`POST /api/product-iterations`

## Permission

- API module permission: RD_PROJECTS:EDIT.

## Purpose

创建产品迭代。用于「创建/新建一个迭代」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.
- `version` should not be provided on create; semver is set when publishing.

## ToolSchema

```json
{
  "name": "rd_projects.create_iteration",
  "description": "创建产品迭代。用于「创建/新建一个迭代」。",
  "parameters": {
    "type": "object",
    "properties": {
      "projectId": {
        "type": "string"
      },
      "name": {
        "type": "string",
        "description": "迭代名称（必填）"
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
      },
      "bugfixOnly": {
        "type": "boolean"
      }
    },
    "required": [
      "name"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/product-iterations"
  },
  "permissions": [
    "RD_PROJECTS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
