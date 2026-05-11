import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Save, Settings } from 'lucide-react';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { yaml } from '@codemirror/lang-yaml';
import { StreamLanguage } from '@codemirror/language';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { nginx } from '@codemirror/legacy-modes/mode/nginx';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import StandardDrawer from '../uicontrols/StandardDrawer';

type SyntaxFormat = 'yaml' | 'properties' | 'json' | 'nginx';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingId: number | null;
}

const EMPTY_FORM = {
  config_type: 'Nacos' as 'Nacos' | 'Nginx',
  environment: 'Test' as 'Test' | 'UAT' | 'Prod',
  config_name: '',
  syntax_format: 'yaml' as SyntaxFormat,
  content: '',
  version: '',
  status: 'Active' as 'Active' | 'Archived',
  remarks: '',
};

const DeployConfigDrawer: React.FC<Props> = ({ isOpen, onClose, onSaved, editingId }) => {
  const { t } = useLanguage();
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    if (editingId) {
      setLoadingDetail(true);
      api.getDeploymentConfigById(editingId)
        .then(data => {
          setForm({
            config_type: data.config_type,
            environment: data.environment,
            config_name: data.config_name || '',
            syntax_format: data.syntax_format || 'yaml',
            content: data.content || '',
            version: data.version || '',
            status: data.status || 'Active',
            remarks: data.remarks || '',
          });
        })
        .catch(err => console.error('Failed to load config detail:', err))
        .finally(() => setLoadingDetail(false));
    } else {
      setForm({ ...EMPTY_FORM });
      setLoadingDetail(false);
    }
  }, [isOpen, editingId]);

  const editorExtensions = useMemo(() => {
    switch (form.syntax_format) {
      case 'json': return [json()];
      case 'yaml': return [yaml()];
      case 'properties': return [StreamLanguage.define(properties)];
      case 'nginx': return [StreamLanguage.define(nginx)];
      default: return [yaml()];
    }
  }, [form.syntax_format]);

  const handleContentChange = useCallback((value: string) => {
    setForm(prev => ({ ...prev, content: value }));
  }, []);

  const handleSave = async () => {
    if (!form.config_type || !form.environment || !form.config_name || !form.content) return;
    setSaving(true);
    try {
      const payload = {
        config_type: form.config_type,
        environment: form.environment,
        config_name: form.config_name,
        syntax_format: form.syntax_format,
        content: form.content,
        version: form.version || null,
        status: form.status,
        remarks: form.remarks || null,
      };

      if (editingId) {
        await api.updateDeploymentConfig(editingId, payload);
        reportUsage('DELIVERY_ASSETS', 'edit');
      } else {
        await api.createDeploymentConfig(payload);
        reportUsage('DELIVERY_ASSETS', 'create');
      }
      onSaved();
    } catch (err) {
      console.error('Failed to save deployment config:', err);
    } finally {
      setSaving(false);
    }
  };

  const isEditing = !!editingId;
  const labelClass = 'block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2';
  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-sm';
  const canSave = form.config_type && form.environment && form.config_name && form.content;

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? t('deliveryAssets.deploy.editTitle') : t('deliveryAssets.deploy.createTitle')}
      subtitle={t('deliveryAssets.deploy.subtitle')}
      headerIcon={<Settings size={18} />}
      widthClass="w-full md:w-[80vw] md:min-w-[800px]"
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
      {loadingDetail ? (
        <div className="flex items-center justify-center py-20 text-gray-400 text-sm">Loading...</div>
      ) : (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
          {/* Row 1: Type + Environment + Name */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>
                {t('deliveryAssets.deploy.form.configType')} <span className="text-red-500">*</span>
              </label>
              <select
                value={form.config_type}
                onChange={e => setForm(prev => ({ ...prev, config_type: e.target.value as 'Nacos' | 'Nginx' }))}
                className={inputClass}
              >
                <option value="Nacos">{t('deliveryAssets.deploy.configType.nacos')}</option>
                <option value="Nginx">{t('deliveryAssets.deploy.configType.nginx')}</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>
                {t('deliveryAssets.deploy.form.environment')} <span className="text-red-500">*</span>
              </label>
              <select
                value={form.environment}
                onChange={e => setForm(prev => ({ ...prev, environment: e.target.value as 'Test' | 'UAT' | 'Prod' }))}
                className={inputClass}
              >
                <option value="Test">{t('deliveryAssets.deploy.env.test')}</option>
                <option value="UAT">{t('deliveryAssets.deploy.env.uat')}</option>
                <option value="Prod">{t('deliveryAssets.deploy.env.prod')}</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>
                {t('deliveryAssets.deploy.form.configName')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.config_name}
                onChange={e => setForm(prev => ({ ...prev, config_name: e.target.value }))}
                placeholder="e.g. 生产核心网关Nginx-v2"
                className={inputClass}
              />
            </div>
          </div>

          {/* Row 2: Syntax + Version + Status */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>{t('deliveryAssets.deploy.form.syntaxFormat')}</label>
              <select
                value={form.syntax_format}
                onChange={e => setForm(prev => ({ ...prev, syntax_format: e.target.value as SyntaxFormat }))}
                className={inputClass}
              >
                <option value="yaml">{t('deliveryAssets.deploy.syntax.yaml')}</option>
                <option value="properties">{t('deliveryAssets.deploy.syntax.properties')}</option>
                <option value="json">{t('deliveryAssets.deploy.syntax.json')}</option>
                <option value="nginx">{t('deliveryAssets.deploy.syntax.nginx')}</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>{t('deliveryAssets.deploy.form.version')}</label>
              <input
                type="text"
                value={form.version}
                onChange={e => setForm(prev => ({ ...prev, version: e.target.value }))}
                placeholder="e.g. v1.0"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>{t('deliveryAssets.deploy.form.status')}</label>
              <select
                value={form.status}
                onChange={e => setForm(prev => ({ ...prev, status: e.target.value as 'Active' | 'Archived' }))}
                className={inputClass}
              >
                <option value="Active">{t('deliveryAssets.deploy.status.active')}</option>
                <option value="Archived">{t('deliveryAssets.deploy.status.archived')}</option>
              </select>
            </div>
          </div>

          {/* Code Editor */}
          <div>
            <label className={labelClass}>
              {t('deliveryAssets.deploy.form.content')} <span className="text-red-500">*</span>
            </label>
            <div className="border border-gray-300 rounded-lg overflow-hidden">
              <CodeMirror
                value={form.content}
                height="400px"
                extensions={editorExtensions}
                onChange={handleContentChange}
                basicSetup={{
                  lineNumbers: true,
                  foldGutter: true,
                  highlightActiveLine: true,
                  bracketMatching: true,
                  indentOnInput: true,
                }}
                theme="light"
              />
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label className={labelClass}>{t('deliveryAssets.deploy.form.remarks')}</label>
            <textarea
              value={form.remarks}
              onChange={e => setForm(prev => ({ ...prev, remarks: e.target.value }))}
              rows={3}
              className={`${inputClass} resize-none`}
            />
          </div>
        </div>
      )}
    </StandardDrawer>
  );
};

export default DeployConfigDrawer;
