import * as agencyService from './agency.service.js';
import { formatAgency, formatAgencyContact } from './agency.formatter.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

// --- Agencies ---

export const getAgencies = async (req, res) => {
  try {
    const userName = req.headers['x-user-name'];
    if (!userName) return res.status(401).json({ error: 'Unauthorized' });

    const tenant_id = getTenantId(req);
    const agencies = await agencyService.getAllAgencies(userName, tenant_id);
    const formatted = agencies.map(formatAgency);
    res.json(formatted);
  } catch (error) {
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    console.error('Error fetching agencies:', error);
    res.status(500).json({ error: 'Failed to fetch agencies' });
  }
};

export const createAgency = async (req, res) => {
  try {
    const userName = req.headers['x-user-name'] || 'System';
    const tenant_id = getTenantId(req);
    const newAgency = await agencyService.createAgency(req.body, userName, tenant_id);
    
    // The original code returns a specific structure constructed manually. 
    // We should return the formatted agency, but verify if the frontend expects empty contacts array immediately.
    // Our service returns the prisma object, which might not have agency_contacts loaded if not included in create return (Prisma create returns object).
    // Let's format it.
    
    // The original code constructs the response manually with compatibility fields.
    // formatAgency handles compatibility fields.
    
    res.status(201).json(formatAgency({ ...newAgency, agency_contacts: [] }));
  } catch (error) {
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    console.error('Error creating agency:', error);
    res.status(500).json({ error: 'Failed to create agency' });
  }
};

export const updateAgency = async (req, res) => {
  try {
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';
    const tenant_id = getTenantId(req);
    
    const updatedAgency = await agencyService.updateAgency(id, req.body, userName, tenant_id);
    
    // Original code returns manually constructed object.
    res.json(formatAgency({ ...updatedAgency, agency_contacts: [] })); 
  } catch (error) {
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    console.error('Error updating agency:', error);
    res.status(500).json({ error: 'Failed to update agency' });
  }
};

export const deleteAgency = async (req, res) => {
  try {
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';
    const tenant_id = getTenantId(req);
    
    const success = await agencyService.deleteAgency(id, userName, tenant_id);
    
    if (!success) {
      return res.status(404).json({ error: 'Agency not found' });
    }

    res.json({ message: 'Agency deleted successfully' });
  } catch (error) {
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    console.error('Error deleting agency:', error);
    res.status(500).json({ error: 'Failed to delete agency' });
  }
};

// --- Agency Contacts ---

export const createAgencyContact = async (req, res) => {
  try {
    const { id } = req.params; // Agency ID
    const tenant_id = getTenantId(req);
    const newContact = await agencyService.createAgencyContact(id, req.body, tenant_id);
    res.status(201).json(formatAgencyContact(newContact));
  } catch (error) {
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    console.error('Error creating agency contact:', error);
    res.status(500).json({ error: 'Failed to create agency contact' });
  }
};

export const updateAgencyContact = async (req, res) => {
  try {
    const { id } = req.params; // Contact ID
    const userName = req.headers['x-user-name'] || 'System';
    const tenant_id = getTenantId(req);
    
    const updatedContact = await agencyService.updateAgencyContact(id, req.body, userName, tenant_id);
    res.json(formatAgencyContact(updatedContact));
  } catch (error) {
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    console.error('Error updating agency contact:', error);
    res.status(500).json({ error: 'Failed to update agency contact' });
  }
};

export const deleteAgencyContact = async (req, res) => {
  try {
    const { id } = req.params; // Contact ID
    const userName = req.headers['x-user-name'] || 'System';
    const tenant_id = getTenantId(req);
    
    const success = await agencyService.deleteAgencyContact(id, userName, tenant_id);
    
    if (!success) {
      return res.status(404).json({ error: 'Agency contact not found' });
    }

    res.json({ message: 'Agency contact deleted successfully' });
  } catch (error) {
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    console.error('Error deleting agency contact:', error);
    res.status(500).json({ error: 'Failed to delete agency contact' });
  }
};
