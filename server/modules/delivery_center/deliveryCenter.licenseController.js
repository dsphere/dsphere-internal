/**
 * License Controller for delivery_center module.
 * REST API routes:
 *   GET    /licenses                     - listLicenses
 *   GET    /licenses/:id                 - getLicense
 *   POST   /licenses                     - createLicense
 *   PUT    /licenses/:id                 - updateLicense
 *   DELETE /licenses/:id                 - deleteLicense
 *   POST   /licenses/:id/extend          - extendLicense
 *   GET    /licenses/:id/download        - downloadLicense
 *   POST   /licenses/import-txt          - importLicenseTxt
 *   GET    /licenses/resources           - listResources
 *   POST   /licenses/resources           - importResource
 *   GET    /licenses/presets             - listPresets
 *   POST   /licenses/presets             - createPreset
 *   PUT    /licenses/presets/:id         - updatePreset
 *   DELETE /licenses/presets/:id         - deletePreset
 */

import { licenseService } from './deliveryCenter.licenseService.js';
import { formatLicenseRecord } from './deliveryCenter.licenseFormatter.js';
import { generateLicense } from '../../license/lib/dsphere_license.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const getUserId = (req) => req.auth?.userId;

const mapLicenseRecordToDto = (record) => ({
  id: record.id,
  customerName: record.customer_name,
  resourceVersion: record.resource_version || '',
  resourceVersionId: record.resource_version_id,
  type: record.type || '',
  validFrom: record.valid_from ? record.valid_from.toISOString().split('T')[0] : '',
  validUntil: record.valid_until ? record.valid_until.toISOString().split('T')[0] : '',
  status: record.status || '',
  maxUsers: record.max_users ?? 0,
  maxOrgs: record.max_orgs ?? 0,
  configJson: record.config_json || null,
  licenseKey: record.license_key || '',
});

const licenseController = {
  async listLicenses(req, res) {
    const tenantId = getTenantId(req);
    const { product_line_id, customer_name, type } = req.query;
    try {
      const records = await licenseService.list(tenantId, product_line_id, { customerName: customer_name, type });
      const formatted = records.map(formatLicenseRecord);
      res.json({ code: 0, data: formatted });
    } catch (e) {
      console.error('[listLicenses]', e);
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async getLicense(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    try {
      const record = await licenseService.getById(tenantId, id);
      if (!record) {
        return res.status(404).json({ code: 404, message: 'License not found' });
      }
      res.json({ code: 0, data: formatLicenseRecord(record) });
    } catch (e) {
      console.error('[getLicense]', e);
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async createLicense(req, res) {
    const tenantId = getTenantId(req);
    const userId = getUserId(req);
    const {
      version,
      customerName,
      contractNumber,
      type,
      validFrom,
      validUntil,
      maxUsers,
      maxOrgs,
      configJson,
      licenseKey,
      status,
    } = req.body;
    try {
      const record = await licenseService.create(tenantId, {
        version,
        customerName,
        contractNumber,
        type,
        validFrom,
        validUntil,
        maxUsers,
        maxOrgs,
        configJson,
        licenseKey,
        status,
        createdBy: String(userId || 'Unknown'),
      });
      res.status(201).json({ code: 0, data: mapLicenseRecordToDto(record) });
    } catch (e) {
      console.error('[createLicense]', e);
      if (e.message === 'customerName is required' || e.message.includes('Tenant context') || e.message.includes('validUntil must be')) {
        return res.status(400).json({ code: 400, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async updateLicense(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const {
      version,
      customerName,
      contractNumber,
      type,
      validFrom,
      validUntil,
      maxUsers,
      maxOrgs,
      configJson,
      licenseKey,
      status,
    } = req.body;
    try {
      const record = await licenseService.update(tenantId, id, {
        version,
        customerName,
        contractNumber,
        type,
        validFrom,
        validUntil,
        maxUsers,
        maxOrgs,
        configJson,
        licenseKey,
        status,
      });
      res.json({ code: 0, data: mapLicenseRecordToDto(record) });
    } catch (e) {
      console.error('[updateLicense]', e);
      if (e.message === 'License record not found') {
        return res.status(404).json({ code: 404, message: e.message });
      }
      if (e.message.includes('cannot be negative') || e.message.includes('validUntil must be')) {
        return res.status(400).json({ code: 400, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async deleteLicense(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    try {
      const result = await licenseService.delete(tenantId, id);
      res.json({ code: 0, data: result });
    } catch (e) {
      console.error('[deleteLicense]', e);
      if (e.message === 'License record not found') {
        return res.status(404).json({ code: 404, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async extendLicense(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const { newValidUntil } = req.body;
    try {
      const record = await licenseService.extend(tenantId, id, newValidUntil);
      res.json({ code: 0, data: mapLicenseRecordToDto(record) });
    } catch (e) {
      console.error('[extendLicense]', e);
      if (e.message === 'License record not found') {
        return res.status(404).json({ code: 404, message: e.message });
      }
      if (e.message === 'Invalid date format for newValidUntil' || e.message === 'newValidUntil is required' || e.message === 'newValidUntil cannot be in the past') {
        return res.status(400).json({ code: 400, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async downloadLicense(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    try {
      const record = await licenseService.download(tenantId, id);
      if (!record) {
        return res.status(404).json({ code: 404, message: 'License not found' });
      }

      const systemName = record.customerName || 'license';
      const versionCode = record.version || 'unknown';

      const formatDate = (d) => {
        if (!d) return '00000000';
        const date = d instanceof Date ? d : new Date(d);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}${month}${day}`;
      };

      const beginStr = formatDate(record.validFrom);
      const endStr = formatDate(record.validUntil);

      const rowKey = record.licenseKey || record.customerName || '';

      let licenseCodeBase64 = '';

      if (record.configJson) {
        try {
          // configJson from $queryRawUnsafe is a JSON string, not an object
          const generated = generateLicense(rowKey, {
            version: 'v2.0.json',
            licenseJson: record.configJson,
          });
          licenseCodeBase64 = generated.licenseCode;
        } catch (e) {
          console.error('Failed to generate license code from config_json:', e);
        }
      }

      if (!licenseCodeBase64 && record.licenseKey) {
        licenseCodeBase64 = record.licenseKey;
      }

      if (!licenseCodeBase64) {
        return res.status(400).json({ code: 400, message: 'This license does not have an associated license file' });
      }

      const safeSystemName = String(systemName).replace(/[\\/:*?"<>|]/g, '_');
      const filename = `${safeSystemName}_v${versionCode}_${beginStr}-${endStr}.txt`;

      const contentLines = [
        `营业执照编码: ${rowKey}`,
        `证书内容: ${licenseCodeBase64}`,
      ];

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`
      );
      res.send(contentLines.join('\n'));
    } catch (e) {
      console.error('[downloadLicense]', e);
      if (e.message === 'License record not found') {
        return res.status(404).json({ code: 404, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async importLicenseTxt(req, res) {
    const tenantId = getTenantId(req);
    const { txtContent } = req.body;
    try {
      const record = await licenseService.importTxt(tenantId, txtContent);
      res.status(201).json({ code: 0, data: mapLicenseRecordToDto(record) });
    } catch (e) {
      console.error('[importLicenseTxt]', e);
      if (e.message === 'Invalid TXT content' || e.message.includes('Version is required') || e.message === 'Tenant context is required') {
        return res.status(400).json({ code: 400, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async listResources(req, res) {
    const tenantId = getTenantId(req);
    const { product_line_id } = req.query;
    try {
      const resources = await licenseService.listResources(tenantId, product_line_id);
      res.json({ code: 0, data: resources });
    } catch (e) {
      console.error('[listResources]', e);
      if (e.message.includes('Tenant context is required') || e.message.includes('not found or access denied')) {
        return res.status(403).json({ code: 403, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async getResourceVersion(req, res) {
    const tenantId = getTenantId(req);
    const { versionId } = req.params;
    const { product_line_id } = req.query;
    try {
      const resource = await licenseService.getResourceVersion(tenantId, product_line_id, versionId);
      if (!resource) {
        return res.status(404).json({ code: 404, message: 'Resource version not found' });
      }
      res.json({ code: 0, data: resource });
    } catch (e) {
      console.error('[getResourceVersion]', e);
      if (e.message === 'product_line_id is required') {
        return res.status(400).json({ code: 400, message: e.message });
      }
      if (e.message.includes('Tenant context is required') || e.message.includes('not found or access denied')) {
        return res.status(403).json({ code: 403, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async importResource(req, res) {
    const tenantId = getTenantId(req);
    const userId = getUserId(req);
    const { product_line_id } = req.query;
    const {
      version,
      description,
      menu_json,
      strategy_json,
      feature_json,
      all_feature_json,
      feature_group_json,
    } = req.body;
    try {
      const resource = await licenseService.importResource(tenantId, product_line_id, {
        version,
        description,
        menu_json,
        strategy_json,
        feature_json,
        all_feature_json,
        feature_group_json,
        created_by: String(userId || 'Unknown'),
      });
      res.status(201).json({ code: 0, data: resource });
    } catch (e) {
      console.error('[importResource]', e);
      if (e.message.includes('Tenant context is required') || e.message.includes('not found or access denied')) {
        return res.status(403).json({ code: 403, message: e.message });
      }
      if (e.message.includes('already exists')) {
        return res.status(409).json({ code: 409, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async listPresets(req, res) {
    const tenantId = getTenantId(req);
    try {
      const presets = await licenseService.listPresets(tenantId);
      res.json({ code: 0, data: presets });
    } catch (e) {
      console.error('[listPresets]', e);
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async createPreset(req, res) {
    const tenantId = getTenantId(req);
    const userId = getUserId(req);
    const { name, version, configJson } = req.body;
    try {
      const preset = await licenseService.createPreset(tenantId, {
        name,
        version,
        configJson,
        createdBy: String(userId || 'Unknown'),
      });
      res.status(201).json({ code: 0, data: preset });
    } catch (e) {
      console.error('[createPreset]', e);
      if (e.message.includes('not found')) {
        return res.status(400).json({ code: 400, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async updatePreset(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const { name, version, configJson } = req.body;
    try {
      const preset = await licenseService.updatePreset(tenantId, id, {
        name,
        version,
        configJson,
      });
      res.json({ code: 0, data: preset });
    } catch (e) {
      console.error('[updatePreset]', e);
      if (e.message === 'Preset not found') {
        return res.status(404).json({ code: 404, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async deletePreset(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    try {
      const result = await licenseService.deletePreset(tenantId, id);
      res.json({ code: 0, data: result });
    } catch (e) {
      console.error('[deletePreset]', e);
      if (e.message === 'Preset not found') {
        return res.status(404).json({ code: 404, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },
};

export { licenseController };
