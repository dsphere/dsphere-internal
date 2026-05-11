import * as projectService from './project.service.js';
import {
  buildSalesProjectsListAccessCtx,
  requireSalesProjectAccessOr404,
  requireProjectEventBelongsToProject,
} from './projectAccess.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getProjects = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const accessCtx = buildSalesProjectsListAccessCtx(req);
    const fields = String(req.query.fields || '').trim().toLowerCase();
    const ids = String(req.query.ids || '').trim();
    const projects = fields === 'basic'
      ? await projectService.getProjectsBasic(accessCtx, ids, tenantId)
      : await projectService.getProjects(accessCtx, tenantId);
    res.json(projects);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
};

export const getMyActiveProjectCount = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const accessCtx = buildSalesProjectsListAccessCtx(req);
    const count = await projectService.getMyActiveProjectCount(accessCtx, tenantId);
    res.json({ count });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch active project count' });
  }
};

export const getProjectsByCustomer = async (req, res) => {
  const { customerId } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const accessCtx = buildSalesProjectsListAccessCtx(req);
    const projects = await projectService.getProjectsByCustomer(accessCtx, customerId, tenantId);
    res.json(projects);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch customer projects' });
  }
};

export const getRelatedProjectCustomers = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const accessCtx = buildSalesProjectsListAccessCtx(req);
    const customers = await projectService.getRelatedProjectCustomers(accessCtx, tenantId);
    res.json(customers);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch project customers' });
  }
};

export const getProjectEvents = async (req, res) => {
  const { id } = req.params;
  try {
    if (!(await requireSalesProjectAccessOr404(req, res, id))) return;
    const filters = {};
    if (req.query.tagIds) {
      filters.tagIds = String(req.query.tagIds).split(',').filter(Boolean);
    }
    if (req.query.createdBy) {
      filters.createdBy = String(req.query.createdBy).split(',').filter(Boolean);
    }
    if (req.query.startDate) filters.startDate = req.query.startDate;
    if (req.query.endDate) filters.endDate = req.query.endDate;

    const events = await projectService.getProjectEvents(id, filters, tenantIdFromReq(req));
    res.json(events);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch project events' });
  }
};

export const createProjectEvent = async (req, res) => {
  const { id } = req.params;
  const { description } = req.body;
  const userName = req.headers['x-user-name'] || 'System';

  if (!description) {
    return res.status(400).json({ error: 'Description is required' });
  }

  try {
    if (!(await requireSalesProjectAccessOr404(req, res, id))) return;
    const newEvent = await projectService.createProjectEvent(id, req.body, userName, tenantIdFromReq(req));
    res.status(201).json(newEvent);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create event' });
  }
};

export const updateProjectEvent = async (req, res) => {
  const { id, eventId } = req.params;
  const userName = req.headers['x-user-name'] || 'System';

  try {
    if (!(await requireProjectEventBelongsToProject(req, res, id, eventId))) return;
    const updatedEvent = await projectService.updateProjectEvent(eventId, req.body, userName, tenantIdFromReq(req));
    res.json(updatedEvent);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update event' });
  }
};

export const deleteProjectEvent = async (req, res) => {
  const { id, eventId } = req.params;

  try {
    if (!(await requireProjectEventBelongsToProject(req, res, id, eventId))) return;
    const result = await projectService.deleteProjectEvent(eventId, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete event' });
  }
};

export const createProject = async (req, res) => {
  const { customerId, name } = req.body;
  const userName = req.headers['x-user-name'] || 'System';

  if (!customerId || !name) {
    return res.status(400).json({ error: 'Customer and Project Name are required' });
  }

  if (isNaN(parseInt(customerId))) {
    return res.status(400).json({ error: 'Invalid Customer ID' });
  }

  try {
    const newProject = await projectService.createProject(
      { ...req.body, actorUserId: req.headers['x-user-id'] },
      userName,
      tenantIdFromReq(req)
    );
    res.status(201).json(newProject);
  } catch (error) {
    console.error('Error creating project:', error);
    res.status(500).json({ error: 'Failed to create project', details: error.message });
  }
};

export const updateProject = async (req, res) => {
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';

  try {
    if (!(await requireSalesProjectAccessOr404(req, res, id))) return;
    const updatedProject = await projectService.updateProject(id, req.body, userName, tenantIdFromReq(req));
    res.json(updatedProject);
  } catch (error) {
    console.error(error);
    if (error.code === 'P2025') { // Prisma record not found code
      return res.status(404).json({ error: 'Project not found' });
    }
    res.status(500).json({ error: 'Failed to update project' });
  }
};

export const deleteProject = async (req, res) => {
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';

  try {
    if (!(await requireSalesProjectAccessOr404(req, res, id))) return;
    const result = await projectService.deleteProject(id, userName, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.message === 'Cannot delete project that is linked to a quote') {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to delete project' });
  }
};

// ==================== Project Event Tags ====================

export const getProjectEventTags = async (req, res) => {
  try {
    const tags = await projectService.listProjectEventTags();
    res.json(tags);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch project event tags' });
  }
};

export const createProjectEventTag = async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Tag name is required' });
  }
  try {
    const tag = await projectService.createProjectEventTag({ name: name.trim() });
    res.status(201).json(tag);
  } catch (error) {
    console.error(error);
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Tag name already exists' });
    }
    res.status(500).json({ error: 'Failed to create tag' });
  }
};

export const updateProjectEventTag = async (req, res) => {
  const { tagId } = req.params;
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Tag name is required' });
  }
  try {
    const tag = await projectService.updateProjectEventTag(tagId, { name: name.trim() });
    res.json(tag);
  } catch (error) {
    console.error(error);
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Tag name already exists' });
    }
    res.status(500).json({ error: 'Failed to update tag' });
  }
};

export const deleteProjectEventTag = async (req, res) => {
  const { tagId } = req.params;
  try {
    const result = await projectService.deleteProjectEventTag(tagId);
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete tag' });
  }
};
