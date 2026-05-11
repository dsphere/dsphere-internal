import React, { useState } from 'react';
import { AlertTriangle, CheckCircle, Play } from 'lucide-react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { type DlpTestResult, getTypeLabel, getActionLabel } from './types';

const DlpPolicyTestPanel: React.FC = () => {
  const { showApiError } = useNotification();
  const { t } = useLanguage();
  const tr = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };
  const localizeTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      email: tr('dlp.type.email', 'Email Addresses'),
      phone: tr('dlp.type.phone', 'Phone Numbers'),
      credit_card: tr('dlp.type.creditCard', 'Credit Card Numbers'),
      ssn: tr('dlp.type.ssn', 'SSN / ID Numbers'),
      api_key: tr('dlp.type.apiKey', 'API Keys / Secrets'),
      custom_regex: tr('dlp.type.customRegex', 'Custom Regex'),
      dlp_email: tr('dlp.type.email', 'Email Addresses'),
      dlp_phone: tr('dlp.type.phone', 'Phone Numbers'),
      dlp_credit_card: tr('dlp.type.creditCard', 'Credit Card Numbers'),
      dlp_ssn: tr('dlp.type.ssn', 'SSN / ID Numbers'),
      dlp_api_key: tr('dlp.type.apiKey', 'API Keys / Secrets'),
      dlp_custom_regex: tr('dlp.type.customRegex', 'Custom Regex'),
    };
    return labels[type] || getTypeLabel(type);
  };
  const localizeActionLabel = (action: string) => {
    const labels: Record<string, string> = {
      log: tr('dlp.action.log', 'Log Only'),
      mask: tr('dlp.action.mask', 'Mask & Allow'),
      block: tr('dlp.action.block', 'Block Request'),
      logged: tr('dlp.action.log', 'Log Only'),
      masked: tr('dlp.action.mask', 'Mask & Allow'),
      blocked: tr('dlp.action.block', 'Block Request'),
    };
    return labels[action] || getActionLabel(action);
  };
  const [sampleText, setSampleText] = useState('');
  const [testing, setTesting] = useState(false);
  const [results, setResults] = useState<DlpTestResult | null>(null);

  const handleTest = async () => {
    if (!sampleText.trim()) return;

    setTesting(true);
    setResults(null);
    try {
      const result = await api.testDlpRules(sampleText);
      setResults(result);
    } catch (error) {
      showApiError(error, tr('dlp.test.error', 'Failed to test DLP rules'));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {tr('dlp.test.sampleText', 'Sample Text')}
        </label>
        <textarea
          value={sampleText}
          onChange={(e) => setSampleText(e.target.value)}
          rows={6}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
          placeholder={tr('dlp.test.sampleText.placeholder', 'Paste text to test DLP rules against your configured policies...')}
        />
      </div>

      <div>
        <button
          onClick={handleTest}
          disabled={testing || !sampleText.trim()}
          className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-indigo-600 border border-transparent rounded-md hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {testing ? (
            <>
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
              {tr('dlp.test.testing', 'Testing...')}
            </>
          ) : (
            <>
              <Play size={16} className="mr-2" />
              {tr('dlp.test.run', 'Test DLP Rules')}
            </>
          )}
        </button>
      </div>

      {results && (
        <div className="mt-6 space-y-4">
          <div className={`p-4 rounded-lg ${results.hasSensitiveData ? 'bg-yellow-50 border border-yellow-200' : 'bg-green-50 border border-green-200'}`}>
            <div className="flex items-center gap-2">
              {results.hasSensitiveData ? (
                <>
                  <AlertTriangle className="text-yellow-600" size={20} />
                  <span className="font-medium text-yellow-800">
                    {tr('dlp.test.detected', 'Sensitive data detected')} ({results.findings.length} {results.findings.length === 1 ? tr('dlp.test.finding', 'finding') : tr('dlp.test.findings', 'findings')})
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle className="text-green-600" size={20} />
                  <span className="font-medium text-green-800">
                    {tr('dlp.test.noSensitiveData', 'No sensitive data detected')}
                  </span>
                </>
              )}
            </div>
            {results.action && (
              <p className="mt-2 text-sm text-gray-600">
                {tr('dlp.test.action', 'Action')}: <span className="font-medium">{localizeActionLabel(results.action)}</span>
              </p>
            )}
          </div>

          {results.findings.length > 0 && (
            <div>
              <h4 className="text-sm font-medium text-gray-700 mb-2">{tr('dlp.test.results', 'Detection Results')}</h4>
              <div className="space-y-2">
                {results.findings.map((finding, index) => (
                  <div
                    key={index}
                    className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200"
                  >
                    <AlertTriangle className="text-yellow-500 flex-shrink-0 mt-0.5" size={16} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-gray-900">
                          {localizeTypeLabel(finding.type)}
                        </span>
                        <span className="text-xs px-1.5 py-0.5 rounded bg-gray-200 text-gray-600">
                          {localizeActionLabel(finding.action)}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 mt-1 font-mono truncate">
                        {tr('dlp.test.match', 'Match')}: {finding.match}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        {tr('dlp.test.position', 'Position')}: {finding.start} - {finding.end}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {results.masked && (
            <div>
              <h4 className="text-sm font-medium text-gray-700 mb-2">{tr('dlp.test.maskedOutput', 'Masked Output')}</h4>
              <pre className="p-3 bg-gray-100 rounded-lg text-sm font-mono whitespace-pre-wrap break-words border border-gray-200">
                {results.masked}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default DlpPolicyTestPanel;
