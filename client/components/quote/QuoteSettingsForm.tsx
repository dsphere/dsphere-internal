
import React, { useState, useEffect } from 'react';
import { Hash, Server, Box } from 'lucide-react';
import PriceInput from '../uicontrols/PriceInput';
import { ProductFeature } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface QuoteSettingsFormProps {
  initialFeature: Partial<ProductFeature>;
  priceRules: Record<string, number>;
  onSave: (feature: Partial<ProductFeature>) => Promise<void>;
  onCancel: () => void;
  isSaving: boolean;
}

const DEPLOYMENT_OPTIONS = ['SaaS', 'On-Premises', 'Semi-SaaS'];
const DEPLOYMENT_OPTION_LABELS: Record<string, string> = {
  'SaaS': 'quote.form.deployment.saas',
  'Semi-SaaS': 'quote.form.deployment.semisaas',
  'On-Premises': 'quote.form.deployment.onprem',
};
const UNIT_CATEGORIES = ['Product User', 'Storage Capacity', 'Bandwidth', 'Concurrency', 'Instance'];
const UNIT_CATEGORY_LABELS: Record<string, string> = {
  'Product User': 'quote.settings.unitCategory.productUser',
  'Storage Capacity': 'quote.settings.unitCategory.storageCapacity',
  'Bandwidth': 'quote.settings.unitCategory.bandwidth',
  'Concurrency': 'quote.settings.unitCategory.concurrency',
  'Instance': 'quote.settings.unitCategory.instance',
};

const QuoteSettingsForm: React.FC<QuoteSettingsFormProps> = ({
  initialFeature,
  priceRules,
  onSave,
  onCancel,
  isSaving
}) => {
  const { language, t } = useLanguage();
  const [formData, setFormData] = useState<Partial<ProductFeature>>(initialFeature);

  useEffect(() => {
    setFormData(initialFeature);
  }, [initialFeature]);

  const handleSubmit = async () => {
    if (!formData.name) return;
    await onSave(formData);
  };

  const getUnitSuffix = (category?: string) => {
    const cat = category || 'Product User';
    if (language === 'zh') {
      switch (cat) {
        case 'Storage Capacity': return t('quote.unitSuffix.perGbYear');
        case 'Bandwidth': return t('quote.unitSuffix.perMbpsYear');
        case 'Concurrency': return t('quote.unitSuffix.perConcurrencyYear');
        case 'Instance': return t('quote.unitSuffix.perInstanceYear');
        case 'Product User':
        default: return t('quote.unitSuffix.perUserYear');
      }
    }
    switch (cat) {
      case 'Storage Capacity': return t('quote.unitSuffix.perGbYear');
      case 'Bandwidth': return t('quote.unitSuffix.perMbpsYear');
      case 'Concurrency': return t('quote.unitSuffix.perConcurrencyYear');
      case 'Instance': return t('quote.unitSuffix.perInstanceYear');
      case 'Product User':
      default: return t('quote.unitSuffix.perUserYear');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-blue-200 shadow-sm p-5 mb-6 animate-fade-in">
      <h4 className="text-sm font-bold text-gray-800 mb-4 uppercase tracking-wider">
        {formData.id ? t('quote.settings.editFeature') : t('quote.settings.newFeature')}
      </h4>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 md:col-span-1">
          <label className="block text-xs font-medium text-gray-500 mb-1">{t('quote.settings.moduleName')}</label>
          <input
            value={formData.name || ''}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
            placeholder={t('quote.settings.moduleNamePlaceholder')}
          />
        </div>
        <div className="col-span-2 md:col-span-1">
          <label className="block text-xs font-medium text-gray-500 mb-1">{t('quote.settings.category')}</label>
          <select
            value={formData.category || 'Functionality'}
            onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white"
          >
            <option value="Functionality">{t('quote.settings.category.functionality')}</option>
            <option value="Service">{t('quote.settings.category.service')}</option>
          </select>
        </div>

        <div className="col-span-2 md:col-span-1">
          <label className="block text-xs font-medium text-gray-500 mb-1">{t('quote.settings.deploymentMode')}</label>
          <div className="relative">
            <Server size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <select
              value={formData.deploymentTypes?.[0] || DEPLOYMENT_OPTIONS[0]}
              onChange={(e) => setFormData({ ...formData, deploymentTypes: [e.target.value] })}
              className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white"
            >
              {DEPLOYMENT_OPTIONS.map(opt => (
                <option key={opt} value={opt}>{t(DEPLOYMENT_OPTION_LABELS[opt])}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="col-span-2 md:col-span-1">
          <label className="block text-xs font-medium text-gray-500 mb-1">{t('quote.settings.unitCategory')}</label>
          <div className="relative">
            <Box size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <select
              value={formData.unitCategory || 'Product User'}
              onChange={(e) => setFormData({ ...formData, unitCategory: e.target.value as any })}
              className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white"
            >
              <option value="Product User">{t('quote.settings.unitCategory.productUser')}</option>
              <option value="Storage Capacity">{t('quote.settings.unitCategory.storageCapacity')}</option>
              <option value="Bandwidth">{t('quote.settings.unitCategory.bandwidth')}</option>
              <option value="Concurrency">{t('quote.settings.unitCategory.concurrency')}</option>
              <option value="Instance">{t('quote.settings.unitCategory.instance')}</option>
            </select>
          </div>
        </div>

        <div className="col-span-2 md:col-span-1 flex gap-3">
          <div className="flex-1">
            <label className="block text-xs font-medium text-gray-500 mb-1">{t('quote.settings.minUnitLimit')}</label>
            <div className="relative">
              <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="number"
                min="1"
                value={formData.minUnitLimit || ''}
                onChange={(e) => setFormData({ ...formData, minUnitLimit: parseInt(e.target.value) || 1 })}
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                placeholder="1"
              />
            </div>
          </div>
          <div className="flex items-center pt-5">
            <label className="flex items-center cursor-pointer select-none">
              <input
                type="checkbox"
                checked={!!formData.isOptional}
                onChange={(e) => setFormData({ ...formData, isOptional: e.target.checked })}
                className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
              />
              <span className="ml-2 text-sm text-gray-700">{t('quote.settings.optional')}</span>
            </label>
          </div>
        </div>

        <div className="col-span-2">
          <label className="block text-xs font-medium text-gray-500 mb-1">{t('quote.settings.description')}</label>
          <textarea
            value={formData.description || ''}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm resize-none"
            rows={2}
            placeholder={t('quote.settings.descriptionPlaceholder')}
          />
        </div>

        <div className="col-span-2">
          <PriceInput
            label={`Unit Price (DSphere) ${getUnitSuffix(formData.unitCategory)}`}
            value={formData.priceDsphere}
            onChange={(e) => setFormData({ ...formData, priceDsphere: parseFloat(e.target.value) })}
            showChinese={true}
          />
        </div>
      </div>
      <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-gray-100">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
        >
          {t('quote.settings.cancel')}
        </button>
        <button
          onClick={handleSubmit}
          disabled={!formData.name || isSaving}
          className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50"
        >
          {isSaving ? t('common.saving', 'Saving...') : t('quote.settings.saveFeature')}
        </button>
      </div>
    </div>
  );
};

export default QuoteSettingsForm;
