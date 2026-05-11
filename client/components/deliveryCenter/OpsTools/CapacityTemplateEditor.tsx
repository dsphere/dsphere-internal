import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X, FileText, Settings } from 'lucide-react';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle } from '../../uicontrols/StandardDrawer';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useLanguage } from '../../../contexts/useLanguage';

interface ConditionBranch {
  id: string;
  code: string;
  name: string;
  options: Array<{ key: string; label: string }>;
  is_required?: boolean;
}

interface CapacityTemplateEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editing: { id?: string; code: string; name: string; description?: string; condition_order?: string[]; is_default?: boolean; is_enabled?: boolean } | null;
  branches: ConditionBranch[];
}

export default function CapacityTemplateEditor({ isOpen, onClose, onSaved, editing, branches }: CapacityTemplateEditorProps) {
  const { t } = useLanguage();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [conditionOrder, setConditionOrder] = useState<string[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (editing) {
        setCode(editing.code || '');
        setName(editing.name || '');
        setDescription(editing.description || '');
        setConditionOrder(editing.condition_order || []);
        setIsDefault(editing.is_default || false);
        setIsEnabled(editing.is_enabled !== false);
      } else {
        setCode('');
        setName('');
        setDescription('');
        setConditionOrder([]);
        setIsDefault(false);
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
        description: description.trim() || null,
        condition_order: conditionOrder,
        is_default: isDefault,
        is_enabled: isEnabled,
      };
      if (editing?.id) {
        await deliveryCenterApi.updateCapacityAdminTemplate(editing.id, data);
      } else {
        await deliveryCenterApi.createCapacityAdminTemplate(data);
      }
      onSaved();
    } catch (e: any) {
      alert(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const toggleCondition = (branchCode: string) => {
    setConditionOrder(prev =>
      prev.includes(branchCode)
        ? prev.filter(c => c !== branchCode)
        : [...prev, branchCode]
    );
  };

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={editing?.id ? t('deliveryCenter.ops.editCapacityTemplate') : t('deliveryCenter.ops.createCapacityTemplate')}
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
        {/* Basic Info */}
        <StandardDrawerFormCard>
          <StandardDrawerFormCardTitle icon={<FileText size={14} />}>
            {t('deliveryCenter.ops.basicInfo')}
          </StandardDrawerFormCardTitle>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('deliveryCenter.ops.templateCode')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  disabled={!!editing?.id}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50"
                  placeholder="e.g., standard_capacity"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('deliveryCenter.ops.templateName')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder={t('deliveryCenter.ops.templateNamePlaceholder')}
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('deliveryCenter.ops.description')}
              </label>
              <textarea
                value={description}
                onChange={e => setDescription(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                placeholder={t('deliveryCenter.ops.descPlaceholder')}
              />
            </div>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={e => setIsDefault(e.target.checked)}
                  className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <span className="text-sm text-gray-700">{t('deliveryCenter.ops.setAsDefault')}</span>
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

        {/* Condition Branches */}
        <StandardDrawerFormCard>
          <StandardDrawerFormCardTitle icon={<Settings size={14} />}>
            {t('deliveryCenter.ops.conditionBranches')}
          </StandardDrawerFormCardTitle>
          <p className="text-sm text-gray-500 mb-4">
            {t('deliveryCenter.ops.conditionBranchesHint')}
          </p>
          {branches.length === 0 ? (
            <div className="py-8 text-center text-gray-400 text-sm border border-dashed border-gray-200 rounded-lg">
              {t('deliveryCenter.ops.noConditionBranches')}
            </div>
          ) : (
            <div className="space-y-2">
              {branches.map(branch => (
                <label
                  key={branch.id}
                  className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    conditionOrder.includes(branch.code)
                      ? 'border-blue-300 bg-blue-50'
                      : 'border-gray-200 bg-white hover:bg-gray-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={conditionOrder.includes(branch.code)}
                    onChange={() => toggleCondition(branch.code)}
                    className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                  />
                  <div className="flex-1">
                    <div className="font-medium text-gray-800">{branch.name}</div>
                    <div className="text-xs text-gray-400">{branch.code}</div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {branch.options.slice(0, 3).map((opt: any) => (
                      <span key={opt.key} className="px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">
                        {opt.key}
                      </span>
                    ))}
                    {branch.options.length > 3 && (
                      <span className="px-1.5 py-0.5 text-gray-400 text-xs">
                        +{branch.options.length - 3}
                      </span>
                    )}
                  </div>
                </label>
              ))}
            </div>
          )}
        </StandardDrawerFormCard>
      </div>
    </StandardDrawer>
  );
}
