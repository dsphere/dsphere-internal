/**
 * License Controller
 * REST API routes:
 *   router.post('/licenses/resource-versions', licenseController.importResourceVersion)    // req.user, tenant_id: req
 *   router.get('/licenses/resource-versions', licenseController.listResourceVersions)    // req.auth, tenantId filter
 *   router.get('/licenses/resource-versions/:id', licenseController.getResourceVersion)  // req.auth, tenantId filter
 *   router.put('/licenses/resource-versions/:id', licenseController.updateResourceVersion) // req.auth, tenantId: req
 *   router.delete('/licenses/resource-versions/:id', licenseController.deleteResourceVersion) // req.auth, tenantId filter
 *   router.get('/licenses/presets', licenseController.listLicensePresets)              // req.auth, tenantId filter
 *   router.post('/licenses/presets', licenseController.createLicensePreset)            // req.user, tenant_id: req
 *   router.put('/licenses/presets/:id', licenseController.updateLicensePreset)         // req.auth, tenantId: req
 *   router.delete('/licenses/presets/:id', licenseController.deleteLicensePreset)     // req.auth, tenantId filter
 *   router.get('/licenses/records', licenseController.listLicenseRecords)              // req.auth, tenantId filter
 *   router.post('/licenses/records', licenseController.createLicenseRecord)            // req.user, tenant_id: req
 *   router.put('/licenses/records/:id', licenseController.updateLicenseRecord)        // req.auth, tenantId: req
 *   router.delete('/licenses/records/:id', licenseController.deleteLicenseRecord)     // req.auth, tenantId filter
 *   router.get('/licenses/records/:id/download', licenseController.downloadLicenseRecord) // req.auth
 *   router.post('/licenses/import-txt', licenseController.importLicenseFromTxt)       // req.user, tenant_id: req
 */
import { licenseService } from './license.service.js';
import { decryptLicense, generateLicense } from '../../license/lib/dsphere_license.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';

const reqTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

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

export const licenseController = {
  async importResourceVersion(req, res) {
    try {
      const { 
        version, 
        description, 
        menu_json, 
        strategy_json, 
        feature_json, 
        all_feature_json, 
        feature_group_json 
      } = req.body;

      if (!version) {
        return res.status(400).json({ error: 'Version is required' });
      }

      // Basic validation
      if (!all_feature_json) {
        return res.status(400).json({ error: 'AllFeature.json is required' });
      }

      // Deep validation for mutex rules
      try {
          // Check if all_feature_json is a string and parse it, or use it directly if it's already an object
          const allFeatures = typeof all_feature_json === 'string' ? JSON.parse(all_feature_json) : all_feature_json;
          
          // Verify structure - check for mutexEl if it's a standard feature config
          // Note: Structure varies, but we want to ensure it's valid JSON at minimum
          if (!allFeatures || typeof allFeatures !== 'object') {
             throw new Error('Invalid AllFeature.json format');
          }
      } catch (e) {
          return res.status(400).json({ error: 'Invalid AllFeature.json: ' + e.message });
      }

      const created_by = req.headers['x-user-name'] || 'Unknown';

      const result = await licenseService.createResourceVersion({
        version,
        description,
        menu_json,
        strategy_json,
        feature_json,
        all_feature_json,
        feature_group_json,
        created_by
      }, reqTenantId(req));

      res.status(201).json(result);
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Import Resource Version Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async listResourceVersions(req, res) {
    try {
      const list = await licenseService.getResourceVersions(reqTenantId(req));
      res.json(list);
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('List Resource Versions Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async getResourceVersion(req, res) {
    try {
      const { id } = req.params;
      const item = await licenseService.getResourceVersionById(id, reqTenantId(req));
      if (!item) {
        return res.status(404).json({ error: 'Version not found' });
      }
      res.json(item);
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Get Resource Version Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async updateResourceVersion(req, res) {
    try {
      const { id } = req.params;
      const {
        version,
        description,
        menu_json,
        strategy_json,
        feature_json,
        all_feature_json,
        feature_group_json,
        forceOverwrite,
        renameOnly,
      } = req.body;
      if (!version) {
        return res.status(400).json({ error: 'Version is required for save' });
      }
      const result = await licenseService.updateResourceVersion(
        id,
        {
          version,
          description,
          menu_json,
          strategy_json,
          feature_json,
          all_feature_json,
          feature_group_json,
        },
        { forceOverwrite: forceOverwrite === true, renameOnly: renameOnly === true },
        reqTenantId(req)
      );
      res.json(result);
    } catch (error) {
      if (error.code === 'VERSION_EXISTS') {
        return res.status(409).json({
          error: error.message,
          code: 'VERSION_EXISTS',
          existingId: error.existingId,
        });
      }
      reportErrorToSystemLog(error, req);
      console.error('Update Resource Version Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async listLicensePresets(req, res) {
    try {
      const items = await licenseService.listLicensePresets(reqTenantId(req));
      const result = items.map((item) => ({
        id: item.id,
        name: item.name,
        resourceVersionId: item.resource_version_id,
        resourceVersion: item.resource_version || '',
        configJson: item.config_json || null,
        createdBy: item.created_by || '',
        createdAt: item.created_at ? item.created_at.toISOString() : null,
      }));
      res.json(result);
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('List License Presets Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async createLicensePreset(req, res) {
    try {
      const { name, version, configJson } = req.body;

      if (!name) {
        return res.status(400).json({ error: 'Name is required' });
      }
      if (!version) {
        return res.status(400).json({ error: 'Version is required' });
      }

      const createdBy = req.headers['x-user-name'] || 'Unknown';

      const item = await licenseService.createLicensePreset({
        name,
        version,
        configJson,
        createdBy,
      }, reqTenantId(req));

      res.status(201).json({
        id: item.id,
        name: item.name,
        resourceVersionId: item.resource_version_id,
        resourceVersion: item.resource_version || '',
        configJson: item.config_json || null,
        createdBy: item.created_by || '',
        createdAt: item.created_at ? item.created_at.toISOString() : null,
      });
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Create License Preset Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async deleteLicensePreset(req, res) {
    try {
      const { id } = req.params;
      await licenseService.deleteLicensePreset(id, reqTenantId(req));
      res.json({ success: true });
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Delete License Preset Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async updateLicensePreset(req, res) {
    try {
      const { id } = req.params;
      const { name, version, configJson } = req.body;

      const item = await licenseService.updateLicensePreset(id, {
        name,
        version,
        configJson,
      }, reqTenantId(req));

      res.json({
        id: item.id,
        name: item.name,
        resourceVersionId: item.resource_version_id,
        resourceVersion: item.resource_version || '',
        configJson: item.config_json || null,
        createdBy: item.created_by || '',
        createdAt: item.created_at ? item.created_at.toISOString() : null,
      });
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Update License Preset Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async deleteResourceVersion(req, res) {
      try {
          const { id } = req.params;
          await licenseService.deleteResourceVersion(id, reqTenantId(req));
          res.json({ success: true });
      } catch (error) {
          reportErrorToSystemLog(error, req);
          console.error('Delete Resource Version Error:', error);
          res.status(500).json({ error: error.message });
      }
  },

  async listLicenseRecords(req, res) {
    try {
      const records = await licenseService.listLicenseRecords(reqTenantId(req));
      const result = records.map(mapLicenseRecordToDto);
      res.json(result);
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('List License Records Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async createLicenseRecord(req, res) {
    try {
      const {
        version,
        customerName,
        contractNumber,
        type,
        validFrom,
        validUntil,
        maxUsers,
        maxOrgs,
        status,
        configJson,
        licenseKey,
      } = req.body;

      const createdBy = req.headers['x-user-name'] || 'Unknown';

      const record = await licenseService.createLicenseRecord({
        version,
        customerName,
        contractNumber,
        type,
        validFrom,
        validUntil,
        maxUsers,
        maxOrgs,
        status,
        configJson,
        licenseKey,
        createdBy,
      }, reqTenantId(req));

      res.status(201).json(mapLicenseRecordToDto(record));
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Create License Record Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async updateLicenseRecord(req, res) {
    try {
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
        status,
        configJson,
        licenseKey,
      } = req.body;

      const record = await licenseService.updateLicenseRecord(id, {
        version,
        customerName,
        contractNumber,
        type,
        validFrom,
        validUntil,
        maxUsers,
        maxOrgs,
        status,
        configJson,
        licenseKey,
      }, reqTenantId(req));

      res.json(mapLicenseRecordToDto(record));
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Update License Record Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async deleteLicenseRecord(req, res) {
    try {
      const { id } = req.params;
      await licenseService.deleteLicenseRecord(id, reqTenantId(req));
      res.json({ success: true });
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Delete License Record Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async downloadLicenseRecord(req, res) {
    try {
      const { id } = req.params;
      const record = await licenseService.getLicenseRecordById(id, reqTenantId(req));

      if (!record) {
        return res.status(404).json({ error: 'License record not found' });
      }

      const systemName = record.customer_name || 'license';
      const versionCode = record.resource_version || 'unknown';

      const formatDate = (d) => {
        if (!d) return '00000000';
        const date = d instanceof Date ? d : new Date(d);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}${month}${day}`;
      };

      const beginStr = formatDate(record.valid_from);
      const endStr = formatDate(record.valid_until);

      const rowKey = record.license_key || record.customer_name || '';

      let licenseCodeBase64 = '';

      if (record.config_json) {
        try {
          const generated = generateLicense(rowKey, {
            version: 'v2.0.json',
            licenseObject: record.config_json,
          });
          licenseCodeBase64 = generated.licenseCode;
        } catch (e) {
          reportErrorToSystemLog(e, req);
          console.error('Failed to generate license code from config_json:', e);
        }
      }

      if (!licenseCodeBase64 && record.license_key) {
        licenseCodeBase64 = record.license_key;
      }

      if (!licenseCodeBase64) {
        return res.status(400).json({ error: 'This license does not have an associated license file' });
      }

      const safeSystemName = String(systemName).replace(/[\\/:*?"<>|]/g, '_');
      const filename = `${safeSystemName}_v${versionCode}_${beginStr}-${endStr}.txt`;

      const contentLines = [
        `营业执照编码: ${rowKey}`,
        `证书内容: ${licenseCodeBase64}`,
      ];
      const content = contentLines.join('\n');

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`
      );
      res.send(content);
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Download License Record Error:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async importLicenseFromTxt(req, res) {
    try {
      const { txtContent, filename } = req.body;

      if (!txtContent || typeof txtContent !== 'string') {
        return res.status(400).json({ error: 'txtContent is required' });
      }

      const lines = txtContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        return res.status(400).json({ error: 'Invalid license file content' });
      }

      const parseValue = (line) => {
        const parts = line.split(/[:：]/);
        if (parts.length < 2) {
          throw new Error(`无法从行中解析值: ${line}`);
        }
        return parts.slice(1).join(':').trim();
      };

      const rowKey = parseValue(lines[0]);
      const licenseCodeBase64 = parseValue(lines[1]);

      const result = decryptLicense(rowKey, licenseCodeBase64);

      const createdBy = req.headers['x-user-name'] || 'Unknown';

      let validFrom = null;
      let validUntil = null;
      let maxUsers = null;

      if (result.version === 'v1.0') {
        validFrom = result.begin || null;
        validUntil = result.end || null;
        maxUsers = result.maxCount != null ? result.maxCount : null;
      } else if (result.version === 'v2.0.json') {
        const lic = result.license || {};
        if (lic.begin) {
          validFrom = new Date(lic.begin).toISOString();
        }
        if (lic.end) {
          validUntil = new Date(lic.end).toISOString();
        }
        if (typeof lic.maxEmpAmount === 'number') {
          maxUsers = lic.maxEmpAmount;
        }
      }

      const latestResource = await licenseService.getLatestResourceVersion(reqTenantId(req));
      if (!latestResource) {
        throw new Error('No license resource versions found. Please import a resource version first.');
      }

      let normalizedFileCustomerName = null;
      if (filename && typeof filename === 'string') {
        const base = filename.replace(/\.txt$/i, '');
        const idx = base.indexOf('_v');
        const rawName = idx > 0 ? base.slice(0, idx) : base;
        const trimmed = rawName.trim();
        if (trimmed) {
          normalizedFileCustomerName = trimmed;
        }
      }

      let resolvedCustomerName = result.key;
      if (normalizedFileCustomerName) {
        try {
          const customers = await licenseService.getAllCustomersForLicense(reqTenantId(req));
          const norm = (v) => (v || '').trim().toLowerCase();
          const target = norm(normalizedFileCustomerName);
          const found = customers.find((c) => {
            return norm(c.short_name) === target || norm(c.company_name) === target;
          });
          if (!found) {
            return res.status(400).json({ error: 'No matching customer found for license filename' });
          }
          resolvedCustomerName = found.short_name || found.company_name || resolvedCustomerName;
        } catch (e) {
          reportErrorToSystemLog(e, req);
          console.error('Failed to resolve customer from filename', e);
        }
      }

      await licenseService.createLicenseRecord({
        version: latestResource.version,
        customerName: resolvedCustomerName,
        contractNumber: null,
        type: 'Production',
        validFrom,
        validUntil,
        maxUsers,
        maxOrgs: null,
        status: 'Active',
        configJson: result.license || null,
        licenseKey: rowKey,
        createdBy,
      }, reqTenantId(req));

      res.json({
        rowKey,
        licenseCode: licenseCodeBase64,
        result,
      });
    } catch (error) {
      reportErrorToSystemLog(error, req);
      console.error('Import License From Txt Error:', error);
      res.status(500).json({ error: error.message });
    }
  },
};
