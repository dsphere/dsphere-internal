/**
 * Member Controller
 * REST API routes:
 *   router.get('/members', getAllMembers)                         // req.auth, tenantId filter
 *   router.get('/members/okr-directory', getOkrDirectoryMembers)   // req.auth, tenantId filter
 *   router.get('/members/simple-directory', getSimpleDirectoryMembers) // req.auth, tenantId filter
 *   router.get('/members/customer-directory', getCustomerDirectoryMembers) // req.auth, tenantId filter
 *   router.post('/members', createMember)                         // req.user, tenant_id: req
 *   router.put('/members/:id', updateMember)                     // req.auth, tenantId: req
 *   router.delete('/members/:id', deleteMember)                  // req.auth, tenantId filter
 */
import * as memberService from './member.service.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getAllMembers = async (req, res) => {
  try {
    const members = await memberService.getAllMembers(tenantIdFromReq(req));
    res.json(members);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch members' });
  }
};

export const getMembersPaginated = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const pageSize = parseInt(req.query.pageSize, 10) || 10;
    const search = req.query.search || '';
    const teamId = req.query.teamId || null;

    const result = await memberService.getAllMembers(tenantIdFromReq(req), {
      page,
      pageSize,
      search,
      teamId,
    });
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch members' });
  }
};

export const getOkrDirectoryMembers = async (req, res) => {
  try {
    const members = await memberService.getOkrDirectoryMembers(tenantIdFromReq(req));
    res.json(members);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch OKR member directory' });
  }
};

export const getSimpleDirectoryMembers = async (req, res) => {
  try {
    const members = await memberService.getSimpleDirectoryMembers(tenantIdFromReq(req));
    res.json(members);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch simple member directory' });
  }
};

export const getCustomerDirectoryMembers = async (req, res) => {
  try {
    const idsRaw = String(req.query?.ids || '').trim();
    const ids = idsRaw ? idsRaw.split(',').map((id) => id.trim()).filter(Boolean) : [];
    const members = await memberService.getCustomerDirectoryMembers(ids, tenantIdFromReq(req));
    res.json(members);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch customer member directory' });
  }
};

export const createMember = async (req, res) => {
  const userName = req.headers['x-user-name'] || 'System';
  try {
    const result = await memberService.createMember(req.body, userName, tenantIdFromReq(req));
    res.status(201).json(result);
  } catch (error) {
    // Expected client-facing outcomes: respond without logging as server errors
    if (error.code === 'MEMBER_LIMIT') {
      return res.status(403).json({
        error: error.message,
        code: error.code,
        current: error.current,
        max: error.max
      });
    }
    if (error.message === 'Email already exists') {
      return res.status(400).json({ error: error.message });
    }
    if (error.message.includes('Role')) {
      return res.status(400).json({ error: error.message });
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to create member' });
  }
};

export const updateMember = async (req, res) => {
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  try {
    const result = await memberService.updateMember(id, req.body, userName, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    console.error(error);
    // Handle role validation errors
    if (error.message.includes('Role')) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to update member' });
  }
};

export const deleteMember = async (req, res) => {
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  const actorUserId = Number.parseInt(String(req.headers['x-user-id'] || ''), 10);
  const verificationCode = String(req.body?.verificationCode || '').trim();

  if (!Number.isFinite(actorUserId) || actorUserId <= 0) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!hasApiPermissionFromReq(req, 'MEMBERS', 'DELETE')) {
    return res.status(403).json({ error: 'Access denied. Members delete permission required.' });
  }

  if (!verificationCode) {
    return res.status(400).json({ error: 'Verification code is required.' });
  }

  try {
    const result = await memberService.deleteMember(id, {
      actorUserId,
      userName,
      verificationCode,
      tenantId: tenantIdFromReq(req)
    });
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.message === 'Invalid or expired verification code.') {
      return res.status(400).json({ error: error.message });
    }
    if (error.message === 'Access denied. Admin rights required.') {
      return res.status(403).json({ error: error.message });
    }
    if (error.message === 'Unauthorized') {
      return res.status(401).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to delete member' });
  }
};
