# adjust_balance

## Endpoint

`POST /api/admin/leave/balances/adjust`

## Permission

- API module permission: HR:EDIT.

## Purpose

Manually adjust an employee's leave balance (entitlement). Can add or deduct leave days.

## Usage Guidance

- Use to correct leave balances, grant bonus leave, or deduct over-allocated leave.
- The amount can be positive (add days) or negative (deduct days).
- ValidFrom and validTo define the period this adjustment applies to.

## ToolSchema

```json
{
  "name": "leave.adjust_balance",
  "description": "Manually adjust an employee's leave balance. Can add (positive) or deduct (negative) leave days.",
  "parameters": {
    "type": "object",
    "properties": {
      "userId": {
        "type": "number",
        "description": "The employee user ID whose balance to adjust (required)"
      },
      "leaveTypeId": {
        "type": "string",
        "description": "The leave type UUID to adjust balance for (required)"
      },
      "amount": {
        "type": "number",
        "description": "Adjustment amount in days (positive to add, negative to deduct) (required)"
      },
      "validFrom": {
        "type": "string",
        "description": "Start date of validity period (YYYY-MM-DD format)"
      },
      "validTo": {
        "type": "string",
        "description": "End date of validity period (YYYY-MM-DD format)"
      },
      "reason": {
        "type": "string",
        "description": "Reason for the adjustment"
      }
    },
    "required": ["userId", "leaveTypeId", "amount"]
  },
  "route": {
    "method": "POST",
    "path": "/api/admin/leave/balances/adjust"
  },
  "permissions": [
    "HR:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
