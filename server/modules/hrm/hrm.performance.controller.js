import {
    createHrmPerformanceCycle,
    createHrmPerformanceReview,
    listHrmPerformanceCycles
} from './hrm.service.js';
import { withHrmContext } from './hrm.controller.shared.js';

export const listPerformanceCycles = withHrmContext(
    async ({ ctx, req }) => listHrmPerformanceCycles(ctx, req.query || {}),
    'Failed to fetch performance cycles'
);

export const createPerformanceCycle = withHrmContext(
    async ({ ctx, req }) => createHrmPerformanceCycle(ctx, req.body || {}),
    'Failed to create performance cycle'
);

export const createPerformanceReview = withHrmContext(
    async ({ ctx, req }) => createHrmPerformanceReview(ctx, req.body || {}),
    'Failed to create performance review'
);
