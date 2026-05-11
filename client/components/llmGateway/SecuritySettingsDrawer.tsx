import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, ScanText, Shield, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';

interface SecurityConfig {
  threatLevel?: string;
  promptInjection?: {
    enabled?: boolean;
    blockJailbreakPatterns?: boolean;
    blockSpecialTokens?: boolean;
  };
  inputSanitization?: {
    normalizeUnicode?: boolean;
    stripInvisibleChars?: boolean;
    decodeEncodings?: boolean;
  };
  outputProtection?: {
    enabled?: boolean;
    blockSystemPromptLeakage?: boolean;
    dlpAction?: string;
  };
  ueba?: {
    enabled?: boolean;
    analysisIntervalHours?: number;
    sensitivityLevel?: string;
    enabledDetectors?: string[];
  };
}

interface SecuritySettingsDrawerProps {
  open: boolean;
  onClose: () => void;
}

type SecuritySettingsTab = 'threatLevel' | 'promptInjection' | 'inputSanitization' | 'outputProtection' | 'ueba';

const SecuritySettingsDrawer: React.FC<SecuritySettingsDrawerProps> = ({ open, onClose }) => {
  const { t } = useLanguage();
  const { showApiError, showNotification } = useNotification();

  const tr = useCallback((key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  }, [t]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<SecurityConfig>({});
  const [activeTab, setActiveTab] = useState<SecuritySettingsTab>('threatLevel');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const config = await api.getLlmGatewayConfig();
      setDraft(config?.security || {});
    } catch (error) {
      showApiError(error, tr('dlp.securitySettings.loadError', 'Failed to load security settings'));
    } finally {
      setLoading(false);
    }
  }, [showApiError, tr]);

  useEffect(() => {
    if (open) {
      setActiveTab('threatLevel');
      loadConfig();
    }
  }, [open, loadConfig]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await api.updateLlmGatewayConfig({ security: draft });
      showNotification(tr('dlp.securitySettings.saveSuccess', 'Security settings saved'), 'success');
      onClose();
    } catch (error) {
      showApiError(error, tr('dlp.securitySettings.saveError', 'Failed to save security settings'));
    } finally {
      setSaving(false);
    }
  }, [draft, onClose, showApiError, showNotification, tr]);

  const threatLevels = [
    { value: 'strict', label: tr('aiLlm.gatewayConfig.threatLevel.strict', 'Strict'), desc: tr('aiLlm.gatewayConfig.threatLevel.strict.desc', 'Block on any pattern match. Maximum security.') },
    { value: 'moderate', label: tr('aiLlm.gatewayConfig.threatLevel.moderate', 'Moderate'), desc: tr('aiLlm.gatewayConfig.threatLevel.moderate.desc', 'Block high-confidence threats, log medium.') },
    { value: 'permissive', label: tr('aiLlm.gatewayConfig.threatLevel.permissive', 'Permissive'), desc: tr('aiLlm.gatewayConfig.threatLevel.permissive.desc', 'Log all, block none (testing only).') },
  ];

  const uebaDetectors = [
    { id: 'UNUSUAL_ACCESS_PATTERN', label: tr('aiLlm.gatewayConfig.ueba.detector.unusualAccess', 'Unusual Access Pattern') },
    { id: 'BULK_DATA_EXPORT', label: tr('aiLlm.gatewayConfig.ueba.detector.bulkExport', 'Bulk Data Export') },
    { id: 'ACCESS_PROBING', label: tr('aiLlm.gatewayConfig.ueba.detector.accessProbing', 'Access Probing') },
    { id: 'AI_ABUSE_PATTERN', label: tr('aiLlm.gatewayConfig.ueba.detector.aiAbuse', 'AI Abuse Pattern') },
    { id: 'AFTER_HOURS_ACTIVITY', label: tr('aiLlm.gatewayConfig.ueba.detector.afterHours', 'After Hours Activity') },
    { id: 'SESSION_ANOMALY', label: tr('aiLlm.gatewayConfig.ueba.detector.sessionAnomaly', 'Session Anomaly') },
    { id: 'PRIVILEGE_ESCALATION', label: tr('aiLlm.gatewayConfig.ueba.detector.privilegeEscalation', 'Privilege Escalation') },
    { id: 'DATA_EXFILTRATION_RISK', label: tr('aiLlm.gatewayConfig.ueba.detector.dataExfiltration', 'Data Exfiltration Risk') },
    { id: 'COST_ANOMALY', label: tr('aiLlm.gatewayConfig.ueba.detector.costAnomaly', 'Cost Anomaly') },
  ];

  const intervalOptions = [
    { value: 1, label: tr('aiLlm.gatewayConfig.ueba.interval.1h', 'Every hour') },
    { value: 4, label: tr('aiLlm.gatewayConfig.ueba.interval.4h', 'Every 4 hours') },
    { value: 12, label: tr('aiLlm.gatewayConfig.ueba.interval.12h', 'Every 12 hours') },
    { value: 24, label: tr('aiLlm.gatewayConfig.ueba.interval.24h', 'Daily') },
  ];

  const sensitivityLevels = [
    { value: 'low', label: tr('aiLlm.gatewayConfig.ueba.sensitivity.low', 'Low') },
    { value: 'moderate', label: tr('aiLlm.gatewayConfig.ueba.sensitivity.moderate', 'Moderate') },
    { value: 'high', label: tr('aiLlm.gatewayConfig.ueba.sensitivity.high', 'High') },
  ];

  const dlpActions = [
    { value: 'log', label: tr('aiLlm.gatewayConfig.output.dlpAction.log', 'Log Only') },
    { value: 'mask', label: tr('aiLlm.gatewayConfig.output.dlpAction.mask', 'Mask Sensitive Data') },
    { value: 'block', label: tr('aiLlm.gatewayConfig.output.dlpAction.block', 'Block Response') },
  ];

  const headerTabItems = useMemo(
    () => [
      {
        id: 'threatLevel',
        label: tr('aiLlm.gatewayConfig.section.threatLevel', 'Threat Level'),
        icon: <Shield size={16} />,
        isActive: activeTab === 'threatLevel',
        onClick: () => setActiveTab('threatLevel'),
      },
      {
        id: 'promptInjection',
        label: tr('aiLlm.gatewayConfig.section.promptInjection', 'Prompt Injection'),
        icon: <ShieldQuestion size={16} />,
        isActive: activeTab === 'promptInjection',
        onClick: () => setActiveTab('promptInjection'),
      },
      {
        id: 'inputSanitization',
        label: tr('aiLlm.gatewayConfig.section.inputSanitization', 'Input Sanitization'),
        icon: <ScanText size={16} />,
        isActive: activeTab === 'inputSanitization',
        onClick: () => setActiveTab('inputSanitization'),
      },
      {
        id: 'outputProtection',
        label: tr('aiLlm.gatewayConfig.section.outputProtection', 'Output Protection'),
        icon: <ShieldCheck size={16} />,
        isActive: activeTab === 'outputProtection',
        onClick: () => setActiveTab('outputProtection'),
      },
      {
        id: 'ueba',
        label: tr('aiLlm.gatewayConfig.section.ueba', 'UEBA'),
        icon: <AlertTriangle size={16} />,
        isActive: activeTab === 'ueba',
        onClick: () => setActiveTab('ueba'),
      },
    ],
    [activeTab, tr]
  );

  const drawerAnnotation = useMemo(() => {
    const annotations: Record<SecuritySettingsTab, { title: string; description: string }> = {
      threatLevel: {
        title: tr('dlp.securitySettings.annotation.threatLevel.title', 'Threat Response Strategy'),
        description: tr(
          'dlp.securitySettings.annotation.threatLevel.description',
          'Choose how aggressively the gateway blocks suspicious inputs. Stricter levels reduce risk but may increase false positives.'
        ),
      },
      promptInjection: {
        title: tr('dlp.securitySettings.annotation.promptInjection.title', 'Prompt Injection Controls'),
        description: tr(
          'dlp.securitySettings.annotation.promptInjection.description',
          'Enable detector-level protections for jailbreak and token abuse patterns before requests reach the model.'
        ),
      },
      inputSanitization: {
        title: tr('dlp.securitySettings.annotation.inputSanitization.title', 'Input Sanitization Pipeline'),
        description: tr(
          'dlp.securitySettings.annotation.inputSanitization.description',
          'Normalize and clean incoming text to reduce obfuscation techniques such as invisible characters and encoded payloads.'
        ),
      },
      outputProtection: {
        title: tr('dlp.securitySettings.annotation.outputProtection.title', 'Response Safeguards'),
        description: tr(
          'dlp.securitySettings.annotation.outputProtection.description',
          'Inspect model output for sensitive content and decide whether to log, mask, or block risky responses.'
        ),
      },
      ueba: {
        title: tr('dlp.securitySettings.annotation.ueba.title', 'Behavior Analytics Tuning'),
        description: tr(
          'dlp.securitySettings.annotation.ueba.description',
          'Configure anomaly detection cadence and detector sensitivity to identify unusual user behavior with manageable alert volume.'
        ),
      },
    };
    return annotations[activeTab];
  }, [activeTab, tr]);

  return (
    <StandardDrawer
      isOpen={open}
      onClose={onClose}
      title={tr('dlp.securitySettings.title', 'Security Settings')}
      subtitle={tr('dlp.securitySettings.subtitle', 'Configure threat detection and behavior analytics')}
      widthClass="w-full md:w-[80vw] md:min-w-[800px]"
      headerTabItems={headerTabItems}
      annotation={drawerAnnotation}
      footerRightActions={[
        {
          id: 'save',
          label: (
            <span className="flex items-center gap-2">
              {saving && <Loader2 className="animate-spin" size={16} />}
              {tr('common.save', 'Save')}
            </span>
          ),
          onClick: handleSave,
          disabled: saving,
          variant: 'primary',
        },
      ]}
    >
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="animate-spin text-indigo-600" size={32} />
        </div>
      ) : (
        <>
          {activeTab === 'threatLevel' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                <Shield size={16} /> {tr('aiLlm.gatewayConfig.section.threatLevel', 'Threat Level')}
              </h3>
              <div className="space-y-2">
                {threatLevels.map((level) => (
                  <label key={level.value} className={`flex items-start gap-3 rounded-lg border px-4 py-3 cursor-pointer ${draft.threatLevel === level.value ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 bg-gray-50'}`}>
                    <input
                      type="radio"
                      name="threatLevel"
                      value={level.value}
                      checked={draft.threatLevel === level.value}
                      onChange={(e) => setDraft((prev) => ({ ...prev, threatLevel: e.target.value }))}
                      disabled={saving}
                      className="mt-0.5"
                    />
                    <div>
                      <span className="text-sm font-medium text-gray-700">{level.label}</span>
                      <p className="text-xs text-gray-500">{level.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'promptInjection' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <ShieldQuestion size={14} />
                </span>
                <span>{tr('aiLlm.gatewayConfig.section.promptInjection', 'Prompt Injection Protection')}</span>
              </h3>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.promptInjection?.enabled)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    promptInjection: { ...prev.promptInjection, enabled: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.promptInjection.enabled', 'Enable Prompt Injection Detection')}</span>
              </label>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.promptInjection?.blockJailbreakPatterns)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    promptInjection: { ...prev.promptInjection, blockJailbreakPatterns: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.promptInjection.blockJailbreak', 'Block Jailbreak Patterns')}</span>
              </label>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.promptInjection?.blockSpecialTokens)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    promptInjection: { ...prev.promptInjection, blockSpecialTokens: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.promptInjection.blockSpecialTokens', 'Block Special Token Injection')}</span>
              </label>
            </div>
          )}

          {activeTab === 'inputSanitization' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <ScanText size={14} />
                </span>
                <span>{tr('aiLlm.gatewayConfig.section.inputSanitization', 'Input Sanitization')}</span>
              </h3>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.inputSanitization?.normalizeUnicode)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    inputSanitization: { ...prev.inputSanitization, normalizeUnicode: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.sanitization.normalizeUnicode', 'Normalize Unicode Confusables')}</span>
              </label>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.inputSanitization?.stripInvisibleChars)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    inputSanitization: { ...prev.inputSanitization, stripInvisibleChars: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.sanitization.stripInvisible', 'Strip Invisible Characters')}</span>
              </label>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.inputSanitization?.decodeEncodings)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    inputSanitization: { ...prev.inputSanitization, decodeEncodings: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.sanitization.decodeEncodings', 'Decode Base64/URL Encoding')}</span>
              </label>
            </div>
          )}

          {activeTab === 'outputProtection' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <ShieldCheck size={14} />
                </span>
                <span>{tr('aiLlm.gatewayConfig.section.outputProtection', 'Output Protection')}</span>
              </h3>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.outputProtection?.enabled)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    outputProtection: { ...prev.outputProtection, enabled: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.output.enabled', 'Scan Model Responses')}</span>
              </label>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.outputProtection?.blockSystemPromptLeakage)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    outputProtection: { ...prev.outputProtection, blockSystemPromptLeakage: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.output.blockLeakage', 'Block System Prompt Leakage')}</span>
              </label>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.output.dlpAction', 'Output DLP Action')}</label>
                <select
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white"
                  value={draft.outputProtection?.dlpAction || 'log'}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    outputProtection: { ...prev.outputProtection, dlpAction: e.target.value },
                  }))}
                  disabled={saving}
                >
                  {dlpActions.map((action) => (
                    <option key={action.value} value={action.value}>{action.label}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {activeTab === 'ueba' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <AlertTriangle size={14} />
                </span>
                <span>{tr('aiLlm.gatewayConfig.section.ueba', 'Behavior Analytics (UEBA)')}</span>
              </h3>
              <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.ueba?.enabled)}
                  onChange={(e) => setDraft((prev) => ({
                    ...prev,
                    ueba: { ...prev.ueba, enabled: e.target.checked },
                  }))}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-gray-700">{tr('aiLlm.gatewayConfig.ueba.enabled', 'Enable User Behavior Analysis')}</span>
              </label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.ueba.interval', 'Analysis Interval')}</label>
                  <StandardCombox
                    options={intervalOptions.map((opt) => ({ value: String(opt.value), label: opt.label }))}
                    value={String(draft.ueba?.analysisIntervalHours || 4)}
                    onChange={(value) => {
                      const selected = Array.isArray(value) ? value[0] : value;
                      setDraft((prev) => ({
                        ...prev,
                        ueba: { ...prev.ueba, analysisIntervalHours: Number(selected || '4') },
                      }));
                    }}
                    mode="single"
                    placeholder={tr('aiLlm.gatewayConfig.ueba.interval', 'Analysis Interval')}
                    disabled={saving || !draft.ueba?.enabled}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">{tr('aiLlm.gatewayConfig.ueba.sensitivity', 'Sensitivity')}</label>
                  <div className="flex gap-4">
                    {sensitivityLevels.map((level) => (
                      <label key={level.value} className="flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="uebaSensitivity"
                          value={level.value}
                          checked={draft.ueba?.sensitivityLevel === level.value}
                          onChange={(e) => setDraft((prev) => ({
                            ...prev,
                            ueba: { ...prev.ueba, sensitivityLevel: e.target.value },
                          }))}
                          disabled={saving || !draft.ueba?.enabled}
                        />
                        <span className="text-sm text-gray-700">{level.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-2">{tr('aiLlm.gatewayConfig.ueba.detectors', 'Enabled Detectors')}</label>
                <div className="grid grid-cols-2 gap-2">
                  {uebaDetectors.map((detector) => (
                    <label key={detector.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={draft.ueba?.enabledDetectors?.includes(detector.id) ?? false}
                        onChange={(e) => {
                          const currentDetectors = draft.ueba?.enabledDetectors || [];
                          const newDetectors = e.target.checked
                            ? [...currentDetectors, detector.id]
                            : currentDetectors.filter((d) => d !== detector.id);
                          setDraft((prev) => ({
                            ...prev,
                            ueba: { ...prev.ueba, enabledDetectors: newDetectors },
                          }));
                        }}
                        disabled={saving || !draft.ueba?.enabled}
                      />
                      <span className="text-gray-700">{detector.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </StandardDrawer>
  );
};

export default SecuritySettingsDrawer;
