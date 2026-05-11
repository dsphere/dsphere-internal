import React from 'react';
import { User, Briefcase, GraduationCap, FolderGit2, Award } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

type TabType = 'basic' | 'work' | 'education' | 'projects' | 'certificates';

interface CandidateDrawerTabsProps {
    activeTab: TabType;
    setActiveTab: (tab: TabType) => void;
}

const CandidateDrawerTabs: React.FC<CandidateDrawerTabsProps> = ({ activeTab, setActiveTab }) => {
    const { t } = useLanguage();

    const tabs: { id: TabType; label: string; icon?: React.ReactNode }[] = [
        { id: 'basic', label: t('recruitment.candidateDrawer.tab.basicInfo'), icon: <User size={16} /> },
        { id: 'work', label: t('recruitment.candidateDrawer.tab.workExperience'), icon: <Briefcase size={16} /> },
        { id: 'education', label: t('recruitment.candidateDrawer.tab.education'), icon: <GraduationCap size={16} /> },
        { id: 'projects', label: t('recruitment.candidateDrawer.tab.projects'), icon: <FolderGit2 size={16} /> },
        { id: 'certificates', label: t('recruitment.candidateDrawer.tab.certificates'), icon: <Award size={16} /> }
    ];

    return (
        <div className="flex gap-6 text-sm font-medium overflow-x-auto">
                {tabs.map(tab => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`pb-2 border-b-2 transition-colors whitespace-nowrap ${tab.icon ? 'flex items-center gap-2' : ''
                            } ${activeTab === tab.id
                                ? 'border-white text-white'
                                : 'border-transparent text-blue-100 hover:text-white'
                            }`}
                    >
                        {tab.icon}
                        {tab.label}
                    </button>
                ))}
        </div>
    );
};

export default CandidateDrawerTabs;
