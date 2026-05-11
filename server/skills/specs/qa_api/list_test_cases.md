# list_test_cases

## Endpoint

`GET /api/qa/test-cases`

## Permission

- API module permission: QA:READ.

## Purpose

列出测试用例，支持条件筛选。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "qa.list_test_cases",
  "description": "列出测试用例，支持条件筛选。",
  "parameters": {
    "type": "object",
    "properties": {
      "search": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "priority": {
        "type": "string"
      },
      "productLineId": {
        "type": "string"
      },
      "productPage": {
        "type": "string"
      },
      "featureName": {
        "type": "string"
      },
      "moduleDomain": {
        "type": "string"
      },
      "moduleNodeUid": {
        "type": "string"
      },
      "moduleNodePath": {
        "type": "string"
      },
      "page": {
        "type": "number"
      },
      "limit": {
        "type": "number"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/qa/test-cases"
  },
  "permissions": [
    "QA:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
