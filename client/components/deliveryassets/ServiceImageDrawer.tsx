import React, { useEffect, useState } from 'react';
import { Save, Server } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { SERVICE_NAME_OPTIONS, ENV_OPTIONS, type ServiceImage } from './serviceImageConstants';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingItem: ServiceImage | null;
}

const EMPTY_FORM = {
  service_name: '',
  image_tag: '',
  source_branch: '',
  environments: [] as string[],
  registry_url: '',
  description: '',
};

const ServiceImageDrawer: React.FC<Props> = ({ isOpen, onClose, onSaved, editingItem }) => {
  const { t } = useLanguage();
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (editingItem) {
        setForm({
          service_name: editingItem.service_name || '',
          image_tag: editingItem.image_tag || '',
          source_branch: editingItem.source_branch || '',
          environments: Array.isArray(editingItem.environments) ? editingItem.environments : [],
          registry_url: editingItem.registry_url || '',
          description: editingItem.description || '',
        });
      } else {
        setForm({ ...EMPTY_FORM });
      }
    }
  }, [isOpen, editingItem]);

  const toggleEnv = (env: string) => {
    setForm(prev => ({
      ...prev,
      environments: prev.environments.includes(env)
        ? prev.environments.filter(e => e !== env)
        : [...prev.environments, env],
    }));
  };

  const handleSave = async () => {
    if (!form.service_name || !form.image_tag) return;
    setSaving(true);
    try {
      const payload = {
        service_name: form.service_name,
        image_tag: form.image_tag,
        source_branch: form.source_branch || null,
        environments: form.environments.length > 0 ? form.environments : null,
        registry_url: form.registry_url || null,
        description: form.description || null,
      };

      if (editingItem) {
        await api.updateServiceImage(editingItem.id, payload);
        reportUsage('DELIVERY_ASSETS', 'edit');
      } else {
        await api.createServiceImage(payload);
        reportUsage('DELIVERY_ASSETS', 'create');
      }
      onSaved();
    } catch (err) {
      console.error('Failed to save service image:', err);
    } finally {
      setSaving(false);
    }
  };

  const isEditing = !!editingItem;
  const labelClass = 'block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2';
  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-sm';
  const canSave = form.service_name && form.image_tag;

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? t('deliveryAssets.images.editTitle') : t('deliveryAssets.images.createTitle')}
      subtitle={t('deliveryAssets.images.subtitle')}
      headerIcon={<Server size={18} />}
      footerRightActions={[
        { id: 'cancel', label: t('common.cancel') || 'Cancel', onClick: onClose, variant: 'secondary' },
        {
          id: 'save',
          label: saving ? '...' : (t('common.save') || 'Save'),
          icon: <Save size={16} />,
          onClick: handleSave,
          disabled: saving || !canSave,
          variant: 'primary',
        },
      ]}
    >
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
        {/* Service Name */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.images.form.serviceName')} <span className="text-red-500">*</span>
          </label>
          <select
            value={form.service_name}
            onChange={e => setForm(prev => ({ ...prev, service_name: e.target.value }))}
            className={inputClass}
          >
            <option value="">--</option>
            {SERVICE_NAME_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{t(o.labelKey)}</option>
            ))}
          </select>
        </div>

        {/* Image Tag */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.images.form.imageTag')} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={form.image_tag}
            onChange={e => setForm(prev => ({ ...prev, image_tag: e.target.value }))}
            placeholder="e.g. v1.5.0"
            className={inputClass}
          />
        </div>

        {/* Source Branch */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.images.form.sourceBranch')}</label>
          <input
            type="text"
            value={form.source_branch}
            onChange={e => setForm(prev => ({ ...prev, source_branch: e.target.value }))}
            placeholder="e.g. release/v1.5.0"
            className={inputClass}
          />
        </div>

        {/* Environments */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.images.form.environments')}</label>
          <div className="flex flex-wrap gap-2 mt-1">
            {ENV_OPTIONS.map(env => {
              const selected = form.environments.includes(env.value);
              return (
                <button
                  key={env.value}
                  type="button"
                  onClick={() => toggleEnv(env.value)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
                    selected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {t(env.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Registry URL */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.images.form.registryUrl')}</label>
          <input
            type="text"
            value={form.registry_url}
            onChange={e => setForm(prev => ({ ...prev, registry_url: e.target.value }))}
            placeholder="e.g. registry.example.com/app:v1.5.0"
            className={inputClass}
          />
        </div>

        {/* Description */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.images.form.description')}</label>
          <textarea
            value={form.description}
            onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
            rows={4}
            className={`${inputClass} resize-none`}
          />
        </div>
      </div>
    </StandardDrawer>
  );
};

export default ServiceImageDrawer;
