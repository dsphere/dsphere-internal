import * as roleService from './role.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';

/**
 * Role Controller
 * REST API routes:
 *   router.get('/', getAllRoles)  // req.auth, tenantId filter
 *   router.get('/permission-catalog', getPermissionCatalog)
 *   router.get('/export/snapshot', exportRolesSnapshot)
 *   router.post('/import/snapshot', importRolesSnapshot)
 *   router.post('/', createRole)
 *   router.put('/:id', updateRole)
 *   router.delete('/:id', deleteRole)
 */

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
import { buildPermissionCatalogForRoleEditor } from '../../config/permissions.js';

/** @param {unknown} error */
function roleMutationErrorResponse(error) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const msg = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  if (code === 'PROTECTED_ROLE') {
    return { status: 400, body: { error: 'Cannot delete protected role' } };
  }
  if (code === 'ROLE_NOT_FOUND') {
    return { status: 404, body: { error: 'Role not found' } };
  }
  if (code === 'LOGGED_IN_USER_RENAME_FORBIDDEN') {
    return { status: 400, body: { error: 'Cannot rename LoggedInUser role' } };
  }
  if (code === 'RESERVED_ROLE_NAME') {
    return { status: 400, body: { error: msg || 'Reserved role name' } };
  }
  if (code === 'INVALID_ROLE_NAME') {
    return { status: 400, body: { error: msg || 'Invalid role name' } };
  }
  if (code === 'P2002') {
    return { status: 400, body: { error: 'A role with this name already exists' } };
  }
  return null;
}

export const exportRolesSnapshot = async (req, res) => {
  try {
    const data = await roleService.exportRolesSnapshot(tenantIdFromReq(req));
    res.json(data);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to export roles snapshot' });
  }
};

export const importRolesSnapshot = async (req, res) => {
  try {
    const result = await roleService.importRolesSnapshot(req.body, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    const msg = error?.message || 'Failed to import roles snapshot';
    const status = msg.startsWith('Invalid') ? 400 : 500;
    console.error(error);
    res.status(status).json({ error: msg });
  }
};

export const getAllRoles = async (req, res) => {
  try {
    const roles = await roleService.getAllRoles(tenantIdFromReq(req));
    res.json(roles);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch roles' });
  }
};

export const getPermissionCatalog = async (req, res) => {
  try {
    res.json(buildPermissionCatalogForRoleEditor());
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to load permission catalog' });
  }
};

export const createRole = async (req, res) => {
  try {
    if (!req.body || !req.body.name) {
      return res.status(400).json({ error: 'Role name is required' });
    }
    const result = await roleService.createRole(req.body, tenantIdFromReq(req));
    res.status(201).json(result);
  } catch (error) {
    const mapped = roleMutationErrorResponse(error);
    if (mapped) {
      return res.status(mapped.status).json(mapped.body);
    }
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to create role' });
  }
};

export const updateRole = async (req, res) => {
  const { id } = req.params;
  try {
    if (!req.body || !req.body.name) {
      return res.status(400).json({ error: 'Role name is required' });
    }
    const result = await roleService.updateRole(id, req.body, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    const mapped = roleMutationErrorResponse(error);
    if (mapped) {
      return res.status(mapped.status).json(mapped.body);
    }
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to update role' });
  }
};

export const deleteRole = async (req, res) => {
  const { id } = req.params;
  try {
    if (!id) {
      return res.status(400).json({ error: 'Role ID is required' });
    }
    if (req.body && req.body.protected) {
      return res.status(403).json({ error: 'Cannot delete protected role' });
    }
    const result = await roleService.deleteRole(id, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    const mapped = roleMutationErrorResponse(error);
    if (mapped) {
      return res.status(mapped.status).json(mapped.body);
    }
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to delete role' });
  }
};
