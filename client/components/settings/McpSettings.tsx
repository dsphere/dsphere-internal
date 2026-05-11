import React, { useState } from 'react';
import { Key, Shield, Copy, CheckCircle, Eye, EyeOff, Globe, ShieldAlert, ShieldCheck, Network } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

interface McpSettingsProps {
  settings: Record<string, string>;
  handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
}

const McpSettings: React.FC<McpSettingsProps> = ({ settings, handleChange }) => {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [showToken, setShowToken] = useState(false);

  const enabled = settings.mcp_enabled === 'true';
  const permission = settings.mcp_permission || 'read';
  const hasToken = Boolean(settings.mcp_token && settings.mcp_token !== '******');
  const endpoint = settings.mcp_endpoint || '';
  const ipWhitelist = settings.mcp_ip_whitelist || '';

  const handleToggle = () => {
    const syntheticEvent = {
      target: { name: 'mcp_enabled', value: enabled ? 'false' : 'true' },
    } as React.ChangeEvent<HTMLInputElement>;
    handleChange(syntheticEvent);
  };

  const displayEndpoint = endpoint || '(not configured)';

  const securityScore = (() => {
    let score = 0;
    if (hasToken) score++;
    if (ipWhitelist.trim()) score++;
    if (permission === 'read') score++;
    return score;
  })();

  const securityLabel = securityScore >= 3 ? 'Strong' : securityScore >= 2 ? 'Good' : securityScore >= 1 ? 'Weak' : 'Unsafe';
  const tt = (key: string, fallback: string) => t(key) || fallback;

  const securityColor = securityScore >= 3 ? 'text-green-600' : securityScore >= 2 ? 'text-blue-600' : securityScore >= 1 ? 'text-amber-600' : 'text-red-600';
  const securityBgColor = securityScore >= 3 ? 'bg-green-50 border-green-200' : securityScore >= 2 ? 'bg-blue-50 border-blue-200' : securityScore >= 1 ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200';

  const copyConfig = () => {
    if (!endpoint) return;
    const config = JSON.stringify({
      mcpServers: {
        'dsphere-tickets': {
          url: endpoint,
          headers: {
            Authorization: `Bearer <your-token>`,
            'x-user-id': '<your-user-id>',
            'x-user-page-access': '["TICKETS"]',
          },
        },
      },
    }, null, 2);
    navigator.clipboard.writeText(config);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Drawer Annotation */}
      <div className="mb-4 p-4 bg-blue-50 border border-blue-200 rounded-xl">
        <h3 className="text-sm font-semibold text-blue-800 mb-1">
          {t('settings.mcp.annotation.title') || 'What is MCP Remote Access?'}
        </h3>
        <p className="text-sm text-blue-600">
          {t('settings.mcp.annotation.desc') || 'MCP (Model Context Protocol) enables external AI clients to securely connect and interact with your ticket system via HTTP, allowing AI tools to query and manipulate ticket data.'}
        </p>
      </div>
      {/* Header Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
          <Globe size={16} />
          {tt('settings.mcp.title', 'MCP Remote Access')}
        </h4>
        <p className="text-sm text-gray-500 mt-2">
          {tt('settings.mcp.enableHint', 'Allow AI clients to connect via HTTP and call ticket/AI tools')}
        </p>
      </div>

      {/* Enable Toggle Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-medium text-gray-800">{tt('settings.mcp.enable', 'Enable MCP Remote Access')}</div>
            <div className="text-sm text-gray-500 mt-0.5">
              {tt('settings.mcp.enableHint', 'Allow AI clients to connect via HTTP and call ticket/AI tools')}
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggle}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              enabled ? 'bg-violet-600' : 'bg-gray-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Configuration Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
        <h5 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
          <Key size={14} />
          {tt('settings.mcp.config', 'Configuration')}
        </h5>

        {/* Endpoint */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            <Globe size={12} className="inline mr-1" />
            {tt('settings.mcp.endpoint', 'Endpoint URL')}
          </label>
          <input
            type="text"
            name="mcp_endpoint"
            value={endpoint}
            onChange={handleChange}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-violet-500 outline-none transition-all"
            placeholder={tt('settings.mcp.endpointPlaceholder', 'e.g. http://localhost:8443/mcp or https://your-domain.com/mcp')}
          />
          <p className="text-xs text-gray-400 mt-1">
            {tt('settings.mcp.endpointHint', 'The full URL clients will use to connect. Must end with')} <code className="text-xs">/mcp</code>
          </p>
        </div>

        {/* Token */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            <Key size={12} className="inline mr-1" />
            {tt('settings.mcp.token', 'Access Token')}
            <span className="text-red-500 ml-0.5">*</span>
          </label>
          <div className="relative">
            <input
              type={showToken ? 'text' : 'password'}
              name="mcp_token"
              value={settings.mcp_token || ''}
              onChange={handleChange}
              className={`w-full px-4 py-2 pr-10 border rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-violet-500 outline-none transition-all ${
                enabled && !hasToken ? 'border-red-300 bg-red-50' : 'border-gray-300'
              }`}
              placeholder={tt('settings.mcp.tokenPlaceholder', 'Required - set a strong token before enabling MCP')}
            />
            <button
              type="button"
              onClick={() => setShowToken(!showToken)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              {showToken ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {enabled && !hasToken && (
            <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
              <ShieldAlert size={12} />
              {tt('settings.mcp.tokenRequiredHint', 'Token is required. MCP requests will be rejected until a token is configured.')}
            </p>
          )}
          <p className="text-xs text-gray-400 mt-1">
            {tt('settings.mcp.tokenHeaderHint', 'Clients must send this token via')} <code className="text-xs">Authorization: Bearer &lt;token&gt;</code>
          </p>
        </div>

        {/* Permission */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            <Shield size={12} className="inline mr-1" />
            {tt('settings.mcp.permission', 'Permission Level')}
          </label>
          <select
            name="mcp_permission"
            value={permission}
            onChange={handleChange as any}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-violet-500 outline-none transition-all bg-white"
          >
            <option value="read">{tt('settings.mcp.permission.read', 'Read Only - query tickets, list models (safe)')}</option>
            <option value="write">{tt('settings.mcp.permission.write', 'Read + Write - create tickets, AI chat, update status')}</option>
          </select>
        </div>

        {/* IP Whitelist */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            <Network size={12} className="inline mr-1" />
            {tt('settings.mcp.ipWhitelist', 'IP Whitelist')}
            <span className="text-xs text-gray-400 ml-2">({tt('common.optional', 'Optional')})</span>
          </label>
          <input
            type="text"
            name="mcp_ip_whitelist"
            value={ipWhitelist}
            onChange={handleChange}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-violet-500 outline-none transition-all"
            placeholder={tt('settings.mcp.ipWhitelistPlaceholder', 'e.g. 127.0.0.1, 192.168.1.0/24, 10.0.0.5')}
          />
          <p className="text-xs text-gray-400 mt-1">
            {tt('settings.mcp.ipWhitelistHint', 'Comma-separated IP addresses. Leave empty to allow all IPs (token auth still required).')}
          </p>
        </div>
      </div>

      {/* Security Status & Connection Info Card */}
      {enabled && (
        <div className={`p-5 border rounded-xl space-y-3 ${securityBgColor}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-800">
              <CheckCircle size={16} className="text-green-600" />
              {tt('settings.mcp.active', 'MCP Service Active')}
            </div>
            <div className={`flex items-center gap-1.5 text-sm font-medium ${securityColor}`}>
              {securityScore >= 2 ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
              {tt('settings.mcp.security', 'Security')}: {securityLabel}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-gray-700">
            <div>
              <span className="font-medium">{tt('settings.mcp.summary.endpoint', 'Endpoint')}:</span>{' '}
              <code className="bg-white/60 px-2 py-0.5 rounded text-xs">{displayEndpoint}</code>
            </div>
            <div>
              <span className="font-medium">{tt('settings.mcp.summary.permission', 'Permission')}:</span>{' '}
              <span className="capitalize">{permission}</span>
            </div>
            <div>
              <span className="font-medium">{tt('settings.mcp.summary.token', 'Token')}:</span>{' '}
              {hasToken ? (
                <span className="text-green-600">{tt('settings.status.configured', 'Configured')}</span>
              ) : (
                <span className="text-red-600">{tt('settings.mcp.notSetBlocked', 'Not Set (blocked)')}</span>
              )}
            </div>
            <div>
              <span className="font-medium">{tt('settings.mcp.summary.ipWhitelist', 'IP Whitelist')}:</span>{' '}
              {ipWhitelist.trim() ? (
                <span className="text-green-600">{ipWhitelist.split(/[,;\s]+/).filter(Boolean).length} {tt('settings.mcp.ipCount', 'IPs')}</span>
              ) : (
                <span className="text-gray-500">{tt('settings.mcp.allIpsAllowed', 'All IPs Allowed')}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={copyConfig}
              disabled={!endpoint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 bg-white border border-violet-300 rounded-lg hover:bg-violet-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {copied ? <CheckCircle size={14} /> : <Copy size={14} />}
              {copied ? (tt('common.copied', 'Copied!')) : (tt('settings.mcp.copyClientConfig', 'Copy Client Config'))}
            </button>
          </div>

          <div className="text-xs text-gray-500 border-t border-gray-200/60 pt-2 mt-1">
            {tt('settings.mcp.securityFooter', 'Sessions auto-expire after 30 minutes of inactivity. All requests are logged to server audit log.')}
          </div>
        </div>
      )}
    </div>
  );
};

export default McpSettings;
