# create_customer

## Endpoint

`POST /api/customers`

## Permission

- API module permission: `CUSTOMERS` edit.
- Following sales assignment may require page action permission.

## Purpose

Create a customer master record.

## Usage Guidance

- Require `companyName`.
- If target may already exist, search first to avoid duplicates.

## ToolSchema

```json
{
  "name": "customers.create_customer",
  "description": "Create a customer master record.",
  "parameters": {
    "type": "object",
    "properties": {
      "companyName": { "type": "string" },
      "shortName": { "type": "string" },
      "industry": { "type": "string" },
      "region": { "type": "string" },
      "country": { "type": "string" },
      "city": { "type": "string" },
      "status": { "type": "string" },
      "salesChannel": { "type": "string" },
      "agencyId": { "type": "string" },
      "employeeCount": { "type": "number" },
      "phoneNumber": { "type": "string" },
      "taxId": { "type": "string" },
      "website": { "type": "string" },
      "supplierPlatform": { "type": "string" },
      "productLineId": { "type": "string" },
      "followingSalesMember": { "type": "string" },
      "tags": { "type": "array", "items": { "type": "string" } },
      "importBackground": { "type": "string" },
      "logo": { "type": "string" }
    },
    "required": ["companyName"]
  },
  "route": { "method": "POST", "path": "/api/customers" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
