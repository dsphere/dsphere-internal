import {
    approveHrmCompensationChange,
    createHrmCompensationChange,
    createHrmPayrollInputBatch,
    deleteHrmCompensationChange,
    listHrmCompensationChanges,
    listHrmPayrollInputBatches,
    rejectHrmCompensationChange,
    updateHrmCompensationChange
} from './hrm.service.js';
import { withHrmContext } from './hrm.controller.shared.js';

export const listCompensationChanges = withHrmContext(
    async ({ ctx, req }) => listHrmCompensationChanges(ctx, req.query || {}),
    'Failed to fetch compensation changes'
);

export const createCompensationChange = withHrmContext(
    async ({ ctx, req }) => createHrmCompensationChange(ctx, req.body || {}),
    'Failed to create compensation change'
);

export const updateCompensationChange = withHrmContext(
    async ({ ctx, req }) => updateHrmCompensationChange(ctx, req.params.id, req.body || {}),
    'Failed to update compensation change'
);

export const deleteCompensationChange = withHrmContext(
    async ({ ctx, req }) => deleteHrmCompensationChange(ctx, req.params.id),
    'Failed to delete compensation change'
);

export const approveCompensationChange = withHrmContext(
    async ({ ctx, req }) => approveHrmCompensationChange(ctx, req.params.id),
    'Failed to approve compensation change'
);

export const rejectCompensationChange = withHrmContext(
    async ({ ctx, req }) => rejectHrmCompensationChange(ctx, req.params.id),
    'Failed to reject compensation change'
);

export const createPayrollInputBatch = withHrmContext(
    async ({ ctx, req }) => createHrmPayrollInputBatch(ctx, req.body || {}),
    'Failed to create payroll input batch'
);

export const listPayrollInputBatches = withHrmContext(
    async ({ ctx, req }) => listHrmPayrollInputBatches(ctx, req.query || {}),
    'Failed to fetch payroll input batches'
);
