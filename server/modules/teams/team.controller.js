import * as teamService from './team.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';

/**
 * Team Controller
 * REST API routes:
 *   router.get('/', getTeams)  // req.auth, tenantId filter
 *   router.post('/', createTeam)
 *   router.put('/:id', updateTeam)
 *   router.delete('/:id', deleteTeam)
 */

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * GET /api/teams
 * Get all teams
 */
export const getTeams = async (req, res) => {
  try {
    const teams = await teamService.getAllTeams(tenantIdFromReq(req));
    res.json(teams);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error('Error fetching teams:', error);
    res.status(500).json({ error: 'Failed to fetch teams' });
  }
};

/**
 * POST /api/teams
 * Create a new team
 */
export const createTeam = async (req, res) => {
  try {
    const userName = req.headers['x-user-name'] || 'System';
    if (!req.body || !req.body.name) {
      return res.status(400).json({ error: 'Team name is required' });
    }
    const team = await teamService.createTeam(req.body, userName, tenantIdFromReq(req));
    res.status(201).json(team);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error('Error creating team:', error);
    res.status(500).json({ error: 'Failed to create team' });
  }
};

/**
 * PUT /api/teams/:id
 * Update a team
 */
export const updateTeam = async (req, res) => {
  try {
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';
    if (!req.body || !req.body.name) {
      return res.status(400).json({ error: 'Team name is required' });
    }
    const team = await teamService.updateTeam(id, req.body, userName, tenantIdFromReq(req));
    res.json(team);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error('Error updating team:', error);
    res.status(500).json({ error: 'Failed to update team' });
  }
};

/**
 * DELETE /api/teams/:id
 * Delete a team
 */
export const deleteTeam = async (req, res) => {
  try {
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';
    await teamService.deleteTeam(id, userName, tenantIdFromReq(req));
    res.json({ message: 'Team deleted successfully' });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error('Error deleting team:', error);
    if (error.message === 'Team not found') {
      res.status(404).json({ error: 'Team not found' });
    } else {
      res.status(500).json({ error: 'Failed to delete team' });
    }
  }
};
