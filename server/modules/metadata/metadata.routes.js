import express from 'express';
import { requireApiPermission } from '../../middleware/pageAccess.js';
import { requireTenantContext } from '../../middleware/requireTenantContext.js';
import { getIndustries, getChannels } from './metadata.controller.js';

const router = express.Router();

/** Apply only to these routes — not `router.use` on the whole `/api` mount, or every `/api/*` path (e.g. `POST /api/auth/send-code`) would hit CUSTOMERS gate before `auth` routes. */
const customersReadGate = requireApiPermission('CUSTOMERS');

router.get('/industries', requireTenantContext, customersReadGate, getIndustries);
router.get('/channels', requireTenantContext, customersReadGate, getChannels);

export default router;
