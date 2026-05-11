import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Shield, FileText, AlertTriangle, Play, Plus, BarChart3, ShieldAlert, Settings } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import StandardMainPage from '../uicontrols/StandardMainPage';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import TabSelector from '../uicontrols/TabSelector';
import DlpPolicyTable from './DlpPolicyTable';
import DlpPolicyDrawer from './DlpPolicyDrawer';
import DlpPolicyTestPanel from './DlpPolicyTestPanel';
import DlpDetectionLogs from './DlpDetectionLogs';
import SecurityDashboard from './SecurityDashboard';
import SecurityEventsLogs from './SecurityEventsLogs';
import SecuritySettingsDrawer from './SecuritySettingsDrawer';
import { type DlpPolicy, type DlpPolicyInput } from './types';

type DlpSubTab = 'dashboard' | 'policies' | 'logs' | 'securityEvents' | 'test';

const DlpPolicyPage: React.FC = () => {
  const { t } = useLanguage();
  const { showApiError, showNotification } = useNotification();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const tr = useCallback((key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  }, [t]);

  const tabParam = searchParams.get('tab');
  const activeTab: DlpSubTab = tabParam === 'logs' 
    ? 'logs' 
    : tabParam === 'test' 
      ? 'test' 
      : tabParam === 'securityEvents'
        ? 'securityEvents'
        : tabParam === 'policies'
          ? 'policies'
          : 'dashboard';

  const setActiveTab = useCallback((tab: string) => {
    setSearchParams(prev => {
      const p = new URLSearchParams(prev);
      p.set('tab', tab);
      return p;
    }, { replace: true });
  }, [setSearchParams]);

  const canManageSettings = hasApiPermission(user, 'SETTINGS', 'EDIT');
  const [policies, setPolicies] = useState<DlpPolicy[]>([]);
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedPolicy, setSelectedPolicy] = useState<DlpPolicy | null>(null);
  const [securitySettingsOpen, setSecuritySettingsOpen] = useState(false);

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getDlpPolicies();
      setPolicies(Array.isArray(data) ? data : []);
    } catch (error) {
      showApiError(error, tr('dlp.error.load', 'Failed to load DLP policies'));
    } finally {
      setLoading(false);
    }
  }, [showApiError, tr]);

  useEffect(() => {
    loadPolicies();
  }, [loadPolicies]);

  const handleAdd = useCallback(() => {
    setSelectedPolicy(null);
    setDrawerOpen(true);
  }, []);

  const handleEdit = useCallback((policy: DlpPolicy) => {
    setSelectedPolicy(policy);
    setDrawerOpen(true);
  }, []);

  const handleSave = useCallback(async (data: DlpPolicyInput) => {
    try {
      if (selectedPolicy) {
        await api.updateDlpPolicy(selectedPolicy.id, data);
        showNotification(tr('dlp.success.update', 'Policy updated successfully'), 'success');
      } else {
        await api.createDlpPolicy(data);
        showNotification(tr('dlp.success.create', 'Policy created successfully'), 'success');
      }
      setDrawerOpen(false);
      setSelectedPolicy(null);
      loadPolicies();
    } catch (error) {
      showApiError(error, tr('dlp.error.save', 'Failed to save policy'));
      throw error;
    }
  }, [selectedPolicy, loadPolicies, showApiError, showNotification, tr]);

  const handleDelete = useCallback(async (policy: DlpPolicy) => {
    try {
      await api.deleteDlpPolicy(policy.id);
      showNotification(tr('dlp.success.delete', 'Policy deleted successfully'), 'success');
      setDrawerOpen(false);
      setSelectedPolicy(null);
      loadPolicies();
    } catch (error) {
      showApiError(error, tr('dlp.error.delete', 'Failed to delete policy'));
    }
  }, [loadPolicies, showApiError, showNotification, tr]);

  const topTabs = useMemo(() => [
    { id: 'dashboard', label: tr('dlp.tab.dashboard', 'Dashboard'), icon: <BarChart3 size={16} /> },
    { id: 'dlp', label: tr('dlp.tab.dlp', 'DLP'), icon: <Shield size={16} /> },
    { id: 'securityEvents', label: tr('dlp.tab.securityEvents', 'Security Events'), icon: <ShieldAlert size={16} /> },
  ], [tr]);

  const cardTabs = useMemo(() => [
    { id: 'policies', label: tr('dlp.tab.policies', 'Policies'), icon: <FileText size={16} />, count: policies.length },
    { id: 'logs', label: tr('dlp.tab.logs', 'Detection Logs'), icon: <AlertTriangle size={16} /> },
    { id: 'test', label: tr('dlp.tab.test', 'Test Rules'), icon: <Play size={16} /> },
  ], [tr, policies.length]);

  const topTabValue = activeTab === 'dashboard' 
    ? 'dashboard' 
    : activeTab === 'securityEvents' 
      ? 'securityEvents' 
      : 'dlp';
  const cardTabValue = ['policies', 'logs', 'test'].includes(activeTab) ? activeTab : 'policies';

  const handleTopTabChange = useCallback((tabId: string) => {
    if (tabId === 'dashboard') {
      setActiveTab('dashboard');
    } else if (tabId === 'securityEvents') {
      setActiveTab('securityEvents');
    } else {
      setActiveTab('policies');
    }
  }, [setActiveTab]);

  const handleCardTabChange = useCallback((tabId: string) => {
    setActiveTab(tabId);
  }, [setActiveTab]);

  return (
    <StandardMainPage
      pageIcon={<Shield className="text-indigo-600" size={22} />}
      title={tr('dlp.title', 'DLP Policies')}
      subtitle={tr('dlp.subtitle', 'Configure data loss prevention rules for AI requests')}
      middleClassName="space-y-6"
      topRightTabSelector={
        <TabSelector
          tabs={topTabs}
          activeTab={topTabValue}
          onTabChange={handleTopTabChange}
        />
      }
    >
      {activeTab === 'dashboard' && <SecurityDashboard />}

      {activeTab === 'securityEvents' && (
        <StandardCardList
          title={tr('dlp.securityEvents.title', 'Security Events')}
          subtitle={tr('dlp.securityEvents.subtitle', 'View prompt injection, jailbreak, and UEBA security events')}
          headerActions={(
            <CardListActionButton
              onClick={() => setSecuritySettingsOpen(true)}
              icon={<Settings size={16} />}
              label={tr('dlp.securitySettings.button', 'Settings')}
              variant="secondary"
            />
          )}
        >
          <SecurityEventsLogs />
        </StandardCardList>
      )}

      {topTabValue === 'dlp' && (
        <StandardCardList
          title={tr('dlp.card.title', 'Data Loss Prevention')}
          subtitle={tr('dlp.card.subtitle', 'Manage policies, view logs, and test DLP rules')}
          tabs={cardTabs}
          activeTab={cardTabValue}
          onTabChange={handleCardTabChange}
          headerActions={activeTab === 'policies' && canManageSettings ? (
            <CardListActionButton
              onClick={handleAdd}
              icon={<Plus size={16} />}
              label={tr('dlp.addPolicy', 'Add Policy')}
            />
          ) : undefined}
        >
          {activeTab === 'policies' && (
            <DlpPolicyTable
              policies={policies}
              loading={loading}
              onCardClick={handleEdit}
            />
          )}
          {activeTab === 'logs' && <DlpDetectionLogs />}
          {activeTab === 'test' && <DlpPolicyTestPanel />}
        </StandardCardList>
      )}

      <DlpPolicyDrawer
        open={drawerOpen}
        policy={selectedPolicy}
        onClose={() => { setDrawerOpen(false); setSelectedPolicy(null); }}
        onSave={handleSave}
        onDelete={handleDelete}
      />

      <SecuritySettingsDrawer
        open={securitySettingsOpen}
        onClose={() => setSecuritySettingsOpen(false)}
      />
    </StandardMainPage>
  );
};

export default DlpPolicyPage;
