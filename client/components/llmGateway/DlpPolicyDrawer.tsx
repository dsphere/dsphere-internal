import React, { useEffect, useState } from 'react';
import { Shield, Save, FileText, Settings, Trash2 } from 'lucide-react';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';
import { useLanguage } from '../../contexts/useLanguage';
import { type DlpPolicy, type DlpPolicyInput, DLP_POLICY_TYPES, DLP_ACTIONS } from './types';

interface DlpPolicyDrawerProps {
  open: boolean;
  policy: DlpPolicy | null;
  onClose: () => void;
  onSave: (data: DlpPolicyInput) => Promise<void>;
  onDelete?: (policy: DlpPolicy) => void;
}

const DlpPolicyDrawer: React.FC<DlpPolicyDrawerProps> = ({
  open,
  policy,
  onClose,
  onSave,
  onDelete,
}) => {
  const { t } = useLanguage();
  const tr = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };
  const [name, setName] = useState('');
  const [type, setType] = useState('email');
  const [action, setAction] = useState('log');
  const [pattern, setPattern] = useState('');
  const [priority, setPriority] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (policy) {
      setName(policy.name);
      setType(policy.type.startsWith('dlp_') ? policy.type.slice(4) : policy.type);
      setAction(policy.config?.action || 'log');
      setPattern(policy.config?.pattern || '');
      setPriority(policy.priority);
      setEnabled(policy.enabled);
    } else {
      setName('');
      setType('email');
      setAction('log');
      setPattern('');
      setPriority(0);
      setEnabled(true);
    }
  }, [policy, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const config: Record<string, unknown> = { action };
    if (type === 'custom_regex' && pattern) {
      config.pattern = pattern;
      config.flags = 'gi';
    }

    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        type,
        config,
        priority,
        enabled,
      });
    } finally {
      setSaving(false);
    }
  };

  const isNewPolicy = !policy;
  const detectorTypeLabels: Record<(typeof DLP_POLICY_TYPES)[number]['value'], string> = {
    email: tr('dlp.type.email', 'Email Addresses'),
    phone: tr('dlp.type.phone', 'Phone Numbers'),
    credit_card: tr('dlp.type.creditCard', 'Credit Card Numbers'),
    ssn: tr('dlp.type.ssn', 'SSN / ID Numbers'),
    api_key: tr('dlp.type.apiKey', 'API Keys / Secrets'),
    custom_regex: tr('dlp.type.customRegex', 'Custom Regex'),
  };
  const detectorTypeOptions = DLP_POLICY_TYPES.map((item) => ({
    value: item.value,
    label: detectorTypeLabels[item.value],
  }));
  const actionLabels: Record<(typeof DLP_ACTIONS)[number]['value'], string> = {
    log: tr('dlp.action.log', 'Log Only'),
    mask: tr('dlp.action.mask', 'Mask & Allow'),
    block: tr('dlp.action.block', 'Block Request'),
  };
  const actionOptions = DLP_ACTIONS.map((item) => ({
    value: item.value,
    label: actionLabels[item.value],
  }));
  const detectorTypeSamples: Record<string, string> = {
    email: tr('dlp.drawer.detectorSample.email', 'alice.chen@acme.com'),
    phone: tr('dlp.drawer.detectorSample.phone', '+1 (415) 555-0199'),
    credit_card: tr('dlp.drawer.detectorSample.creditCard', '4111 1111 1111 1111'),
    ssn: tr('dlp.drawer.detectorSample.ssn', '123-45-6789'),
    api_key: tr('dlp.drawer.detectorSample.apiKey', 'sk_live_51N8kAqK1zQn1m2P9aBcD3eF'),
    custom_regex: tr('dlp.drawer.detectorSample.customRegex', 'SECRET-A9B2C7D1'),
  };
  const selectedDetectorSample = detectorTypeSamples[type] || detectorTypeSamples.email;

  const footerDeleteAction = !isNewPolicy && onDelete ? {
    id: 'delete',
    label: tr('common.delete', 'Delete'),
    icon: <Trash2 size={18} />,
    onClick: () => {
      if (confirm(tr('dlp.drawer.deleteConfirm', 'Are you sure you want to delete this policy?'))) {
        onDelete(policy);
      }
    },
    variant: 'danger' as const,
  } : undefined;

  const footerRightActions = [
    {
      id: 'cancel',
      label: tr('common.cancel', 'Cancel'),
      onClick: onClose,
      variant: 'secondary' as const,
    },
    {
      id: 'save',
      label: isNewPolicy ? tr('common.create', 'Create') : tr('common.update', 'Update'),
      icon: saving ? (
        <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
      ) : (
        <Save size={18} />
      ),
      onClick: () => {
        const form = document.getElementById('dlp-policy-form');
        if (form instanceof HTMLFormElement) {
          form.requestSubmit();
        }
      },
      disabled: saving || !name.trim(),
      variant: 'primary' as const,
    },
  ];

  return (
    <StandardDrawer
      isOpen={open}
      onClose={onClose}
      title={isNewPolicy ? tr('dlp.drawer.title.create', 'Create DLP Policy') : tr('dlp.drawer.title.edit', 'Edit DLP Policy')}
      subtitle={!isNewPolicy && policy ? `ID: ${policy.id}` : undefined}
      widthClass="w-full md:w-[600px]"
      headerIcon={<Shield size={22} />}
      footerDeleteAction={footerDeleteAction}
      footerRightActions={footerRightActions}
    >
      <form id="dlp-policy-form" onSubmit={handleSubmit} className="p-6 space-y-6">
        {/* Basic Info Section */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <FileText size={16} /> {tr('dlp.drawer.section.policyDetails', 'Policy Details')}
          </h3>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">
                {tr('dlp.drawer.field.policyName', 'Policy Name')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                placeholder={tr('dlp.drawer.field.policyName.placeholder', 'Enter policy name')}
                required
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">{tr('dlp.drawer.field.detectorType', 'Detector Type')}</label>
                <StandardCombox
                  options={detectorTypeOptions}
                  value={type}
                  onChange={(value) => setType(Array.isArray(value) ? (value[0] || 'email') : value)}
                  mode="single"
                  placeholder={tr('dlp.drawer.field.detectorType', 'Detector Type')}
                />
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2">
                  <p className="text-xs font-semibold text-blue-800">
                    {tr('dlp.drawer.detectorSample.title', 'Sample data for this detector')}
                  </p>
                  <p className="mt-1 font-mono text-xs text-blue-700 break-all">
                    {selectedDetectorSample}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">{tr('dlp.drawer.field.priority', 'Priority')}</label>
                <input
                  type="number"
                  value={priority}
                  onChange={(e) => setPriority(parseInt(e.target.value, 10) || 0)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  min={0}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Regex Pattern Section */}
        {type === 'custom_regex' && (
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <FileText size={16} /> {tr('dlp.drawer.section.regexConfig', 'Regex Configuration')}
            </h3>

            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">
                {tr('dlp.drawer.field.regexPattern', 'Regex Pattern')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono text-sm"
                placeholder={tr('dlp.drawer.field.regexPattern.placeholder', 'e.g., SECRET-[A-Z0-9]{8}')}
                required={type === 'custom_regex'}
              />
              <p className="text-xs text-gray-500">
                {tr('dlp.drawer.field.regexPattern.help', 'Enter a valid JavaScript regular expression pattern')}
              </p>
            </div>
          </div>
        )}

        {/* Action Settings Section */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <Settings size={16} /> {tr('dlp.drawer.section.actionSettings', 'Action Settings')}
          </h3>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">{tr('dlp.drawer.field.actionOnDetection', 'Action on Detection')}</label>
              <StandardCombox
                options={actionOptions}
                value={action}
                onChange={(value) => setAction(Array.isArray(value) ? (value[0] || 'log') : value)}
                mode="single"
                placeholder={tr('dlp.drawer.field.actionOnDetection', 'Action on Detection')}
              />
              <p className="text-xs text-gray-500">
                {action === 'log' && tr('dlp.drawer.actionHint.log', 'Allow the request but log the detection for audit.')}
                {action === 'mask' && tr('dlp.drawer.actionHint.mask', 'Replace sensitive data with placeholders and continue.')}
                {action === 'block' && tr('dlp.drawer.actionHint.block', 'Reject the request entirely if sensitive data is found.')}
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <input
                type="checkbox"
                id="enabled"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
              />
              <label htmlFor="enabled" className="text-sm font-medium text-gray-700">
                {tr('common.enabled', 'Enabled')}
              </label>
            </div>
          </div>
        </div>
      </form>
    </StandardDrawer>
  );
};

export default DlpPolicyDrawer;
