import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X, Settings } from 'lucide-react';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle } from '../../uicontrols/StandardDrawer';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useLanguage } from '../../../contexts/useLanguage';

interface ConditionBranchEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editing: { id?: string; code: string; name: string; options: any[]; is_required?: boolean; is_enabled?: boolean } | null;
}

interface OptionItem {
  key: string;
}

export default function ConditionBranchEditor({ isOpen, onClose, onSaved, editing }: ConditionBranchEditorProps) {
  const { t } = useLanguage();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [options, setOptions] = useState<OptionItem[]>([]);
  const [isRequired, setIsRequired] = useState(true);
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (editing) {
        setCode(editing.code || '');
        setName(editing.name || '');
        setOptions(Array.isArray(editing.options) ? editing.options.map((o: any) => ({ key: o.key || '' })) : []);
        setIsRequired(editing.is_required !== false);
        setIsEnabled(editing.is_enabled !== false);
      } else {
        setCode('');
        setName('');
        setOptions([]);
        setIsRequired(true);
        setIsEnabled(true);
      }
    }
  }, [isOpen, editing]);

  const handleSave = async () => {
    if (!code.trim() || !name.trim()) return;
    setSaving(true);
    try {
      const data = {
        code: code.trim(),
        name: name.trim(),
        options: options.filter(o => o.key.trim()).map(o => ({ key: o.key.trim() })),
        is_required: isRequired,
        is_enabled: isEnabled,
      };
      if (editing?.id) {
        await deliveryCenterApi.updateCapacityAdminBranch(editing.id, data);
      } else {
        await deliveryCenterApi.createCapacityAdminBranch(data);
      }
      onSaved();
    } catch (e: any) {
      alert(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const addOption = () => {
    setOptions(prev => [...prev, { key: '' }]);
  };

  const removeOption = (index: number) => {
    setOptions(prev => prev.filter((_, i) => i !== index));
  };

  const updateOption = (index: number, key: string) => {
    setOptions(prev => prev.map((o, i) => i === index ? { ...o, key } : o));
  };

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={editing?.id ? t('deliveryCenter.ops.editConditionBranch') : t('deliveryCenter.ops.createConditionBranch')}
      widthClass="ExtraWideDrawerWidth"
      headerIcon={<X size={20} />}
      footer={
        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
            disabled={saving}
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !code.trim() || !name.trim()}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {saving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        <StandardDrawerFormCard>
          <StandardDrawerFormCardTitle icon={<Settings size={14} />}>
            {t('deliveryCenter.ops.basicInfo')}
          </StandardDrawerFormCardTitle>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('deliveryCenter.ops.branchCode')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  disabled={!!editing?.id}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50"
                  placeholder="e.g., middleware_mode"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('deliveryCenter.ops.branchName')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder={t('deliveryCenter.ops.branchNamePlaceholder')}
                />
              </div>
            </div>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRequired}
                  onChange={e => setIsRequired(e.target.checked)}
                  className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <span className="text-sm text-gray-700">{t('deliveryCenter.ops.required')}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={e => setIsEnabled(e.target.checked)}
                  className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <span className="text-sm text-gray-700">{t('deliveryCenter.ops.enabled')}</span>
              </label>
            </div>
          </div>
        </StandardDrawerFormCard>

        <StandardDrawerFormCard>
          <StandardDrawerFormCardTitle icon={<Settings size={14} />}>
            {t('deliveryCenter.ops.optionItems')}
          </StandardDrawerFormCardTitle>
          <p className="text-sm text-gray-500 mb-4">
            {t('deliveryCenter.ops.optionItemsHint')}
          </p>

          <div className="space-y-2">
            {options.map((opt, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="text"
                  value={opt.key}
                  onChange={e => updateOption(index, e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder={t('deliveryCenter.ops.optionKeyPlaceholder')}
                />
                <button
                  onClick={() => removeOption(index)}
                  className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          <button
            onClick={addOption}
            className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-indigo-600 bg-indigo-50 rounded-lg hover:bg-indigo-100 transition-colors"
          >
            <Plus size={14} />
            {t('deliveryCenter.ops.addOption')}
          </button>
        </StandardDrawerFormCard>
      </div>
    </StandardDrawer>
  );
}
