# Counterparties API

## Base

- `/api/counterparty-entities`

## AI Enabled Skills

- `counterparties.list_entities`
- `counterparties.list_for_expense`
- `counterparties.get_entity`
- `counterparties.create_entity`
- `counterparties.update_entity`
- `counterparties.list_accounts`
- `counterparties.create_account`
- `counterparties.update_account`

## Planning Guidance

- Use `list_for_expense` when picking payees for expense or loan flows.
- Use `list_entities` and `list_accounts` to resolve IDs before updates.
- Avoid delete automation by default.
