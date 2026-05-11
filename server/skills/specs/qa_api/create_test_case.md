# create_test_case

## Endpoint

`POST /api/qa/test-cases`

## Permission

- API module permission: QA:EDIT.

## Purpose

创建测试用例。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "qa.create_test_case",
  "description": "创建测试用例。",
  "parameters": {
    "type": "object",
    "properties": {
      "title": {
        "type": "string"
      },
      "expections": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "priority": {
        "type": "string"
      },
      "caseStatus": {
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
      "assignedTo": {
        "type": "string"
      },
      "testSteps": {
        "type": "array",
        "items": {
          "type": "object"
        }
      }
    },
    "required": [
      "title"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/qa/test-cases"
  },
  "permissions": [
    "QA:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
