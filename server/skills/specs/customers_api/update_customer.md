# update_customer

## Endpoint

`PUT /api/customers/:id`

## Permission

- API module permission: `CUSTOMERS` edit.

## Purpose

Update customer fields.

## Usage Guidance

- Lookup customer first, then patch only requested fields.
- `customerId` is required.

## ToolSchema

```json
{
  "name": "customers.update_customer",
  "description": "Update customer fields by id.",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": { "type": "string" },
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
    "required": ["customerId"]
  },
  "route": { "method": "PUT", "path": "/api/customers/:id" },
  "permissions": ["CUSTOMERS:EDIT"],
  "nonDelete": true,
  "enabledForAi": true
}
```
