import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X, FileJson } from 'lucide-react';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle } from '../../uicontrols/StandardDrawer';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useLanguage } from '../../../contexts/useLanguage';

interface FieldDef {
  name: string;
  type: 'text' | 'number' | 'enum' | 'description';
  enumValues?: string[];
  required: boolean;
}

interface ResourceTypeEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editing: { id: string; name: string; description?: string; fields: any[]; isSystem: boolean } | null;
}

export default function ResourceTypeEditor({ isOpen, onClose, onSaved, editing }: ResourceTypeEditorProps) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (editing) {
        setName(editing.name);
        setDescription(editing.description || '');
        setFields(editing.fields as FieldDef[]);
      } else {
        setName('');
        setDescription('');
        setFields([]);
      }
    }
  }, [isOpen, editing]);

  const handleAddField = () => {
    setFields(prev => [...prev, { name: '', type: 'text', enumValues: [], required: false }]);
  };

  const handleRemoveField = (index: number) => {
    setFields(prev => prev.filter((_, i) => i !== index));
  };

  const handleFieldChange = (index: number, patch: Partial<FieldDef>) => {
    setFields(prev => prev.map((f, i) => i === index ? { ...f, ...patch } : f));
  };

  const handleEnumValuesChange = (index: number, value: string) => {
    const enumValues = value.split(',').map(v => v.trim()).filter(Boolean);
    handleFieldChange(index, { enumValues });
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const data = { name: name.trim(), description: description.trim() || undefined, fields };
      if (editing) {
        await deliveryCenterApi.updateResourceType(editing.id, data);
      } else {
        await deliveryCenterApi.createResourceType(data);
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const isReadOnly = editing?.isSystem ?? false;

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={editing ? t('deliveryCenter.ops.editResourceType') : t('deliveryCenter.ops.createResourceType')}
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
            disabled={saving || !name.trim() || isReadOnly}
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
          <StandardDrawerFormCardTitle icon={<FileJson size={14} />}>
            {t('deliveryCenter.ops.resourceTypes')}
          </StandardDrawerFormCardTitle>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('deliveryCenter.ops.name')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-500"
                placeholder={t('deliveryCenter.ops.namePlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('deliveryCenter.ops.description')}
              </label>
              <textarea
                value={description}
                onChange={e => setDescription(e.target.value)}
                disabled={isReadOnly}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-500 resize-none"
                placeholder={t('deliveryCenter.ops.descPlaceholder')}
              />
            </div>
          </div>
        </StandardDrawerFormCard>

        {/* Field Definitions */}
        <StandardDrawerFormCard>
          <div className="flex items-center justify-between mb-4">
            <StandardDrawerFormCardTitle icon={<FileJson size={14} />}>
              {t('deliveryCenter.ops.fieldDefinitions')}
            </StandardDrawerFormCardTitle>
            {!isReadOnly && (
              <button
                onClick={handleAddField}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-indigo-600 bg-indigo-50 rounded-lg hover:bg-indigo-100 transition-colors"
              >
                <Plus size={14} />
                {t('deliveryCenter.ops.addField')}
              </button>
            )}
          </div>

          {isReadOnly && (
            <div className="mb-4 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
              {t('deliveryCenter.ops.systemTypeReadOnly')}
            </div>
          )}

          {fields.length === 0 ? (
            <div className="py-8 text-center text-gray-400 text-sm border border-dashed border-gray-200 rounded-lg">
              {t('deliveryCenter.ops.noFields')}
            </div>
          ) : (
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                    <th className="px-4 py-2.5 font-medium w-[25%]">{t('deliveryCenter.ops.fieldName')}</th>
                    <th className="px-4 py-2.5 font-medium w-[20%]">{t('deliveryCenter.ops.fieldType')}</th>
                    <th className="px-4 py-2.5 font-medium w-[28%]">{t('deliveryCenter.ops.enumValues')}</th>
                    <th className="px-4 py-2.5 font-medium w-[15%] text-center">{t('deliveryCenter.ops.required')}</th>
                    <th className="px-4 py-2.5 font-medium w-[12%] text-center">{t('deliveryCenter.ops.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {fields.map((field, index) => (
                    <tr key={index} className="hover:bg-gray-50">
                      <td className="px-4 py-2">
                        <input
                          type="text"
                          value={field.name}
                          onChange={e => handleFieldChange(index, { name: e.target.value })}
                          disabled={isReadOnly}
                          className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-500"
                          placeholder={t('deliveryCenter.ops.fieldNamePlaceholder')}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <select
                          value={field.type}
                          onChange={e => handleFieldChange(index, { type: e.target.value as FieldDef['type'] })}
                          disabled={isReadOnly}
                          className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-500"
                        >
                          <option value="text">{t('deliveryCenter.ops.typeText')}</option>
                          <option value="number">{t('deliveryCenter.ops.typeNumber')}</option>
                          <option value="enum">{t('deliveryCenter.ops.typeEnum')}</option>
                          <option value="description">{t('deliveryCenter.ops.typeDescription')}</option>
                        </select>
                      </td>
                      <td className="px-4 py-2">
                        {field.type === 'enum' ? (
                          <input
                            type="text"
                            value={(field.enumValues || []).join(', ')}
                            onChange={e => handleEnumValuesChange(index, e.target.value)}
                            disabled={isReadOnly}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-500"
                            placeholder={t('deliveryCenter.ops.enumPlaceholder')}
                          />
                        ) : (
                          <span className="text-gray-400 text-sm">-</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={e => handleFieldChange(index, { required: e.target.checked })}
                          disabled={isReadOnly}
                          className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                        />
                      </td>
                      <td className="px-4 py-2 text-center">
                        {!isReadOnly && (
                          <button
                            onClick={() => handleRemoveField(index)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </StandardDrawerFormCard>
      </div>
    </StandardDrawer>
  );
}
