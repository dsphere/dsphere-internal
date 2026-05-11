# Leave Module API

## Planning Guidance

- The Leave module manages leave types (categories of leave like Annual Leave, Sick Leave), leave requests, and leave balances/entitlements.
- Leave types define the rules: paid/unpaid, accrual cycles, validity periods, usage restrictions.
- Leave requests are created by employees and go through an approval workflow.
- Leave balances are entitlements that track how much leave each employee has available.
- First list leave types to understand available categories before creating requests.
- For balance adjustments, ensure the userId and leaveTypeId are correctly specified.
