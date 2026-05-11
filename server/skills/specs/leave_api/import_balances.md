# import_balances

## Endpoint

`POST /api/admin/leave/balances/import`

## Permission

- API module permission: HR:EDIT.

## Purpose

Bulk import leave balances from a structured array of employee entitlement records.

## Usage Guidance

- Use for migrating leave balances from another system or correcting bulk data.
- Each row should contain: userId, leaveTypeId, amount, and optionally validFrom, validTo, reason.
- Returns count of successfully imported records.

## ToolSchema

```json
{
  "name": "leave.import_balances",
  "description": "Bulk import leave balances from an array of entitlement records.",
  "parameters": {
    "type": "object",
    "properties": {
      "rows": {
        "type": "array",
        "description": "Array of balance records to import. Each record should have: userId, leaveTypeId, amount, and optionally validFrom, validTo, reason.",
        "items": {
          "type": "object",
          "properties": {
            "userId": { "type": "number", "description": "Employee user ID" },
            "leaveTypeId": { "type": "string", "description": "Leave type UUID" },
            "amount": { "type": "number", "description": "Balance amount in days" },
            "validFrom": { "type": "string", "description": "Start date YYYY-MM-DD" },
            "validTo": { "type": "string", "description": "End date YYYY-MM-DD" },
            "reason": { "type": "string", "description": "Import reason" }
          }
        }
      }
    },
    "required": ["rows"]
  },
  "route": {
    "method": "POST",
    "path": "/api/admin/leave/balances/import"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
