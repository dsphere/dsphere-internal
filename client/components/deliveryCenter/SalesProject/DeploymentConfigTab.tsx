import { useEffect, useState } from 'react';
import { Save, Server, Globe, Database } from 'lucide-react';
import { deliveryProcessApi } from '../api/deliveryProcessApi';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';

interface DeploymentConfig {
  dbHost: string;
  dbPort: string;
  dbName: string;
  redisHost: string;
  redisPort: string;
  domain: string;
  sslEnabled: boolean;
  middleware: string;
  notes: string;
}

const DEFAULT_CONFIG: DeploymentConfig = {
  dbHost: '', dbPort: '3306', dbName: '',
  redisHost: '', redisPort: '6379',
  domain: '', sslEnabled: false, middleware: '', notes: ''
};

export default function DeploymentConfigTab({ projectId }: { projectId: number }) {
  const [config, setConfig] = useState<DeploymentConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { t } = useLanguage();
  const { showNotification } = useNotification();

  useEffect(() => {
    loadConfig();
  }, [projectId]);

  async function loadConfig() {
    setLoading(true);
    try {
      const phase = await deliveryProcessApi.getDeliveryPhase(projectId);
      const raw = phase?.outputs?.deployment_config?.markdown_doc;
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          setConfig({ ...DEFAULT_CONFIG, ...parsed });
        } catch {
          setConfig({ ...DEFAULT_CONFIG, notes: raw });
        }
      }
    } catch {
      // Phase not available yet
    } finally {
      setLoading(false);
    }
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      await deliveryProcessApi.updateStageOutput(
        projectId,
        'deployment_config',
        JSON.stringify(config, null, 2)
      );
      showNotification(t('deliveryCenter.deploymentConfig.saveSuccess'), 'success');
    } catch {
      showNotification(t('deliveryCenter.deploymentConfig.saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateField = (field: keyof DeploymentConfig, value: any) => {
    setConfig(prev => ({ ...prev, [field]: value }));
  };

  if (loading) return <div className="text-gray-500">{t('deliveryCenter.loading')}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="font-semibold">{t('deliveryCenter.deploymentConfig.title')}</div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm disabled:opacity-50"
        >
          <Save size={16} />
          {saving ? t('common.saving') : t('common.save')}
        </button>
      </div>

      <div className="space-y-6">
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 px-4 py-3 border-b border-gray-200 flex items-center gap-2">
            <Database size={16} className="text-blue-500" />
            <span className="font-medium text-gray-700">{t('deliveryCenter.deploymentConfig.database')}</span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Host</label>
              <input
                type="text"
                value={config.dbHost}
                onChange={e => updateField('dbHost', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="192.168.1.100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Port</label>
              <input
                type="text"
                value={config.dbPort}
                onChange={e => updateField('dbPort', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="3306"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.deploymentConfig.dbName')}</label>
              <input
                type="text"
                value={config.dbName}
                onChange={e => updateField('dbName', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 px-4 py-3 border-b border-gray-200 flex items-center gap-2">
            <Server size={16} className="text-red-500" />
            <span className="font-medium text-gray-700">Redis</span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Host</label>
              <input
                type="text"
                value={config.redisHost}
                onChange={e => updateField('redisHost', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="192.168.1.100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Port</label>
              <input
                type="text"
                value={config.redisPort}
                onChange={e => updateField('redisPort', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="6379"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 px-4 py-3 border-b border-gray-200 flex items-center gap-2">
            <Globe size={16} className="text-green-500" />
            <span className="font-medium text-gray-700">{t('deliveryCenter.deploymentConfig.domain')}</span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.deploymentConfig.domain')}</label>
              <input
                type="text"
                value={config.domain}
                onChange={e => updateField('domain', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="app.example.com"
              />
            </div>
            <div className="flex items-end gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.sslEnabled}
                  onChange={e => updateField('sslEnabled', e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                />
                <span className="text-sm text-gray-700">SSL / HTTPS</span>
              </label>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
            <span className="font-medium text-gray-700">{t('deliveryCenter.deploymentConfig.middleware')}</span>
          </div>
          <div className="p-4">
            <input
              type="text"
              value={config.middleware}
              onChange={e => updateField('middleware', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Nginx, Kafka, etc."
            />
          </div>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
            <span className="font-medium text-gray-700">{t('deliveryCenter.deploymentConfig.notes')}</span>
          </div>
          <div className="p-4">
            <textarea
              value={config.notes}
              onChange={e => updateField('notes', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              rows={4}
              placeholder={t('deliveryCenter.deploymentConfig.notesPlaceholder')}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
