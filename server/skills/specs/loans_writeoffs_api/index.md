# Loans Writeoffs API

## Base

- `/api/finance/employee-loans`

## AI Enabled Skills

- `loans_writeoffs.list_advances`
- `loans_writeoffs.get_advance`
- `loans_writeoffs.create_advance`
- `loans_writeoffs.update_advance`
- `loans_writeoffs.submit_advance`
- `loans_writeoffs.withdraw_advance`
- `loans_writeoffs.approve_advance`
- `loans_writeoffs.reject_advance`
- `loans_writeoffs.confirm_advance_paid`
- `loans_writeoffs.list_eligible_advances`
- `loans_writeoffs.list_writeoffs`
- `loans_writeoffs.get_writeoff`
- `loans_writeoffs.create_writeoff`
- `loans_writeoffs.update_writeoff`
- `loans_writeoffs.submit_writeoff`
- `loans_writeoffs.withdraw_writeoff`
- `loans_writeoffs.approve_writeoff`
- `loans_writeoffs.reject_writeoff`
- `loans_writeoffs.generate_advance_pdf`
- `loans_writeoffs.generate_writeoff_pdf`

## Planning Guidance

- Use list/get skills first to confirm IDs and current workflow status before submit/approve/reject actions.
- Use eligible-advances lookup before creating writeoffs.
- PDF skills return direct download paths rather than binary payloads.
