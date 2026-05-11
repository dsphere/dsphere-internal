import { useEffect, useState } from 'react';
import { Package, Monitor, Code, Plus, Trash2, Edit2, Save, X } from 'lucide-react';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';

interface DeliveryAsset {
  id: number;
  type: string;
  name: string;
  version?: string;
  description?: string;
  createdAt?: string;
}

const ASSET_TYPE_ICONS: Record<string, React.ReactNode> = {
  image: <Package size={16} className="text-blue-500" />,
  client: <Monitor size={16} className="text-green-500" />,
  code: <Code size={16} className="text-purple-500" />,
};

const ASSET_TYPE_KEYS: Record<string, string> = {
  image: 'deliveryCenter.assets.typeImage',
  client: 'deliveryCenter.assets.typeClient',
  code: 'deliveryCenter.assets.typeCode',
};

export default function DeliveryAssetsTab({ projectId }: { projectId: number }) {
  const [assets, setAssets] = useState<DeliveryAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingAsset, setEditingAsset] = useState<DeliveryAsset | null>(null);
  const [formData, setFormData] = useState({ type: 'image', name: '', version: '', description: '' });
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();
  const { showNotification } = useNotification();

  useEffect(() => {
    loadAssets();
  }, [projectId, selectedProductLineId]);

  async function loadAssets() {
    setLoading(true);
    try {
      const phase = await fetch(`/api/delivery-center/projects/${projectId}/delivery-phase`, {
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      }).then(r => r.json()).then(r => r.data || r);

      const outputAssets = phase?.outputs?.delivery_assets?.assets || [];
      setAssets(outputAssets);
    } catch {
      setAssets([]);
    } finally {
      setLoading(false);
    }
  }

  const handleSave = async () => {
    if (!formData.name.trim()) {
      showNotification(t('deliveryCenter.assets.nameRequired'), 'warning');
      return;
    }
    try {
      const updatedAssets = editingAsset
        ? assets.map(a => a.id === editingAsset.id ? { ...a, ...formData } : a)
        : [...assets, { id: Date.now(), ...formData }];

      await fetch(`/api/delivery-center/projects/${projectId}/delivery-phase/output`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          stage: 'delivery_assets',
          content: JSON.stringify({ assets: updatedAssets }),
        }),
      });

      showNotification(t('deliveryCenter.assets.saveSuccess'), 'success');
      setShowForm(false);
      setEditingAsset(null);
      setFormData({ type: 'image', name: '', version: '', description: '' });
      await loadAssets();
    } catch {
      showNotification(t('deliveryCenter.assets.saveFailed'), 'error');
    }
  };

  const handleDelete = async (assetId: number) => {
    const updatedAssets = assets.filter(a => a.id !== assetId);
    try {
      await fetch(`/api/delivery-center/projects/${projectId}/delivery-phase/output`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          stage: 'delivery_assets',
          content: JSON.stringify({ assets: updatedAssets }),
        }),
      });
      showNotification(t('deliveryCenter.assets.deleteSuccess'), 'success');
      await loadAssets();
    } catch {
      showNotification(t('deliveryCenter.assets.saveFailed'), 'error');
    }
  };

  const startEdit = (asset: DeliveryAsset) => {
    setEditingAsset(asset);
    setFormData({ type: asset.type, name: asset.name, version: asset.version || '', description: asset.description || '' });
    setShowForm(true);
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingAsset(null);
    setFormData({ type: 'image', name: '', version: '', description: '' });
  };

  const imageAssets = assets.filter(a => a.type === 'image');
  const clientAssets = assets.filter(a => a.type === 'client');
  const codeAssets = assets.filter(a => a.type === 'code');

  const renderAssetGroup = (title: string, type: string, items: DeliveryAsset[]) => (
    <div className="mb-6">
      <div className="flex items-center gap-2 mb-3">
        {ASSET_TYPE_ICONS[type]}
        <span className="font-medium text-gray-800">{title}</span>
        <span className="text-xs text-gray-400">({items.length})</span>
      </div>
      {items.length === 0 ? (
        <div className="text-gray-400 text-sm py-2 pl-6">{t('deliveryCenter.assets.noData')}</div>
      ) : (
        <div className="space-y-2 pl-6">
          {items.map(asset => (
            <div key={asset.id} className="flex items-center gap-3 bg-white border border-gray-200 rounded-lg px-4 py-3 group">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-gray-800 text-sm">{asset.name}</div>
                {asset.version && <div className="text-xs text-gray-500">{t('deliveryCenter.assets.version')}: {asset.version}</div>}
                {asset.description && <div className="text-xs text-gray-400 mt-0.5">{asset.description}</div>}
              </div>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <button onClick={() => startEdit(asset)} className="p-1 text-gray-400 hover:text-blue-600">
                  <Edit2 size={14} />
                </button>
                <button onClick={() => handleDelete(asset.id)} className="p-1 text-gray-400 hover:text-red-600">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  if (loading) return <div className="text-gray-500">{t('deliveryCenter.loading')}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="font-semibold">{t('deliveryCenter.assets.title')}</div>
        <button
          onClick={() => { setShowForm(true); setEditingAsset(null); setFormData({ type: 'image', name: '', version: '', description: '' }); }}
          className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
        >
          <Plus size={14} />
          {t('deliveryCenter.assets.add')}
        </button>
      </div>

      {showForm && (
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.assets.type')}</label>
              <select
                value={formData.type}
                onChange={e => setFormData(prev => ({ ...prev, type: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="image">{t(ASSET_TYPE_KEYS.image)}</option>
                <option value="client">{t(ASSET_TYPE_KEYS.client)}</option>
                <option value="code">{t(ASSET_TYPE_KEYS.code)}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.assets.name')}</label>
              <input
                type="text"
                value={formData.name}
                onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder={t('deliveryCenter.assets.namePlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.assets.version')}</label>
              <input
                type="text"
                value={formData.version}
                onChange={e => setFormData(prev => ({ ...prev, version: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="v1.0.0"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('deliveryCenter.assets.description')}</label>
              <input
                type="text"
                value={formData.description}
                onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={cancelForm} className="flex items-center gap-1 px-3 py-1.5 border border-gray-300 rounded-lg text-sm hover:bg-gray-100">
              <X size={14} /> {t('common.cancel')}
            </button>
            <button onClick={handleSave} className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">
              <Save size={14} /> {t('common.save')}
            </button>
          </div>
        </div>
      )}

      {renderAssetGroup(t(ASSET_TYPE_KEYS.image), 'image', imageAssets)}
      {renderAssetGroup(t(ASSET_TYPE_KEYS.client), 'client', clientAssets)}
      {renderAssetGroup(t(ASSET_TYPE_KEYS.code), 'code', codeAssets)}
    </div>
  );
}
