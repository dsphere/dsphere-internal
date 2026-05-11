/**
 * Metadata Controller
 * REST API routes:
 *   router.get('/metadata/industries', getIndustries)   // req.auth
 *   router.post('/metadata/industries', createIndustry)  // req.user, tenant_id: req
 *   router.get('/metadata/channels', getChannels)       // req.auth
 *   router.post('/metadata/channels', createChannel)    // req.user, tenantId: req
 *   router.put('/metadata/channels/:id', updateChannel) // req.auth, tenantId: req
 *   router.delete('/metadata/channels/:id', deleteChannel) // req.auth, tenantId filter
 */
import * as metadataService from './metadata.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';

export const getIndustries = async (req, res) => {
  try {
    if (!req.auth && !req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const industries = await metadataService.getIndustries();
    res.json(industries);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch industries' });
  }
};

export const getChannels = async (req, res) => {
  try {
    if (!req.auth && !req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const channels = await metadataService.getCommunicationChannels();
    res.json(channels);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch channels' });
  }
};

export const createIndustry = async (req, res) => {
  try {
    if (!req.auth && !req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    const industry = await metadataService.createIndustry(req.body, req.user?.id, tenantId);
    res.status(201).json(industry);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(400).json({ error: 'Failed to create industry' });
  }
};

export const createChannel = async (req, res) => {
  try {
    if (!req.auth && !req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    const channel = await metadataService.createChannel(req.body, req.user?.id, tenantId);
    res.status(201).json(channel);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(400).json({ error: 'Failed to create channel' });
  }
};

export const deleteChannel = async (req, res) => {
  try {
    if (!req.auth && !req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    const { id } = req.params;
    await metadataService.deleteChannel(id, tenantId);
    res.status(204).send();
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(404).json({ error: 'Channel not found' });
  }
};

export const updateChannel = async (req, res) => {
  try {
    if (!req.auth && !req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'Channel ID required' });
    }
    const channel = await metadataService.updateChannel(id, req.body, req.user?.id, tenantId);
    res.json(channel);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(404).json({ error: 'Channel not found' });
  }
};
