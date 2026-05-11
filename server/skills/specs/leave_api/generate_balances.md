# generate_balances

## Endpoint

`POST /api/admin/leave/balances/generate`

## Permission

- API module permission: HR:EDIT.

## Purpose

Automatically generate leave entitlements for all eligible employees based on configured yearly issue cycles.

## Usage Guidance

- Use at the start of a year or leave cycle to allocate leave entitlements to all employees.
- Only generates for leave types with YEARLY issue cycles.
- Returns summary of generated, created, updated, and skipped records.

## ToolSchema

```json
{
  "name": "leave.generate_balances",
  "description": "Automatically generate leave entitlements for all eligible employees based on yearly issue cycles.",
  "parameters": {
    "type": "object",
    "properties": {
      "year": {
        "type": "number",
        "description": "The year to generate balances for (e.g. 2026). Defaults to current year if not specified."
      }
    },
    "required": []
  },
  "route": {
    "method": "POST",
    "path": "/api/admin/leave/balances/generate"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
