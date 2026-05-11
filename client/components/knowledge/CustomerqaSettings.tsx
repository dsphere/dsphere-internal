import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Settings, FolderOpen, Tag, ArrowLeft } from 'lucide-react';
import PageLayout from '../uicontrols/PageLayout';
import { useLanguage } from '../../contexts/useLanguage';
import CustomerqaCategoryManager from './CustomerqaCategoryManager';
import CustomerqaTagManager from './CustomerqaTagManager';

const CustomerqaSettings: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(currentTab === 'tags' ? 'tags' : 'categories');

  const tabs = [
    {
      id: 'categories',
      label: t('knowledge.category.manage') || 'Categories',
      icon: <FolderOpen size={18} />
    },
    {
      id: 'tags',
      label: t('knowledge.tag.manage') || 'Tags',
      icon: <Tag size={18} />
    }
  ];

  const handleBack = () => {
    navigate('/knowledge');
  };

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    setSearchParams({ tab: tabId });
  };

  useEffect(() => {
    if (currentTab === 'tags' || currentTab === 'categories') {
      setActiveTab(currentTab);
    }
  }, [currentTab]);

  return (
    <PageLayout
      title={t('knowledge.settings') || 'Knowledge Base Settings'}
      subtitle={t('knowledge.settings.subtitle') || 'Manage categories and tags'}
      icon={<Settings className="text-gray-500" size={24} />}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={handleTabChange}
      headerAction={
        <button
          onClick={handleBack}
          className="flex items-center gap-2 px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft size={18} />
          {t('common.back') || 'Back'}
        </button>
      }
    >
      <div className="h-[calc(100vh-200px)]">
        {activeTab === 'categories' && <CustomerqaCategoryManager />}
        {activeTab === 'tags' && <CustomerqaTagManager />}
      </div>
    </PageLayout>
  );
};

export default CustomerqaSettings;
